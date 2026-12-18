'use strict';

// Cuenta docente (TeacherBackend.gs): sesión verificada y datos por docente.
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
const book = new MockBook();
let lockAvailable = true;
const lockUse = { tries: 0, releases: 0 };
const fetches = [];
const cacheStore = new Map();
const accounts = {
  'token-ana': { localId: 'uid-ana', email: 'ana@escuela.edu', displayName: 'Ana', providerUserInfo: [{ providerId: 'google.com' }] },
  'token-beto': { localId: 'uid-beto', email: 'beto@escuela.edu', displayName: 'Beto', providerUserInfo: [{ providerId: 'google.com' }] },
  'token-anon': { localId: 'uid-anon', providerUserInfo: [] }
};
global.SpreadsheetApp = { getActiveSpreadsheet: () => book };
global.LockService = { getDocumentLock: () => ({ tryLock() { lockUse.tries += 1; return lockAvailable; }, releaseLock() { lockUse.releases += 1; } }), getScriptLock: () => { throw new Error('teacher data must not use the script lock'); } };
global.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) };
global.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null }) };
global.CacheService = { getScriptCache: () => ({ get: k => cacheStore.get(k) || null, put: (k, v) => cacheStore.set(k, v) }) };
global.Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  computeDigest: (_a, text) => Array.from(require('crypto').createHash('sha256').update(text).digest()).map(b => (b > 127 ? b - 256 : b)),
  getUuid: (() => { let n = 0; return () => 'uuid-' + (++n); })()
};
global.UrlFetchApp = { fetch(url, options) {
  fetches.push(url);
  const account = accounts[JSON.parse(options.payload).idToken];
  return { getResponseCode: () => (account ? 200 : 400), getContentText: () => JSON.stringify(account ? { users: [account] } : { error: { message: 'INVALID_ID_TOKEN' } }) };
} };

for (const file of ['Code.gs', 'TeacherBackend.gs']) {
  const full = path.join(repo, 'backend/google-apps-script', file);
  vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: full });
}

let total = 0;
let failed = 0;
function check(condition, message) { total += 1; if (!condition) { failed += 1; console.error('FAIL=' + message); } }
let counter = 0;
function call(operation, payload, token) {
  const request = { protocolVersion: '1.0', operation, requestId: 'req-' + (++counter), idToken: token === undefined ? 'token-ana' : token, payload: payload || {} };
  return JSON.parse(doPost({ postData: { contents: JSON.stringify({ teacherRequest: request }) } }).text);
}

// Sesión
let res = call('whoami');
check(res.success && res.data.uid === 'uid-ana' && res.data.email === 'ana@escuela.edu', 'whoami returns the verified teacher');
check(fetches.length === 1 && fetches[0].indexOf('identitytoolkit.googleapis.com/v1/accounts:lookup') >= 0, 'token is checked with Google');
call('whoami');
check(fetches.length === 1, 'verified token is cached');
res = call('whoami', {}, 'token-falso');
check(!res.success && res.error.code === 'AUTH_INVALID', 'invalid token is rejected');
res = call('whoami', {}, 'token-anon');
check(!res.success && res.error.code === 'AUTH_INVALID', 'anonymous (non Google) account is rejected');
res = call('whoami', {}, '');
check(!res.success && res.error.code === 'AUTH_REQUIRED', 'missing token asks for sign-in');
res = JSON.parse(doPost({ postData: { contents: JSON.stringify({ teacherRequest: { protocolVersion: '1.0', operation: 'whoami', requestId: 'x', payload: {} } }) } }).text);
check(!res.success && res.error.code === 'INVALID_REQUEST', 'envelope shape is exact');
res = call('borrarTodo', {});
check(!res.success && res.error.code === 'UNSUPPORTED_OPERATION', 'unknown operation rejected');

// Guardar y leer
res = call('listItems', { kind: 'campaign' });
check(res.success && res.data.items.length === 0 && !book.getSheetByName('CRIOS_DOCENTE_DATOS'), 'empty list does not create the sheet');
res = call('saveItem', { kind: 'campaign', title: 'Áreas 2.º B', data: { misiones: ['energy'], nota: '=SUM(A1)' } });
check(res.success && /^campaign-uuid-/.test(res.data.itemId), 'new campaign gets an id');
const campaignId = res.data.itemId;
const firstUpdate = res.data.updatedAt;
check(lockUse.tries === 1 && lockUse.releases === 1, 'writes take and release the document lock');
res = call('getItem', { kind: 'campaign', itemId: campaignId });
check(res.success && res.data.title === 'Áreas 2.º B' && res.data.data.nota === '=SUM(A1)', 'campaign is read back exactly, formulas stay text');
res = call('listItems', { kind: 'campaign' });
check(res.success && res.data.items.length === 1 && res.data.items[0].data === undefined, 'list returns titles without data');

// Aislamiento entre docentes
res = call('listItems', { kind: 'campaign' }, 'token-beto');
check(res.success && res.data.items.length === 0, 'another teacher does not see the campaign');
res = call('getItem', { kind: 'campaign', itemId: campaignId }, 'token-beto');
check(!res.success && res.error.code === 'NOT_FOUND', 'another teacher cannot read it');
res = call('saveItem', { kind: 'campaign', itemId: campaignId, title: 'Robada', data: {} }, 'token-beto');
check(res.success, 'another teacher saving the same id creates their own copy');
res = call('getItem', { kind: 'campaign', itemId: campaignId });
check(res.data.title === 'Áreas 2.º B', 'the original teacher keeps their campaign untouched');

// Actualizar con control de conflictos
res = call('saveItem', { kind: 'campaign', itemId: campaignId, title: 'Áreas 2.º B v2', data: { misiones: [] }, expectedUpdatedAt: firstUpdate });
check(res.success && res.data.createdAt <= res.data.updatedAt, 'update with the right version succeeds');
res = call('saveItem', { kind: 'campaign', itemId: campaignId, title: 'Viejo', data: {}, expectedUpdatedAt: '2000-01-01T00:00:00.000Z' });
check(!res.success && res.error.code === 'CONFLICT', 'update over a newer version is rejected');

// Tipos separados y datos grandes
res = call('saveItem', { kind: 'class', title: '3.º B', data: { alumnos: ['Ana', 'Beto'], equipos: [] } });
check(res.success, 'class roster saved');
res = call('listItems', { kind: 'campaign' });
check(res.data.items.length === 1, 'classes do not mix with campaigns');
const big = { texto: 'x'.repeat(120000) };
res = call('saveItem', { kind: 'game', title: 'Partida grande', data: big });
check(res.success, 'large game record is split across cells');
res = call('getItem', { kind: 'game', itemId: res.data.itemId });
check(res.success && res.data.data.texto.length === 120000, 'large record is read back whole');
res = call('saveItem', { kind: 'game', title: 'Demasiado', data: { texto: 'x'.repeat(200000) } });
check(!res.success && res.error.code === 'TOO_LARGE', 'records over the limit are rejected');
res = call('saveItem', { kind: 'otra', title: 'x', data: {} });
check(!res.success && res.error.code === 'INVALID_REQUEST', 'unknown kind rejected');

// Borrado lógico
res = call('deleteItem', { kind: 'campaign', itemId: campaignId });
check(res.success && res.data.deleted, 'campaign deleted');
res = call('listItems', { kind: 'campaign' });
check(res.data.items.length === 0, 'deleted campaign leaves the list');
check(book.getSheetByName('CRIOS_DOCENTE_DATOS').rows.some(r => r[3] === campaignId && r[7] === 'TRUE'), 'deleted row stays in the sheet to recover it');

// Servidor ocupado
lockAvailable = false;
res = call('saveItem', { kind: 'class', title: 'x', data: {} });
check(!res.success && res.error.code === 'SERVER_BUSY' && res.error.retryable === true, 'busy server asks to retry');
lockAvailable = true;

// Lo anterior sigue funcionando
res = JSON.parse(doPost({ postData: { contents: JSON.stringify({ idSesion: 's-1', grupo: '1A', nombre: 'Ana' }) } }).text);
check(res.ok === true, 'student results still save as before');

console.log((failed ? 'FAIL' : 'PASS') + ' teacher-backend ' + (total - failed) + '/' + total);
process.exit(failed ? 1 : 0);
