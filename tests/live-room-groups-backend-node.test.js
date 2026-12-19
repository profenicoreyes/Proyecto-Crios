'use strict';

// Grupos dentro de una sala en vivo (LiveRoomGroupsBackend.gs).

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

function displayValue(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  const s = String(v);
  return s.startsWith("'") ? s.slice(1) : s;
}

class MockFinder {
  constructor(range, text) { this.range = range; this.text = String(text); this.entire = false; }
  matchEntireCell(v) { this.entire = v; return this; }
  findNext() {
    for (let r = 0; r < this.range.numRows; r += 1) {
      for (let c = 0; c < this.range.numCols; c += 1) {
        const rr = this.range.row - 1 + r;
        const cc = this.range.col - 1 + c;
        const value = displayValue(this.range.sheet.getCell(rr, cc));
        if (this.entire ? value === this.text : value.includes(this.text)) {
          return { getRow: () => rr + 1, getColumn: () => cc + 1 };
        }
      }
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
  getDisplayValue() { return this.getDisplayValues()[0][0]; }
  getValue() { return this.sheet.getCell(this.row - 1, this.col - 1) ?? ''; }
  setValues(values) {
    if (values.length !== this.numRows) throw new Error('row mismatch');
    for (let r = 0; r < this.numRows; r += 1) {
      if (values[r].length !== this.numCols) throw new Error('col mismatch');
      for (let c = 0; c < this.numCols; c += 1) this.sheet.setCell(this.row - 1 + r, this.col - 1 + c, values[r][c]);
    }
    return this;
  }
  setFontWeight() { return this; }
  createTextFinder(text) { return new MockFinder(this, text); }
}

class MockSheet {
  constructor(name) { this.name = name; this.rows = []; this.frozen = 0; }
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
  getRange(row, col, numRows = 1, numCols = 1) { return new MockRange(this, row, col, numRows, numCols); }
  setFrozenRows(n) { this.frozen = n; }
  appendRow(values) { appendRowCalls += 1; const r = this.getLastRow(); values.forEach((v, c) => this.setCell(r, c, v)); }
}

class MockBook {
  constructor() { this.sheets = new Map(); }
  getSheetByName(name) { return this.sheets.get(name) || null; }
  insertSheet(name) { const sheet = new MockSheet(name); this.sheets.set(name, sheet); return sheet; }
}

const repo = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const book = new MockBook();
let lockHeld = 0;
let appendRowCalls = 0;
let lockWaits = 0;
let lockReleases = 0;
let uuid = 0;
let now = '2026-08-13T20:00:00.000Z';

const publications = new Map([
  ['pub-1', { publication: { campaignId: 'campaign-1', publicationId: 'pub-1' } }],
  ['pub-formula', { publication: { campaignId: '=campaign', publicationId: 'pub-formula' } }]
]);

global.SpreadsheetApp = { getActiveSpreadsheet: () => book };
global.LockService = { getScriptLock: () => ({ waitLock() { lockHeld += 1; lockWaits += 1; }, tryLock() { lockHeld += 1; lockWaits += 1; return true; }, releaseLock() { lockHeld -= 1; lockReleases += 1; } }) };
global.Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  computeDigest(_alg, text) { return Array.from(crypto.createHash('sha256').update(String(text), 'utf8').digest()).map(x => x > 127 ? x - 256 : x); },
  getUuid() { uuid += 1; return `10000000-0000-4000-8000-${String(uuid).padStart(12, '0')}`; }
};
const replayCache = new Map();
global.CacheService = { getScriptCache: () => ({ get: k => (replayCache.has(k) ? replayCache.get(k) : null), put: (k, v) => { replayCache.set(k, String(v)); } }) };
global.ContentService = { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) };
global.leerPublicacionVerificadaRemota = (_book, publicationId) => publications.get(publicationId) || null;
global.esEnvelopePostPublicacionRemota = () => false;
global.window = global;

for (const file of [
  path.join(repo, 'backend/google-apps-script/LiveRoomBackend.gs'),
  path.join(repo, 'backend/google-apps-script/LiveRoomGroupsBackend.gs'),
  path.join(repo, 'backend/google-apps-script/Code.gs')
]) {
  vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file });
}
global.ahoraIsoLiveRoomRemota = () => now;

let total = 0;
let failed = 0;
function check(condition, message) { total += 1; if (!condition) { failed += 1; console.error('FAIL=' + message); } }
function request(operation, requestId, payload) { return { protocolVersion: '1.0', operation, requestId, payload }; }
function token(seed) { return `${seed}-`.padEnd(40, 'x'); }
function call(req) { return procesarSolicitudLiveRoomRemota(req); }
let n = 0;
const id = (p) => p + '-' + (++n);

let res = call(request('createLiveRoom', id('req'), { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'host-1', capabilityToken: token('host') }));
check(res.success, 'room created');
const roomId = res.data.room.roomId;
const host = { roomId, participantId: 'host-1', capabilityToken: token('host') };
const players = ['ana', 'beto', 'caro', 'dani', 'eli'];
players.forEach((p) => {
  const joined = call(request('joinLiveRoom', id('req'), { roomId, participantId: p, capabilityToken: token(p) }));
  check(joined.success, p + ' joins');
});
const as = (p) => ({ roomId, participantId: p, capabilityToken: token(p) });

// Nombres
res = call(request('setLiveRoomPlayerName', id('req'), Object.assign(as('ana'), { displayName: '  Ana   Pérez ' })));
check(res.success && res.data.displayName === 'Ana Pérez', 'player sets a clean display name');
res = call(request('setLiveRoomPlayerName', id('req'), Object.assign(as('ana'), { displayName: 'Ana P.' })));
check(res.success, 'player can rename');
call(request('setLiveRoomPlayerName', id('req'), Object.assign(as('beto'), { displayName: '=HYPERLINK("x")' })));
res = call(request('setLiveRoomPlayerName', id('req'), Object.assign(as('caro'), { displayName: '<script>' })));
check(!res.success && res.error.code === 'INVALID_REQUEST', 'markup in names is rejected');
res = call(request('setLiveRoomPlayerName', id('req'), Object.assign(as('caro'), { displayName: 'x'.repeat(61) })));
check(!res.success, 'too long names are rejected');
res = call(request('setLiveRoomPlayerName', id('req'), { roomId, participantId: 'caro', capabilityToken: token('otra'), displayName: 'Caro' }));
check(!res.success && res.error.code === 'CAPABILITY_INVALID', 'a player cannot name another without their capability');

res = call(request('getLiveRoomGroups', id('req'), as('dani')));
check(res.success && res.data.groups.revision === 0 && res.data.groups.groups.length === 0, 'groups start empty');
check(res.data.names.ana === 'Ana P.' && Object.keys(res.data.names).length === 2, 'names are returned, renames replace the old name');
check(res.data.names.beto === '=HYPERLINK("x")', 'formula-like names are stored as text');
check(book.getSheetByName('CRIOS_SALA_NOMBRES').rows.filter(r => r[0] === roomId).length === 2, 'one name row per participant');

// Grupos
const groups = [
  { groupId: 'grupo-1', moduleId: 'invernadero', participantIds: ['ana', 'beto'] },
  { groupId: 'grupo-2', moduleId: 'energia', participantIds: ['caro', 'dani', 'eli'] }
];
res = call(request('setLiveRoomGroups', id('req'), Object.assign(as('ana'), { groups, expectedRevision: 0 })));
check(!res.success && res.error.code === 'HOST_REQUIRED', 'only the host sets groups');
const setReq = request('setLiveRoomGroups', id('req'), Object.assign({}, host, { groups, expectedRevision: 0 }));
res = call(setReq);
check(res.success && res.data.groups.revision === 1, 'host saves groups');
const replay = call(setReq);
check(replay.success && replay.data.groups.revision === 1, 'a retried save returns the same answer without a new revision');
res = call(request('setLiveRoomGroups', id('req'), Object.assign({}, host, { groups, expectedRevision: 0 })));
check(!res.success && res.error.code === 'GROUPS_REVISION_CONFLICT', 'stale revision is rejected');
res = call(request('getLiveRoomGroups', id('req'), as('eli')));
check(res.success && res.data.groups.revision === 1 && res.data.groups.groups[1].moduleId === 'energia', 'players read the groups and their module');

const bad = (g, label) => {
  const r = call(request('setLiveRoomGroups', id('req'), Object.assign({}, host, { groups: g, expectedRevision: 1 })));
  check(!r.success && (r.error.code === 'GROUPS_INVALID' || r.error.code === 'INVALID_REQUEST'), label + ' ' + JSON.stringify(r.error));
};
bad([{ groupId: 'g1', moduleId: '', participantIds: ['ana'] }, { groupId: 'g2', moduleId: '', participantIds: ['ana'] }], 'student in two groups rejected');
bad([{ groupId: 'g1', moduleId: 'energia', participantIds: ['ana'] }, { groupId: 'g2', moduleId: 'energia', participantIds: ['beto'] }], 'repeated module rejected');
bad([{ groupId: 'g1', moduleId: '', participantIds: ['host-1'] }], 'the host cannot be put in a group');
bad([{ groupId: 'g1', moduleId: '', participantIds: ['zoe'] }], 'unknown student rejected');
bad([{ groupId: 'g1', moduleId: '', participantIds: ['ana'], extra: 1 }], 'extra keys rejected');
bad([{ groupId: 'g 1', moduleId: '', participantIds: ['ana'] }], 'invalid group id rejected');
res = call(request('setLiveRoomGroups', id('req'), Object.assign({}, host, { groups: [{ groupId: 'g1', moduleId: '', participantIds: ['ana'] }], expectedRevision: 1 })));
check(res.success && res.data.groups.revision === 2, 'groups without module yet are allowed');
check(book.getSheetByName('CRIOS_SALA_GRUPOS').rows.filter(r => r[0] === roomId).length === 1, 'one groups row per room');

// Lista de la clase
res = call(request('getLiveRoomGroups', id('req'), as('ana')));
check(res.success && Array.isArray(res.data.classNames) && res.data.classNames.length === 0, 'class list starts empty');
res = call(request('setLiveRoomClassList', id('req'), Object.assign(as('ana'), { names: ['Ana'] })));
check(!res.success && res.error.code === 'HOST_REQUIRED', 'only the host sets the class list');
res = call(request('setLiveRoomClassList', id('req'), Object.assign({}, host, { names: ['Ana', 'ana'] })));
check(!res.success && res.error.code === 'GROUPS_INVALID', 'repeated names in the class are rejected');
res = call(request('setLiveRoomClassList', id('req'), Object.assign({}, host, { names: ['<b>'] })));
check(!res.success, 'markup in class names is rejected');
res = call(request('setLiveRoomClassList', id('req'), Object.assign({}, host, { names: Array.from({ length: 201 }, (_, i) => 'A' + i) })));
check(!res.success, 'more than 200 names rejected');
res = call(request('setLiveRoomClassList', id('req'), Object.assign({}, host, { names: ['Ana Pérez', 'Beto'] })));
check(res.success && res.data.classNames.length === 2, 'host sets the class list');
res = call(request('setLiveRoomClassList', id('req'), Object.assign({}, host, { names: ['Ana Pérez', 'Beto', 'Caro'] })));
check(res.success, 'host can replace the class list');
res = call(request('getLiveRoomGroups', id('req'), as('dani')));
check(res.success && JSON.stringify(res.data.classNames) === JSON.stringify(['Ana Pérez', 'Beto', 'Caro']), 'players read the class list');
check(book.getSheetByName('CRIOS_SALA_CLASE').rows.filter(r => r[0] === roomId).length === 1, 'one class row per room');

// Avance por grupo (grupos guardados: g1 = [ana], módulo vacío)
res = call(request('setLiveRoomGroups', id('req'), Object.assign({}, host, { groups: [
  { groupId: 'grupo-1', moduleId: 'energia', participantIds: ['ana', 'beto'] },
  { groupId: 'grupo-2', moduleId: 'invernadero', participantIds: ['caro'] }
], expectedRevision: 2 })));
check(res.success, 'groups with modules saved for progress');
res = call(request('reportLiveRoomGroupProgress', id('req'), Object.assign(as('dani'), { itemId: 'energy' })));
check(!res.success && res.error.code === 'GROUP_REQUIRED', 'a student without group cannot report');
res = call(request('reportLiveRoomGroupProgress', id('req'), Object.assign(as('ana'), { itemId: 'bad id' })));
check(!res.success && res.error.code === 'INVALID_REQUEST', 'invalid item rejected');
res = call(request('reportLiveRoomGroupProgress', id('req'), Object.assign(as('ana'), { itemId: 'energy' })));
check(res.success && res.data.groupId === 'grupo-1' && res.data.completedIds.join() === 'energy', 'student reports for their group');
res = call(request('reportLiveRoomGroupProgress', id('req'), Object.assign(as('beto'), { itemId: 'energy' })));
check(res.success && res.data.completedIds.length === 1, 'same item from a group mate is not duplicated');
res = call(request('reportLiveRoomGroupProgress', id('req'), Object.assign(as('beto'), { itemId: 'energy-2' })));
check(res.success && res.data.completedIds.join() === 'energy,energy-2', 'group mates add to the same progress');
res = call(request('getLiveRoomGroups', id('req'), as('caro')));
check(res.success && res.data.progress['grupo-1'].completedIds.length === 2 && res.data.progress['grupo-2'].completedIds.length === 0, 'progress per group is returned');
check(res.data.progress['grupo-1'].moduleId === 'energia', 'progress says the module');
res = call(request('setLiveRoomGroups', id('req'), Object.assign({}, host, { groups: [
  { groupId: 'grupo-1', moduleId: 'cocina', participantIds: ['ana', 'beto'] },
  { groupId: 'grupo-2', moduleId: 'invernadero', participantIds: ['caro'] }
], expectedRevision: 3 })));
res = call(request('getLiveRoomGroups', id('req'), as('caro')));
check(res.data.progress['grupo-1'].completedIds.length === 0, 'a new module starts from zero');
check(book.getSheetByName('CRIOS_SALA_AVANCE').rows.filter(r => r[0] === roomId).length === 1, 'old module progress kept in the sheet');

// Sala vencida
now = '2026-08-13T23:00:00.000Z';
res = call(request('getLiveRoomGroups', id('req'), as('ana')));
check(!res.success && res.error.code === 'ROOM_EXPIRED', 'expired room does not serve groups');

// Limpieza diaria: los grupos y nombres de salas vencidas se archivan
now = '2026-08-16T00:00:00.000Z';
limpiarLiveRoomsVencidasRemota(book, now);
check(book.getSheetByName('CRIOS_SALA_GRUPOS').rows.filter(r => r[0] === roomId).length === 0, 'cleanup removes groups of old rooms');
check(book.getSheetByName('CRIOS_SALA_NOMBRES').rows.filter(r => r[0] === roomId).length === 0, 'cleanup removes names of old rooms');
check(book.getSheetByName('CRIOS_SALA_CLASE').rows.filter(r => r[0] === roomId).length === 0, 'cleanup removes class lists of old rooms');
check(book.getSheetByName('CRIOS_SALA_AVANCE').rows.filter(r => r[0] === roomId).length === 0, 'cleanup removes progress of old rooms');

console.log((failed ? 'FAIL' : 'PASS') + ' live-room-groups-backend ' + (total - failed) + '/' + total);
process.exit(failed ? 1 : 0);
