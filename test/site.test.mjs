import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { importRows, mockSheet } from '../scripts/mock-sheet.mjs';
import { readFields } from '../scripts/wikitext.mjs';
import { parseCsv } from '../scripts/csv.mjs';
import { cleanDeckName, formatDecks, parseDecks, withDeck } from '../src/decks.js';
import { iconSlug, isIcon } from '../src/icons.js';
import { readRows } from '../src/sheet.js';

const cards = JSON.parse(readFileSync('public/data/cards.json', 'utf8'));
const post = (sheet, body) => JSON.parse(sheet.post({ token: 'test', ...body }));

test('no fan-made sets or errata in the card list', () => {
  // Sets, not names: Decipher did print a card called Homefront.
  const fan = /errata|remaster|traditional|virtual|homefront|supplemental/i;
  assert.deepEqual(cards.filter((c) => fan.test(`${c.set} ${c.rarity}`) || /\((?:errata|\w+ TCC|VP.*)\)/i.test(c.wiki || '')), []);
  assert.ok(cards.every((c) => c.year.split('–').every((y) => Number(y) >= 1994 && Number(y) <= 2006)));
});

test('the import file has one row per card, with matching ids', () => {
  const { byId } = readRows({ headers: importRows()[0], rows: importRows().slice(1), firstRow: 2 });
  assert.equal(byId.size, cards.length);
  assert.ok(cards.every((c) => byId.has(c.id)));
});

test('decks survive a round trip through the sheet', () => {
  const text = 'Borg {2}, Klingon';
  assert.equal(formatDecks(parseDecks(text)), text);
  assert.deepEqual(parseDecks(''), []);
  assert.equal(formatDecks(withDeck(parseDecks(text), 'borg', 3)), 'Borg {3}, Klingon');
  assert.equal(formatDecks(withDeck(parseDecks(text), 'Borg', 0)), 'Klingon');
  assert.equal(formatDecks(withDeck(parseDecks('Borg'), 'Missing', 0)), 'Borg');
  assert.equal(cleanDeckName(' =Fed, {2} '), 'Fed 2');
  assert.equal(cleanDeckName('123'), '');
});

test('the sheet script saves to the right card and refuses everything else', () => {
  const sheet = mockSheet(importRows());
  const { headers, rows, firstRow } = JSON.parse(sheet.get());
  const copies = headers.indexOf('Copies') + 1;
  const [a, b] = rows.flatMap((r, i) => (r[headers.indexOf('Name')] === 'Jean-Luc Picard' ? [{ id: r[headers.indexOf('ID')], row: firstRow + i }] : []));
  assert.notEqual(a.id, b.id);
  assert.equal(post(sheet, { ...b, column: copies, header: 'Copies', value: 2 }).ok, true);
  assert.equal(sheet.rows[b.row - 1][copies - 1], 2);
  assert.equal(sheet.rows[a.row - 1][copies - 1], 0);
  assert.match(post(sheet, { id: a.id, row: b.row, column: copies, header: 'Copies', value: 9 }).error, /Row mismatch/);
  assert.match(post(sheet, { ...a, column: headers.indexOf('Name') + 1, header: 'Name', value: 'x' }).error, /may not change/);
  assert.match(post(sheet, { ...a, column: copies, header: 'Copies', value: 9, token: 'wrong' }).error, /Invalid token/);
  assert.match(post(sheet, { ...a, column: copies, header: 'Notes', value: 'x' }).error, /Column mismatch/);
});

test('Owned and Copies follow each other', () => {
  const sheet = mockSheet(importRows());
  sheet.setUp();
  const row = (r) => sheet.rows[r - 1].slice(0, 2); // [Owned, Copies]
  assert.deepEqual(row(2), [false, 0]);
  sheet.edit(2, 1, [[true]]);
  assert.deepEqual(row(2), [true, 1]);
  sheet.edit(2, 2, [[4]]);
  sheet.edit(2, 1, [[true]]); // checking again keeps the count
  assert.deepEqual(row(2), [true, 4]);
  sheet.edit(2, 1, [[false]]); // unchecking keeps it too
  assert.deepEqual(row(2), [false, 4]);
  const one = readRows(JSON.parse(sheet.get())).byId.get(sheet.rows[1][8]);
  assert.deepEqual([one.copies, one.kept], [0, 4]);
  sheet.edit(3, 2, [[2]]);
  assert.deepEqual(row(3), [true, 2]);
  sheet.edit(3, 2, [['']]); // count cleared
  assert.equal(row(3)[0], false);
  sheet.edit(4, 1, [[true], [true], [false]]); // a fill down several rows
  assert.deepEqual([row(4), row(5), row(6)], [[true, 1], [true, 1], [false, 0]]);
  const header = [...sheet.rows[0]];
  sheet.edit(1, 1, [['Owned'], [true]]); // a paste over the header row
  assert.deepEqual(sheet.rows[0], header);
  assert.deepEqual(row(2), [true, 4]);
  const before = JSON.stringify(sheet.rows);
  sheet.edit(5, 8, [['a note']]); // other columns change nothing else
  assert.equal(JSON.stringify(sheet.rows).replace('a note', ''), before);

  const id = sheet.rows[8][8];
  post(sheet, { id, row: 9, column: 2, header: 'Copies', value: 3 }); // from the site
  assert.deepEqual(row(9), [true, 3]);
  post(sheet, { id, row: 9, column: 2, header: 'Copies', value: 0 });
  assert.deepEqual(row(9), [false, 0]);
});

test('checked cards without a count are shown as 1 and fixed; nothing is lowered', () => {
  const sheet = mockSheet(importRows());
  sheet.setUp();
  sheet.rows[1][0] = true; // changed behind onEdit's back
  sheet.rows[2][1] = 5;
  const read = () => readRows(JSON.parse(sheet.get()));
  const [a, b] = [sheet.rows[1][8], sheet.rows[2][8]];
  assert.equal(read().uncounted, 1);
  assert.equal(read().byId.get(a).copies, 1);
  assert.equal(read().byId.get(b).copies, 0);
  assert.match(JSON.parse(sheet.post({ token: 'no', fix: true })).error, /Invalid token/);
  assert.equal(post(sheet, { fix: true }).fixed, 1);
  assert.equal(sheet.rows[1][1], 1);
  assert.equal(sheet.rows[2][1], 5);
  assert.equal(read().uncounted, 0);
});

test('setUpSheet adds the checkbox to an older sheet and keeps its counts', () => {
  const sheet = mockSheet([['ID', 'Name', 'Copies', 'Decks', 'Notes'], ['a', 'A', '2', '', ''], ['b', 'B', 0, '', '']]);
  sheet.setUp();
  sheet.setUp();
  assert.deepEqual(sheet.rows, [['Owned', 'ID', 'Name', 'Copies', 'Decks', 'Notes'], [true, 'a', 'A', 2, '', ''], [false, 'b', 'B', 0, '', '']]);
});

test('wiki pages read as plain text', () => {
  const f = readFields(`x\n{| style="a"\n|-\n|Lore ([[A (Errata)|Errata]])\n| style="b"|Served on the ''U.S.S. Enterprise''.\n|-\n|Skills\n|\n[[File:Skilldot.jpg|14px]] [[:Category:Honor|Honor]] x2\n[[File:Skilldot.jpg|14px]] Music<br />\n|-\n|Icons\n|[[File:Staff.jpg|Staff|20px]]\n|}`);
  assert.deepEqual(f, { lore: 'Served on the U.S.S. Enterprise.', skills: '• Honor x2\n• Music', icons: '[Staff]' });
});

test('every symbol the cards use has a picture', () => {
  const text = JSON.parse(readFileSync('public/data/text.json', 'utf8'));
  const names = new Set([...cards.flatMap((c) => [...(c.icons || []), ...(c.aff || [])]),
    ...Object.values(text).flatMap((t) => [...(t.icons || '').matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]))]);
  assert.deepEqual([...names].filter((n) => !isIcon(n) || !existsSync(`public/icons/${iconSlug(n)}.png`)), []);
});

test('stats are complete and look like stats', () => {
  const rows = parseCsv(readFileSync('data/card-details.csv', 'utf8'));
  const type = new Map(cards.map((c) => [c.id, c.type]));
  const lacking = (t, ...columns) => rows.filter((r) => type.get(r.ID) === t && columns.some((k) => !r[k])).map((r) => r.ID);
  assert.deepEqual(lacking('Personnel', 'Integrity', 'Cunning', 'Strength'), []);
  assert.deepEqual(lacking('Ship', 'Range', 'Weapons', 'Shields', 'Class'), ['borg-cube-fc', 'borg-scout-vessel-fc', 'borg-sphere-fc', 'queen-s-borg-cube-fc', 'queen-s-borg-sphere-fc',
    'locutus-borg-cube-bog', 'locutus-borg-cube-bog-foil', 'queen-s-borg-cube-reflections', 'borg-cube-p', 'borg-cube-tb', 'borg-probe-tb', 'borg-queen-s-ship-tb', 'borg-tactical-cube-tb']); // Borg ships print no class
  assert.deepEqual(lacking('Facility', 'Shields', 'Class'), []);
  assert.deepEqual(lacking('Mission', 'Quadrant'), ['q-s-planet-qc']);
  assert.deepEqual(lacking('Tactic', 'Attack', 'Defense'), []);
  const odd = rows.flatMap((r) => ['Integrity', 'Cunning', 'Strength', 'Range', 'Weapons', 'Shields'].filter((k) => r[k] && !/^(-?\d{1,2}|\d{1,2}[+-](\d{1,2}|X)|X|Q|\*|NO)$/.test(r[k])).map((k) => `${r.ID} ${k} ${r[k]}`));
  assert.deepEqual(odd, []);
});

test('addCardDetails fills an older sheet by ID and only adds', () => {
  const details = [['ID', 'Name', 'Released', 'Universe', 'Strength', 'Notes 2', 'Mark Owned'],
    ['a', 'A', '1995', 'Orb', '4+4', '', 'TRUE'], ['b', 'B', '1996', '', '7', '', ''], ['c', 'C', '1997', 'Hologram', '', '', 'TRUE']];
  const sheet = mockSheet([['Owned', 'Copies', 'Name', 'Decks', 'Notes', 'ID', 'Notes 2'],
    [true, 3, 'C', 'Borg', 'mine', 'c', 'keep'], [false, 0, 'A', '', '', 'a', ''], [true, 2, 'B', '', '', 'b', ''], [false, 0, 'Mystery', '', '', 'zz', '']], 'test', { import: details });
  sheet.addDetails();
  const picture = (n) => `=IMAGE("https://mtreanor.com/startrek-ccg-1e/icons/${n}.png")`;
  const want = [['Owned', 'Copies', 'Name', 'Decks', 'Notes', 'ID', 'Notes 2', 'Released', 'Universe', 'Strength'],
    [true, 3, 'C', 'Borg', 'mine', 'c', 'keep', 1997, picture('hologram'), ''], [true, 1, 'A', '', '', 'a', '', 1995, picture('orb'), '4+4'],
    [true, 2, 'B', '', '', 'b', '', 1996, '', 7], [false, 0, 'Mystery', '', '', 'zz', '', '', '', '']];
  assert.deepEqual(sheet.rows, want);
  sheet.rows[2][0] = false; // unchecked since: running it again leaves that alone
  sheet.addDetails();
  assert.deepEqual(sheet.rows[2], [false, ...want[2].slice(1)]);
  assert.deepEqual(JSON.parse(sheet.get()).headers, want[0].slice(0, 6)); // the site isn't sent the details
});
