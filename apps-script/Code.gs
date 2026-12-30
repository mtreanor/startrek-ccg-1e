/**
 * Web app API for the Star Trek CCG collection sheet.
 *
 * GET  <exec url>  -> { ok, sheet, headers, firstRow, rows }
 * POST <exec url>  (body is JSON sent as text/plain)
 *      { token, row, column, header, id, value } -> { ok, row, column, value }
 *      { token, fix: true } -> { ok, fixed }   (checked cards with no count get 1)
 *
 * The Owned checkbox decides whether a card is owned, and Copies says how many.
 * onEdit keeps them in step for changes made in the sheet, doPost for changes
 * made on the site.
 *
 * Setup:
 *   1. Run setUpSheet once (pick it in the toolbar, then Run). It makes the
 *      Owned column's checkboxes, and adds the column if the sheet has none.
 *   2. Project Settings -> Script properties -> add TOKEN = <a password you choose>
 *   3. Deploy -> New deployment -> Web app
 *        Execute as: Me    Who has access: Anyone
 *   4. Copy the /exec URL into the person's appsScriptUrl in src/people.js.
 */

// The tab with the cards. Leave empty to use the first tab.
const SHEET_NAME = '';
const HEADER_ROW = 1;
// Card names repeat between sets, so rows are told apart by this column.
const ID_HEADER = 'ID';
const OWNED_HEADER = 'Owned';
const COPIES_HEADER = 'Copies';
// The columns the site may change.
const EDITABLE = ['Copies', 'Decks', 'Notes'];

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
  if (!sheet) throw new Error('No tab named "' + SHEET_NAME + '" in this spreadsheet');
  return sheet;
}

function headers_(sheet) {
  return sheet.getRange(HEADER_ROW, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
}

function isChecked_(v) {
  return v === true || String(v).trim().toUpperCase() === 'TRUE';
}

function count_(v) {
  const n = Math.floor(Number(v));
  return n > 0 ? n : 0;
}

// Safe to run again: it keeps every check and count.
function setUpSheet() {
  const sheet = getSheet_();
  if (headers_(sheet).indexOf(OWNED_HEADER) < 0) {
    sheet.insertColumnBefore(1);
    sheet.getRange(HEADER_ROW, 1).setValue(OWNED_HEADER);
  }
  const headers = headers_(sheet);
  const ownedCol = headers.indexOf(OWNED_HEADER) + 1;
  const copies = headers.indexOf(COPIES_HEADER) + 1;
  if (copies < 1) throw new Error('No "' + COPIES_HEADER + '" column');
  const rows = sheet.getLastRow() - HEADER_ROW;
  if (rows < 1) throw new Error('Import the cards first');

  const ownedRange = sheet.getRange(HEADER_ROW + 1, ownedCol, rows, 1);
  const copiesRange = sheet.getRange(HEADER_ROW + 1, copies, rows, 1);
  const checks = ownedRange.getValues();
  const counts = copiesRange.getValues();
  const owned = checks.map(function (r, i) {
    const n = count_(counts[i][0]);
    // An empty Owned cell (a new column) takes its answer from the count.
    return r[0] === '' ? n > 0 : isChecked_(r[0]);
  });
  ownedRange.insertCheckboxes(); // this unchecks them all, so put the answers back
  ownedRange.setValues(owned.map(function (o) { return [o]; }));
  copiesRange.setNumberFormat('0');
  copiesRange.setValues(owned.map(function (o, i) { const n = count_(counts[i][0]); return [o ? n || 1 : n]; }));
  sheet.setFrozenRows(HEADER_ROW);
}

// Runs by itself on every edit made in the sheet (also pastes and fills).
//   Owned checked   -> an empty count becomes 1
//   Owned unchecked -> the count stays, so checking it again brings it back
//   Copies changed  -> Owned is checked when it's 1 or more
function onEdit(e) {
  const range = e && e.range;
  if (!range) return;
  const sheet = range.getSheet();
  if (sheet.getName() !== getSheet_().getName()) return;
  const headers = headers_(sheet);
  const ownedCol = headers.indexOf(OWNED_HEADER) + 1;
  const copies = headers.indexOf(COPIES_HEADER) + 1;
  if (ownedCol < 1 || copies < 1) return;
  const covers = function (c) { return c >= range.getColumn() && c <= range.getLastColumn(); };
  if (!covers(ownedCol) && !covers(copies)) return;

  const first = Math.max(range.getRow(), HEADER_ROW + 1);
  const rows = range.getLastRow() - first + 1;
  if (rows < 1) return;
  const ownedRange = sheet.getRange(first, ownedCol, rows, 1);
  const copiesRange = sheet.getRange(first, copies, rows, 1);
  const checks = ownedRange.getValues();
  const counts = copiesRange.getValues();
  if (covers(ownedCol)) {
    copiesRange.setValues(counts.map(function (r, i) {
      return [isChecked_(checks[i][0]) ? count_(r[0]) || 1 : r[0]];
    }));
  } else {
    ownedRange.setValues(counts.map(function (r) { return [count_(r[0]) > 0]; }));
  }
}

// Cards checked some way onEdit doesn't see (an import, another script) can
// lack a count: give them 1. Nothing is ever unchecked or lowered here.
function fixCounts_(lock) {
  lock.waitLock(10000);
  const sheet = getSheet_();
  const headers = headers_(sheet);
  const ownedCol = headers.indexOf(OWNED_HEADER);
  const copies = headers.indexOf(COPIES_HEADER);
  let fixed = 0;
  if (ownedCol >= 0 && copies >= 0) {
    sheet.getDataRange().getValues().slice(HEADER_ROW).forEach(function (r, i) {
      if (!isChecked_(r[ownedCol]) || count_(r[copies]) > 0) return;
      sheet.getRange(HEADER_ROW + 1 + i, copies + 1).setValue(1);
      fixed++;
    });
    SpreadsheetApp.flush();
  }
  return json_({ ok: true, fixed: fixed });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  try {
    const sheet = getSheet_();
    const values = sheet.getDataRange().getValues();
    return json_({ ok: true, sheet: sheet.getName(), headers: values[0], firstRow: HEADER_ROW + 1, rows: values.slice(HEADER_ROW) });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = JSON.parse(e.postData.contents);

    const expected = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!expected) throw new Error('TOKEN script property is not set');
    if (body.token !== expected) return json_({ ok: false, error: 'Invalid token' });
    if (body.fix) return fixCounts_(lock);

    const row = Number(body.row);
    const column = Number(body.column);
    if (!Number.isInteger(row) || row <= HEADER_ROW) throw new Error('Bad row');
    if (!Number.isInteger(column) || column < 1) throw new Error('Bad column');

    lock.waitLock(10000);
    const sheet = getSheet_();
    const lastCol = sheet.getLastColumn();
    if (row > sheet.getLastRow() || column > lastCol) throw new Error('Out of range');

    const headers = sheet.getRange(HEADER_ROW, 1, 1, lastCol).getValues()[0];

    // Make sure the column is the one the app thinks it is.
    if (String(headers[column - 1]) !== String(body.header)) {
      throw new Error('Column mismatch: expected "' + body.header +
        '", found "' + headers[column - 1] + '". Reload the app.');
    }

    if (EDITABLE.indexOf(String(body.header)) < 0) throw new Error('The site may not change the "' + body.header + '" column');

    // Make sure the row still holds the same card (guards against re-sorting).
    const idCol = headers.indexOf(ID_HEADER) + 1;
    if (idCol < 1) throw new Error('No "' + ID_HEADER + '" column');
    const actual = String(sheet.getRange(row, idCol).getValue());
    if (actual !== String(body.id)) {
      throw new Error('Row mismatch: row ' + row + ' is "' + actual + '", not "' + body.id + '". Reload the app.');
    }

    const cell = sheet.getRange(row, column);
    if (cell.getFormula()) {
      throw new Error('That cell holds a formula; edit it in the sheet instead.');
    }

    let value = body.value;
    if (value === null || value === undefined) value = '';
    // The apostrophe keeps text as text: "1/2" isn't a date, "=x" isn't a formula.
    cell.setValue(typeof value === 'string' && value ? "'" + value : value);
    const ownedCol = headers.indexOf(OWNED_HEADER) + 1;
    if (body.header === COPIES_HEADER && ownedCol > 0) sheet.getRange(row, ownedCol).setValue(count_(value) > 0);
    SpreadsheetApp.flush();

    return json_({ ok: true, row, column, value: cell.getValue() });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}
