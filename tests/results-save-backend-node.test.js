'use strict';

// Guardado de resultados de alumnos (Code.gs doPost sin envelope).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function displayValue(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

class MockFinder {
  constructor(range, text) { this.range = range; this.text = String(text); }
  matchEntireCell() { return this; }
  findNext() {
    for (let r = 0; r < this.range.numRows; r += 1) {
      const rr = this.range.row - 1 + r;
      if (displayValue(this.range.sheet.getCell(rr, this.range.col - 1)) === this.text) return { getRow: () => rr + 1 };
    }
    return null;
  }
}

class MockRange {
  constructor(sheet, row, col, numRows = 1, numCols = 1) { Object.assign(this, { sheet, row, col, numRows, numCols }); }
  getDisplayValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r += 1) {
      const row = [];
      for (let c = 0; c < this.numCols; c += 1) row.push(displayValue(this.sheet.getCell(this.row - 1 + r, this.col - 1 + c)));
      out.push(row);
    }
    return out;
  }
  getValue() { return this.sheet.getCell(this.row - 1, this.col - 1) ?? ''; }
  setValues(values) {
    for (let r = 0; r < this.numRows; r += 1) {
      for (let c = 0; c < this.numCols; c += 1) this.sheet.setCell(this.row - 1 + r, this.col - 1 + c, values[r][c]);
    }
    return this;
  }
  setFontWeight() { return this; }
  createTextFinder(text) { return new MockFinder(this, text); }
}

class MockSheet {
  constructor(name) { this.name = name; this.rows = []; this.maxRows = 1000; }
  getName() { return this.name; }
  getCell(r, c) { return (this.rows[r] || [])[c]; }
  setCell(r, c, v) {
    while (this.rows.length <= r) this.rows.push([]);
    while (this.rows[r].length <= c) this.rows[r].push('');
    this.rows[r][c] = v;
  }
  getLastRow() {
    let last = 0;
    for (let r = 0; r < this.rows.length; r += 1) if (this.rows[r].some(v => v !== '' && v != null)) last = r + 1;
    return last;
  }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(_after, n) { this.maxRows += n; }
  getRange(row, col, numRows = 1, numCols = 1) { return new MockRange(this, row, col, numRows, numCols); }
  setFrozenRows() {}
  appendRow(values) { this.rows.splice(this.getLastRow(), 0, values.slice()); this.maxRows = Math.max(this.maxRows, this.getLastRow()); }
  deleteRows(start, n) {
    if (n >= this.maxRows) throw new Error('No se pueden borrar todas las filas.');
    this.rows.splice(start - 1, n);
    this.maxRows -= n;
  }
}

class MockBook {
  constructor() { this.sheets = new Map(); }
  getSheetByName(name) { return this.sheets.get(name) || null; }
  insertSheet(name) { const sheet = new MockSheet(name); this.sheets.set(name, sheet); return sheet; }
}

const repo = path.resolve(path.join(__dirname, '..'));
let book = new MockBook();
const locks = { script: { tries: 0, releases: 0 }, document: { tries: 0, releases: 0 } };
let lockAvailable = true;
let lockWaitAsked = null;
let documentLockSupported = true;

function makeLock(kind) {
  return {
    tryLock(ms) { locks[kind].tries += 1; lockWaitAsked = ms; return lockAvailable; },
    waitLock() { throw new Error('waitLock no debe usarse en resultados'); },
    releaseLock() { locks[kind].releases += 1; }
  };
}

global.SpreadsheetApp = { getActiveSpreadsheet: () => book };
global.LockService = {
  getScriptLock: () => makeLock('script'),
  getDocumentLock: () => (documentLockSupported ? makeLock('document') : null)
};
global.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) };
global.console = Object.assign(Object.create(console), { warn() {} });

const codeFile = path.join(repo, 'backend/google-apps-script/Code.gs');
vm.runInThisContext(fs.readFileSync(codeFile, 'utf8'), { filename: codeFile });

let total = 0;
let failed = 0;
function check(condition, message) {
  total += 1;
  if (!condition) { failed += 1; console.error('FAIL=' + message); }
}
function post(datos) {
  const out = doPost({ postData: { contents: typeof datos === 'string' ? datos : JSON.stringify(datos) } });
  return JSON.parse(out.text);
}
function resetLocks() {
  for (const k of Object.keys(locks)) { locks[k].tries = 0; locks[k].releases = 0; }
}
function payload(id, extra) {
  return Object.assign({ idSesion: id, grupo: '1A', nombre: 'Ana', puntaje: 7, respuestas: { estado: 'en curso' } }, extra || {});
}
function rowFor(sheetName, id) {
  const sheet = book.getSheetByName(sheetName);
  if (!sheet) return null;
  return sheet.rows.find(r => r[0] === id) || null;
}

// 1. Guardado normal con turno del documento.
let res = post(payload('s-1'));
check(res.ok && res.accion === 'creada', 'normal save creates row');
check(locks.document.tries === 1 && locks.document.releases === 1, 'uses and releases the document lock');
check(locks.script.tries === 0, 'does not queue behind the live room script lock');
check(lockWaitAsked === 25000, 'waits up to 25 s for its turn');
check(rowFor('Hoja 1', 's-1') && rowFor('GRUPO - 1A', 's-1'), 'writes general and group sheets');
check(!book.getSheetByName('CRIOS_RESULTADOS_PENDIENTES'), 'no pending sheet when not needed');

res = post(payload('s-1', { puntaje: 9 }));
check(res.ok && res.accion === 'actualizada' && rowFor('GRUPO - 1A', 's-1')[11] === 9, 'second save updates same row');

// 2. Validación antes de pedir turno.
resetLocks();
res = post({ grupo: '1A' });
check(!res.ok && /ID de sesi/.test(res.error), 'missing id rejected');
res = post({ idSesion: 'x' });
check(!res.ok && /grupo/.test(res.error), 'missing group rejected');
res = post('{roto');
check(!res.ok, 'bad JSON rejected');
check(locks.document.tries === 0, 'invalid requests never take a turn');

// 3. Sin turno a tiempo: el envío queda en cola y no se pierde.
resetLocks();
lockAvailable = false;
res = post(payload('s-2', { puntaje: 3 }));
check(res.ok && res.accion === 'en_cola', 'busy save is queued, not lost');
check(locks.document.releases === 0, 'does not release a lock it never got');
res = post(payload('s-2', { puntaje: 4 }));
res = post(payload('s-3', { grupo: '=HACK' }));
const pend = book.getSheetByName('CRIOS_RESULTADOS_PENDIENTES');
check(pend && pend.getLastRow() === 3, 'queued three pending rows');
check(String(pend.rows[0][2]).charAt(0) === '{', 'pending payload stored as JSON text');
check(!rowFor('GRUPO - 1A', 's-2'), 'queued save not yet written');

// 4. El siguiente guardado con turno escribe los pendientes en orden y luego el suyo.
lockAvailable = true;
res = post(payload('s-4'));
check(res.ok && res.accion === 'creada', 'next save succeeds');
check(rowFor('GRUPO - 1A', 's-2') && rowFor('GRUPO - 1A', 's-2')[11] === 4, 'pending saves applied in order (latest wins)');
check(book.getSheetByName("GRUPO - '=HACK") && rowFor("GRUPO - '=HACK", 's-3'), 'pending save for other group applied with formula guard');
check(rowFor('Hoja 1', 's-2') && rowFor('Hoja 1', 's-4'), 'general sheet has drained and current rows');
check(pend.getLastRow() === 0, 'pending sheet emptied');
check(book.getSheetByName('Hoja 1').rows.filter(r => r[0] === 's-2').length === 1, 'no duplicate rows from drained updates');

// 5. Pendientes rotos no frenan nada; tope por llamada.
pend.appendRow(['t', 'x', 'no es json']);
pend.appendRow(['t', 'y', JSON.stringify({ idSesion: 'y' })]);
for (let i = 0; i < 55; i += 1) pend.appendRow(['t', 'm' + i, JSON.stringify(payload('m' + i))]);
res = post(payload('s-5'));
check(res.ok && rowFor('GRUPO - 1A', 's-5'), 'current save ok despite broken pending rows');
check(pend.getLastRow() === 7, 'processes at most 50 pending per call');
check(rowFor('GRUPO - 1A', 'm47') && !rowFor('GRUPO - 1A', 'm48'), 'oldest pending processed first');
res = procesarResultadosPendientes();
check(res.ok && res.procesados === 7 && pend.getLastRow() === 0 && rowFor('GRUPO - 1A', 'm54'), 'manual drain finishes the queue');

// 6. Borrar todas las filas de la hoja no rompe.
pend.maxRows = 2;
pend.appendRow(['t', 'z1', JSON.stringify(payload('z1'))]);
pend.appendRow(['t', 'z2', JSON.stringify(payload('z2'))]);
res = procesarResultadosPendientes();
check(res.ok && res.procesados === 2 && rowFor('GRUPO - 1A', 'z2'), 'drain works when pending fills the whole sheet');

// 7. Manual drain ocupado.
lockAvailable = false;
res = procesarResultadosPendientes();
check(!res.ok && res.ocupado, 'manual drain reports busy');
lockAvailable = true;

// 8. Error de escritura: responde JSON y libera el turno.
resetLocks();
const original = book.insertSheet;
book = new MockBook();
book.insertSheet = () => { throw new Error('cuota'); };
res = post(payload('s-6'));
check(!res.ok && /cuota/.test(res.error), 'write error answered as JSON');
check(locks.document.releases === 1, 'lock released after write error');
book.insertSheet = original;

// 9. Sin bloqueo de documento (script no vinculado): usa el del script.
book = new MockBook();
documentLockSupported = false;
resetLocks();
res = post(payload('s-7'));
check(res.ok && locks.script.tries === 1 && locks.script.releases === 1, 'falls back to script lock');

console.log(`results-save-backend: ${total - failed}/${total} checks passed`);
if (failed) process.exit(1);
