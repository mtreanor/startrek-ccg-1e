// Builds the site's card files from data/official-cards.csv (which cards exist)
// and .cache/wiki.json (what they say), with data/card-fixes.json on top: what
// the wiki lacks or has wrong, read from the cards themselves.
//   public/data/cards.json  one short entry per printing, in release order
//   public/data/text.json   lore, game text and stats, by card id
// Also writes data/sheet-import.csv, the starting spreadsheet, and
// data/card-details.csv, the same card columns for adding to an existing one.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseCsv, toCsv } from './csv.mjs';
import { DETAILS, EXPANSIONS, detailRow } from './details.mjs';
import { readFields } from './wikitext.mjs';

const official = parseCsv(readFileSync('data/official-cards.csv', 'utf8'));
const wiki = JSON.parse(readFileSync('.cache/wiki.json', 'utf8'));
const fixes = JSON.parse(readFileSync('data/card-fixes.json', 'utf8'));
const titleOf = (url) => decodeURIComponent(url.split('/wiki/')[1]).replace(/_/g, ' ');
const key = (s) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

const RARITY = { 'Ultra Rare (1:121 packs)': 'Ultra Rare', 'Common (starter only)': 'Common' };
const SET_NAMES = { 'Blaze of Glory Foil Cards': 'Blaze of Glory Foils', 'The Trouble with Tribbles (starter reprints)': 'Trouble with Tribbles Starter Reprints' };
const AFFILIATIONS = ['Bajoran', 'Borg', 'Cardassian', 'Dominion', 'Federation', 'Ferengi', 'Hirogen', 'Kazon', 'Klingon', 'Neutral', 'Non-Aligned', 'Romulan', 'Starfleet', 'Vidiian'];
const cardType = (t) => {
  const type = t.replace(/\s*\[.*\]|[()]/g, '').trim();
  if (type === 'Combo Dilemma') return 'Dilemma';
  if (/^Q /.test(type)) return 'Q card';
  return type.replace('Interrupt / Event', 'Interrupt');
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function releaseOrder(date) {
  const year = Number(/\d{4}/.exec(date)?.[0] || 9999);
  const month = MONTHS.findIndex((m) => date.includes(m));
  return year * 10000 + (month < 0 ? 12 : month) * 100 + Number(/ (\d{1,2})\b/.exec(date)?.[1] || 0);
}

// Wiki field -> our field. "none" and blanks are left out.
const TEXT = {
  lore: ['lore'], skills: ['skills'], text: ['game text'], requires: ['requirements', 'requirement'],
  classification: ['classification'], facility: ['subtype'], shipClass: ['class'], species: ['species'], icons: ['icons'], staffing: ['staffing'],
  integrity: ['integrity'], cunning: ['cunning'], strength: ['strength'],
  range: ['range'], weapons: ['weapons'], shields: ['shields'],
  equipment: ['equipment'], restriction: ['restriction', 'restrictions'], points: ['points', 'bonus points'], span: ['span'], quadrant: ['quadrant'], attempt: ['affiliations'],
  attack: ['attack bonus'], defense: ['defense bonus'], damage: ['damage'], hull: ['hull damage'],
  property: ['property logo'],
};
const STATS = ['integrity', 'cunning', 'strength', 'range', 'weapons', 'shields', 'points'];
const blank = (v) => !v || /^(none|n\/a|-|–|unknown)$/i.test(v.trim());

function details(card) {
  const page = card['Wiki Page'] && wiki[titleOf(card['Wiki Page'])];
  const f = page ? readFields(page) : {};
  const out = {};
  for (const [name, labels] of Object.entries(TEXT)) {
    const v = labels.map((l) => f[l]).find((x) => !blank(x));
    if (v && (v !== '*' || STATS.includes(name))) out[name] = v;
  }
  // "Cunning 7" -> 7, "4 + 4" -> 4+4
  for (const k of STATS) if (out[k]) out[k] = out[k].replace(/^(Integrity|Cunning|Points) /, '').replace(/\s*([+±])\s*/g, '$1');
  if (out.shipClass) out.shipClass = out.shipClass.replace(/["’]/g, "'");
  if (out.icons) out.icons = out.icons.replace(/\[Virtual Promos\]/g, '').trim();
  if (cardType(card.Type) !== 'Facility') delete out.facility;
  // Missions show a symbol for the other quadrants and nothing for Alpha.
  if (cardType(card.Type) === 'Mission' && !out.quadrant && card.ID !== 'q-s-planet-qc') out.quadrant = 'Alpha';
  if (out.quadrant) out.quadrant = out.quadrant.replace(/ ?Quad?r?ant/g, '').trim();
  if (out.attempt) out.attempt = out.attempt.replace(/\[([^\]]+?) mission\]/gi, '[$1]');
  if (out.property) out.property = out.property.replace(/^tar /, 'Star ').replace('Undiscovered County', 'Undiscovered Country').replace('IV;', 'IV:');
  const number = f["collector's number"] || f['collector’s number'];
  if (!blank(number)) out.number = number.split('\n')[0];
  return { ...out, ...fixes[card.ID] };
}

const WORDS = ['text', 'skills', 'lore', 'requires'];
let cards = official.map((c, i) => {
  const d = details(c);
  const { number = '', ...text } = d;
  const alt = /alternate image/i.test(c.Printing) ? 'Alternate image' : /alternate border/i.test(c.Printing) ? 'Alternate border'
    : /error/i.test(c.Printing) ? 'Misprint' : /corrected/i.test(c.Printing) ? 'Corrected' : '';
  return {
    id: c.ID, name: c.Name, set: SET_NAMES[c.Set] || c.Set, order: releaseOrder(c.Released), i,
    type: cardType(c.Type), aff: AFFILIATIONS.filter((a) => (a === 'Borg' ? /Borg/ : new RegExp(a)).test(c.Affiliation)),
    rarity: RARITY[c.Rarity] || c.Rarity, foil: /foil/i.test(c.Printing) || /foil/i.test(c.Set), alt, number, year: /\d{4}(-\d{4})?/.exec(c.Released)[0].replace('-', '–'),
    wiki: c['Wiki Page'], text,
  };
});
cards.sort((a, b) => a.order - b.order || a.i - b.i);

// Printings whose own page is thin (or missing) take words and image from
// another printing of the same card: same name and type, earliest first.
const siblings = Map.groupBy(cards, (c) => `${key(c.name)}|${c.type}`);
const hasImage = (c) => existsSync(`public/cards/${c.id}.webp`);
let borrowedText = 0;
for (const c of cards) {
  const others = siblings.get(`${key(c.name)}|${c.type}`).filter((o) => o !== c);
  if (!WORDS.some((w) => c.text[w])) {
    const from = others.find((o) => WORDS.some((w) => o.text[w]));
    if (from) { c.text = { ...from.text, ...c.text }; borrowedText++; }
  }
  if (!hasImage(c)) { const from = others.find(hasImage); if (from) c.image = from.id; else c.image = ''; }
}

// What the site filters by: uni (Universal or Enigma), quadrant, and the other
// symbols, without the expansion's own and the one that only repeats the type.
function cardSymbols(type, { icons = '', quadrant }) {
  const all = [...new Set([...icons.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]))];
  const uni = all.find((n) => n === 'Universal' || n === 'Enigma');
  const place = quadrant || /(\w+) Quadrant/.exec(all.join())?.[1];
  const rest = all.filter((n) => n !== uni && !EXPANSIONS.has(n) && n !== type && !(n === 'Q' && type === 'Q card'));
  return { ...(uni && { uni }), ...(place && { quadrant: place }), ...(rest.length && { icons: rest }) };
}

const list = cards.map(({ id, name, set, type, aff, rarity, foil, alt, number, year, wiki: page, image, text }) => ({
  id, name, set, type, rarity, year,
  ...(aff.length && { aff }), ...cardSymbols(type, text), ...(foil && { foil }), ...(alt && { alt }), ...(number && { number }),
  ...(page && { wiki: page.split('/wiki/')[1] }), ...(image !== undefined && { image }),
}));
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/cards.json', JSON.stringify(list));
writeFileSync('public/data/text.json', JSON.stringify(Object.fromEntries(cards.map((c) => [c.id, c.text]))));
const columns = list.map((c, i) => detailRow(c, cards[i].text));
writeFileSync('data/sheet-import.csv', toCsv([
  ['Owned', 'Copies', 'Name', 'Set', 'Type', 'Rarity', 'Decks', 'Notes', 'ID', ...DETAILS],
  ...list.map((c, i) => ['FALSE', 0, c.name, c.set, c.type, c.rarity, '', '', c.id, ...columns[i]]),
]));
writeFileSync('data/card-details.csv', toCsv([['ID', 'Name', ...DETAILS], ...list.map((c, i) => [c.id, c.name, ...columns[i]])]));

const noWords = cards.filter((c) => !WORDS.some((w) => c.text[w]));
console.log(`${list.length} printings; ${borrowedText} took their words from another printing`);
console.log(`${noWords.length} without words:`, noWords.map((c) => `${c.name} (${c.set})`).slice(0, 40));
console.log(`${list.filter((c) => c.image).length} show another printing's image; ${list.filter((c) => c.image === '').length} have none`);
