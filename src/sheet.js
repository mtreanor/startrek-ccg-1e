import { formatDecks, parseDecks } from './decks.js';

const HEADERS = { id: 'ID', copies: 'Copies', decks: 'Decks', notes: 'Notes' };

const isChecked = (v) => v === true || String(v).trim().toUpperCase() === 'TRUE';

// The Owned checkbox decides what's owned; Copies says how many. A checked card
// without a count has 1, and `uncounted` says how many of those there are. An
// unchecked card's count is `kept`, for when it's marked owned again.
export function readRows({ headers, rows, firstRow }) {
  const names = headers.map((h) => String(h).trim());
  const columns = {};
  for (const [key, header] of Object.entries(HEADERS)) {
    columns[key] = names.indexOf(header);
    if (columns[key] < 0) throw new Error(`The spreadsheet has no "${header}" column in row 1.`);
  }
  const ownedCol = names.indexOf('Owned'); // -1 in a sheet from before the checkbox: the count decides
  const byId = new Map();
  let uncounted = 0;
  rows.forEach((r, i) => {
    const id = String(r[columns.id] ?? '').trim();
    if (!id || byId.has(id)) return;
    const n = Math.floor(Number(r[columns.copies]));
    const count = n > 0 ? n : 0;
    const owned = ownedCol < 0 ? count > 0 : isChecked(r[ownedCol]);
    if (owned && !count) uncounted++;
    byId.set(id, { row: firstRow + i, copies: owned ? count || 1 : 0, kept: owned ? 0 : count, decks: parseDecks(r[columns.decks]), notes: String(r[columns.notes] ?? '') });
  });
  return { columns, headers: headers.map(String), byId, uncounted };
}

async function answer(res, doing) {
  if (!res.ok) throw new Error(`${doing} failed (HTTP ${res.status})`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || `${doing} failed`);
  return data;
}

export const loadSheet = async (url) => readRows(await answer(await fetch(url), 'Loading'));

const post = (url, body) => fetch(url, {
  method: 'POST',
  // text/plain avoids a CORS preflight, which Apps Script can't answer.
  headers: { 'Content-Type': 'text/plain;charset=utf-8' },
  body: JSON.stringify(body),
});

// Writes the 1 into the sheet for checked cards that have no count.
export const fixCounts = async ({ url, token }) => answer(await post(url, { token, fix: true }), 'Fixing counts');

// Saving Copies also sets the Owned checkbox; the script does both at once.
export async function saveCell({ url, token, sheet, card, field, value }) {
  const index = sheet.columns[field];
  return answer(await post(url, {
    token, id: card.id, row: card.row, column: index + 1, header: sheet.headers[index],
    value: field === 'decks' ? formatDecks(value) : value,
  }), 'Saving');
}
