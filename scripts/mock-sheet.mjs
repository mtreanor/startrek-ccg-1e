// A stand-in for the Google Sheet, for trying the site locally and for tests.
// It runs the real apps-script/Code.gs over the rows of data/sheet-import.csv,
// in memory: nothing is saved. The password is "test".
//   node scripts/mock-sheet.mjs   -> http://localhost:5199
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseCsv } from './csv.mjs';

export function mockSheet(rows, token = 'test') {
  const range = (r, c, h = 1, w = 1) => ({
    getSheet: () => sheet, getRow: () => r, getColumn: () => c, getLastRow: () => r + h - 1, getLastColumn: () => c + w - 1,
    setValues: (v) => v.forEach((x, i) => x.forEach((y, j) => { rows[r - 1 + i][c - 1 + j] = y; })),
    insertCheckboxes: () => { for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) rows[r - 1 + i][c - 1 + j] = false; },
    setNumberFormat() {},
    getValues: () => rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)),
    getValue: () => rows[r - 1][c - 1],
    setValue: (v) => { rows[r - 1][c - 1] = typeof v === 'string' ? v.replace(/^'/, '') : v; },
    getFormula: () => '',
  });
  const sheet = {
    getName: () => 'cards', getLastRow: () => rows.length, getLastColumn: () => rows[0].length,
    setFrozenRows() {}, insertColumnBefore: (c) => rows.forEach((x) => x.splice(c - 1, 0, '')),
    getRange: range, getDataRange: () => range(1, 1, rows.length, rows[0].length),
  };
  const out = { setMimeType() { return this; } };
  const context = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheets: () => [sheet], getSheetByName: () => sheet }), flush() {} },
    ContentService: { createTextOutput: (text) => ({ ...out, text }), MimeType: { JSON: 'json' } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => token }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  });
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), context);
  return {
    rows,
    setUp: () => context.setUpSheet(),
    // What Google Sheets does when someone types, pastes or ticks a box.
    edit: (r, c, values) => {
      const cells = range(r, c, values.length, values[0].length);
      cells.setValues(values);
      context.onEdit({ range: cells });
    },
    get: () => context.doGet().text,
    post: (body) => context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text,
  };
}

export function importRows() {
  const cards = parseCsv(readFileSync(new URL('../data/sheet-import.csv', import.meta.url), 'utf8'));
  return [Object.keys(cards[0]), ...cards.map((c) => Object.entries(c).map(([k, v]) => (k === 'Copies' ? Number(v) : v)))];
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const sheet = mockSheet(importRows());
  sheet.setUp();
  // A few owned cards, with the cases that need care.
  sheet.rows[1][0] = true; // checked with no count: the site shows 1 and fixes it
  sheet.rows[2][1] = 5; // a count but not checked: not owned, and the 5 stays
  sheet.edit(4, 1, [[true]]);
  createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(req.method === 'POST' ? sheet.post(body) : sheet.get());
    });
  }).listen(5199, '127.0.0.1', () => console.log('Test sheet at http://localhost:5199 (password: test)'));
}
