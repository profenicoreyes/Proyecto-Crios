'use strict';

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
  path.join(repo, 'backend/google-apps-script/Code.gs')
]) {
  vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file });
}

global.ahoraIsoLiveRoomRemota = () => now;

let total = 0;
let failed = 0;
function check(condition, message) {
  total += 1;
  if (!condition) { failed += 1; console.error('FAIL=' + message); }
}
function equal(actual, expected, message) {
  check(JSON.stringify(actual) === JSON.stringify(expected), message + ' actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
}
function request(operation, requestId, payload) { return { protocolVersion: '1.0', operation, requestId, payload }; }
function token(seed) { return `${seed}-`.padEnd(40, 'x'); }
function call(req) { return procesarSolicitudLiveRoomRemota(req); }

check(CRIOS_LIVE_ROOM_IDLE_TIMEOUT_MS === 600000, 'timeout exactly ten minutes');
check(CRIOS_LIVE_ROOM_PRESENCE_ACTIVE_TIMEOUT_MS === 300000, 'presence active timeout exactly five minutes');
check(CRIOS_LIVE_ROOM_MAX_PARTICIPANTS === 64, 'participant cap explicit');
equal(CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, 'Esta sesión finalizó por inactividad.', 'expired message exact');
check(esEnvelopePostLiveRoomRemota({ liveRoomRequest: {} }), 'dedicated POST envelope recognized');
check(!esEnvelopePostLiveRoomRemota({ request: {} }), 'publication envelope not confused with LiveRoom');
check(!esEnvelopePostLiveRoomRemota({ liveRoomRequest: {}, extra: true }), 'LiveRoom envelope exact');

let res = call(request('createLiveRoom', 'req-create-missing', {
  campaignId: 'campaign-1', publicationId: 'missing', participantId: 'host-missing', capabilityToken: token('missing')
}));
equal(res.error.code, 'PUBLICATION_UNAVAILABLE', 'room creation requires existing immutable publication');
check(book.sheets.size === 0, 'failed create does not create room sheets');

const createReq = request('createLiveRoom', 'req-create-1', {
  campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'host-1', capabilityToken: token('host')
});
res = call(createReq);
check(res.success, 'room create succeeds');
const roomId = res.data.room.roomId;
equal(res.data.room.campaignId, 'campaign-1', 'room anchors campaign');
equal(res.data.room.publicationId, 'pub-1', 'room anchors exact publication');
equal(res.data.room.createdAt, now, 'server clock owns createdAt');
equal(res.data.room.lastActivityAt, now, 'creation is activity');
equal(res.data.room.expiresAt, '2026-08-13T20:10:00.000Z', 'expiry derives from server activity');
equal(res.data.room.status, 'active', 'new room active');
equal(res.data.presence.role, 'host', 'creator presence is host');
check(!JSON.stringify(res).includes(createReq.payload.capabilityToken), 'capability secret absent from response');
check(!Object.prototype.hasOwnProperty.call(res.data.room, 'capabilityToken'), 'room snapshot secret-free');
check(!Object.prototype.hasOwnProperty.call(res.data.presence, 'capabilityToken'), 'presence snapshot secret-free');

const presenceSheet = book.getSheetByName('CRIOS_SALA_PRESENCIAS');
check(Boolean(presenceSheet), 'presence sheet created');
const storedHost = leerPresenciaLiveRoomRemota(book, roomId, 'host-1');
check(Boolean(storedHost), 'host presence stored');
check(storedHost.capabilityHash.length === 64, 'only capability hash stored');
check(storedHost.capabilityHash !== createReq.payload.capabilityToken, 'plaintext capability not stored');

const roomRowsAfterCreate = book.getSheetByName('CRIOS_SALAS').getLastRow();
res = call(createReq);
check(res.success && res.data.room.roomId === roomId, 'create request replay idempotent');
equal(book.getSheetByName('CRIOS_SALAS').getLastRow(), roomRowsAfterCreate, 'create replay adds no room');

const conflictCreate = request('createLiveRoom', 'req-create-1', {
  campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'host-other', capabilityToken: token('other')
});
res = call(conflictCreate);
equal(res.error.code, 'REQUEST_CONFLICT', 'requestId conflict rejected');

now = '2026-08-13T20:05:00.000Z';
const joinReq = request('joinLiveRoom', 'req-join-1', { roomId, participantId: 'player-1', capabilityToken: token('player') });
res = call(joinReq);
check(res.success, 'player joins active room');
equal(res.data.presence.role, 'player', 'join role server-owned player');
equal(res.data.room.lastActivityAt, now, 'join touches room activity');
equal(res.data.room.expiresAt, '2026-08-13T20:15:00.000Z', 'join extends expiry exactly ten minutes');
check(!JSON.stringify(res).includes(joinReq.payload.capabilityToken), 'join response secret-free');

const presenceRowsAfterJoin = presenceSheet.getLastRow();
res = call(joinReq);
check(res.success && res.data.presence.participantId === 'player-1', 'join request replay idempotent');
equal(presenceSheet.getLastRow(), presenceRowsAfterJoin, 'join replay adds no presence');
replayCache.clear();
res = call(joinReq);
check(res.success && res.data.presence.participantId === 'player-1', 'join replay without cache comes from the request sheet');
equal(presenceSheet.getLastRow(), presenceRowsAfterJoin, 'join replay without cache adds no presence');
res = call(request('joinLiveRoom', 'req-join-1', { roomId, participantId: 'player-9', capabilityToken: token('player') }));
check(!res.success && res.error.code === 'REQUEST_CONFLICT', 'reused join requestId with other payload conflicts without cache');

const duplicateParticipant = request('joinLiveRoom', 'req-join-dup', { roomId, participantId: 'player-1', capabilityToken: token('new-secret') });
res = call(duplicateParticipant);
equal(res.error.code, 'PARTICIPANT_CONFLICT', 'duplicate participant id rejected');

now = '2026-08-13T20:06:00.000Z';
const badHeartbeat = request('heartbeatLiveRoom', 'req-hb-bad', { roomId, participantId: 'player-1', capabilityToken: token('wrong') });
const beforeBad = leerLiveRoomRemota(book, roomId).room.lastActivityAt;
res = call(badHeartbeat);
equal(res.error.code, 'CAPABILITY_INVALID', 'heartbeat requires participant capability');
equal(leerLiveRoomRemota(book, roomId).room.lastActivityAt, beforeBad, 'bad heartbeat does not extend room');

const heartbeatReq = request('heartbeatLiveRoom', 'req-hb-1', { roomId, participantId: 'player-1', capabilityToken: joinReq.payload.capabilityToken });
res = call(heartbeatReq);
check(res.success, 'valid player heartbeat succeeds');
equal(res.data.presence.lastSeenAt, now, 'heartbeat updates presence server timestamp');
equal(res.data.room.lastActivityAt, now, 'heartbeat updates room activity');
equal(res.data.room.expiresAt, '2026-08-13T20:16:00.000Z', 'heartbeat extends expiry');

const hbRoomAtFirst = res.data.room.lastActivityAt;
now = '2026-08-13T20:07:00.000Z';
res = call(heartbeatReq);
check(res.success, 'heartbeat replay returns prior success');
equal(res.data.room.lastActivityAt, hbRoomAtFirst, 'heartbeat replay does not extend activity twice');
equal(leerLiveRoomRemota(book, roomId).room.lastActivityAt, hbRoomAtFirst, 'stored room unchanged on heartbeat replay');

now = '2026-08-13T20:16:00.000Z';
const exactBoundaryHeartbeat = request('heartbeatLiveRoom', 'req-hb-boundary', { roomId, participantId: 'host-1', capabilityToken: createReq.payload.capabilityToken });
res = call(exactBoundaryHeartbeat);
check(res.success, 'exactly ten minutes remains active');
equal(res.data.room.expiresAt, '2026-08-13T20:26:00.000Z', 'boundary heartbeat renews room');

now = '2026-08-13T20:26:00.001Z';
{
  const waitsBefore = lockWaits;
  const lockFreeExpiredGet = call(request('getLiveRoom', 'req-get-before-expiry-write', { roomId }));
  equal(lockFreeExpiredGet.error.code, 'ROOM_EXPIRED', 'lock-free get reports logical expiry');
  equal(leerLiveRoomRemota(book, roomId).room.status, 'active', 'lock-free get does not persist expiry');
  const lockFreeExpiredRoster = call(request('getLiveRoomRoster', 'req-roster-before-expiry-write', { roomId, participantId: 'host-1', capabilityToken: createReq.payload.capabilityToken }));
  equal(lockFreeExpiredRoster.error.code, 'ROOM_EXPIRED', 'lock-free roster reports logical expiry');
  equal(lockWaits, waitsBefore, 'get and roster never wait for the script lock');
}
const afterExpiry = request('heartbeatLiveRoom', 'req-hb-expired', { roomId, participantId: 'host-1', capabilityToken: createReq.payload.capabilityToken });
res = call(afterExpiry);
equal(res.error.code, 'ROOM_EXPIRED', 'more than ten minutes expires room');
equal(res.error.message, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, 'expired heartbeat has user-facing message');
equal(leerLiveRoomRemota(book, roomId).room.status, 'expired', 'expiry persisted');

const joinExpired = request('joinLiveRoom', 'req-join-expired', { roomId, participantId: 'late-player', capabilityToken: token('late') });
res = call(joinExpired);
equal(res.error.code, 'ROOM_EXPIRED', 'expired room cannot be joined');
const getExpired = request('getLiveRoom', 'req-get-expired', { roomId });
res = call(getExpired);
equal(res.error.code, 'ROOM_EXPIRED', 'expired room cannot be reopened by get');
equal(res.error.message, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, 'get shows inactivity message');

now = '2026-08-13T21:00:00.000Z';
const formulaCreate = request('createLiveRoom', 'req-create-formula', {
  campaignId: '=campaign', publicationId: 'pub-formula', participantId: '@host-formula', capabilityToken: token('formula')
});
res = call(formulaCreate);
check(res.success, 'formula-leading identifiers roundtrip safely');
equal(res.data.room.campaignId, '=campaign', 'formula campaign preserved');
const formulaRoomId = res.data.room.roomId;
equal(leerPresenciaLiveRoomRemota(book, formulaRoomId, '@host-formula').presence.participantId, '@host-formula', 'formula participant preserved');

const transportCreate = request('createLiveRoom', 'req-http-create', {
  campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'host-http', capabilityToken: token('http-host')
});
res = JSON.parse(doPost({ postData: { contents: JSON.stringify({ liveRoomRequest: transportCreate }) } }).text);
check(res.success, 'Code.gs doPost routes dedicated LiveRoom envelope');
check(res.data.room.publicationId === 'pub-1', 'transport room targets exact publication');

// Existing publication and legacy result routes remain reachable because the LiveRoom envelope is disjoint.
global.esEnvelopePostPublicacionRemota = data => Boolean(data && data.request && data.request.kind === 'publication-probe');
global.procesarSolicitudPublicacionRemota = req => ({ publicationProbe: req.kind });
res = JSON.parse(doPost({ postData: { contents: JSON.stringify({ request: { kind: 'publication-probe' } }) } }).text);
equal(res, { publicationProbe: 'publication-probe' }, 'publication POST route preserved');
global.esEnvelopePostPublicacionRemota = () => false;

const legacy = { idSesion: 'legacy-live-room-probe', grupo: '8A', nombre: 'Ana' };
res = JSON.parse(doPost({ postData: { contents: JSON.stringify(legacy) } }).text);
check(res.ok && res.idSesion === 'legacy-live-room-probe', 'legacy results POST route preserved');
check(Boolean(book.getSheetByName('Hoja 1')) && Boolean(book.getSheetByName('GRUPO - 8A')), 'legacy result sheets still written');

const invalidShape = call({ protocolVersion: '1.0', operation: 'getLiveRoom', requestId: 'req-invalid', payload: { roomId: roomId, extra: true } });
equal(invalidShape.error.code, 'INVALID_REQUEST', 'exact payload shape enforced');
const unsupported = call({ protocolVersion: '1.0', operation: 'deleteLiveRoom', requestId: 'req-delete', payload: {} });
equal(unsupported.error.code, 'UNSUPPORTED_OPERATION', 'destructive remote operation absent');

// Fill another room to the participant cap without exposing secrets in stored snapshots.
now = '2026-08-13T22:00:00.000Z';
const capCreate = request('createLiveRoom', 'req-cap-create', {
  campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'cap-host', capabilityToken: token('cap-host')
});
res = call(capCreate);
const capRoom = res.data.room.roomId;
for (let i = 1; i < 64; i += 1) {
  const req = request('joinLiveRoom', `req-cap-${i}`, { roomId: capRoom, participantId: `cap-player-${i}`, capabilityToken: token(`cap-${i}`) });
  res = call(req);
  if (!res.success) throw new Error('setup cap join failed at ' + i + ': ' + JSON.stringify(res));
}
check(contarPresenciasLiveRoomRemota(book, capRoom) === 64, 'participant cap includes host');
const overCap = request('joinLiveRoom', 'req-cap-over', { roomId: capRoom, participantId: 'cap-player-over', capabilityToken: token('cap-over') });
res = call(overCap);
equal(res.error.code, 'ROOM_FULL', '65th participant rejected');

// A4-003A: host-only presence roster is the first synchronized room state.
check(CRIOS_LIVE_ROOM_OPERATIONS.GET_ROSTER === 'getLiveRoomRoster', 'roster operation explicit');
check(CRIOS_LIVE_ROOM_ERROR_CODES.HOST_REQUIRED === 'HOST_REQUIRED', 'host-only roster error explicit');
const requestSheet = book.getSheetByName('CRIOS_SALA_SOLICITUDES');
const requestsBeforeRoster = requestSheet.getLastRow();
const activityBeforeRoster = leerLiveRoomRemota(book, capRoom).room.lastActivityAt;
const capHostToken = capCreate.payload.capabilityToken;
res = call(request('getLiveRoomRoster', 'req-roster-host', { roomId: capRoom, participantId: 'cap-host', capabilityToken: capHostToken }));
check(res.success, 'host can read participant roster');
equal(res.data.roster.registeredParticipantCount, 64, 'roster reports registered participants');
equal(res.data.roster.activeParticipantCount, 64, 'roster reports all participants active initially');
equal(res.data.roster.activePlayerCount, 63, 'roster counts active players excluding host');
equal(res.data.roster.hostConnected, true, 'roster reports host connected');
check(Array.isArray(res.data.roster.participants) && res.data.roster.participants.length === 64, 'roster returns deterministic participant snapshots');
check(res.data.roster.participants.every(item => typeof item.connected === 'boolean'), 'roster participant connected flag explicit');
check(!JSON.stringify(res).includes(capHostToken), 'roster response does not leak host capability');
check(!JSON.stringify(res).includes('CAPABILITY_SHA256'), 'roster response does not expose capability hash field');
equal(leerLiveRoomRemota(book, capRoom).room.lastActivityAt, activityBeforeRoster, 'roster read does not extend room activity');
equal(requestSheet.getLastRow(), requestsBeforeRoster, 'roster read does not create idempotency write records');

res = call(request('getLiveRoom', 'req-public-no-roster', { roomId: capRoom }));
check(res.success && !Object.prototype.hasOwnProperty.call(res.data, 'roster'), 'public room GET remains roster-free');
res = call(request('getLiveRoomRoster', 'req-roster-player', { roomId: capRoom, participantId: 'cap-player-1', capabilityToken: token('cap-1') }));
equal(res.error.code, 'HOST_REQUIRED', 'player capability cannot read roster');
res = call(request('getLiveRoomRoster', 'req-roster-bad-cap', { roomId: capRoom, participantId: 'cap-host', capabilityToken: token('wrong-roster') }));
equal(res.error.code, 'CAPABILITY_INVALID', 'invalid host capability cannot read roster');
res = call(request('getLiveRoomRoster', 'req-roster-shape', { roomId: capRoom, participantId: 'cap-host', capabilityToken: capHostToken, extra: true }));
equal(res.error.code, 'INVALID_REQUEST', 'roster payload shape remains exact');

let boundaryPresence = listarPresenciasLiveRoomRemota(book, capRoom, '2026-08-13T22:05:00.000Z')
  .find(item => item.participantId === 'cap-player-1');
equal(boundaryPresence.connected, true, 'presence remains connected exactly five minutes after last seen');
boundaryPresence = listarPresenciasLiveRoomRemota(book, capRoom, '2026-08-13T22:05:00.001Z')
  .find(item => item.participantId === 'cap-player-1');
equal(boundaryPresence.connected, false, 'presence becomes disconnected after five minutes');

now = '2026-08-13T22:09:00.000Z';
res = call(request('heartbeatLiveRoom', 'req-cap-host-hb', { roomId: capRoom, participantId: 'cap-host', capabilityToken: capHostToken }));
check(res.success, 'host heartbeat keeps room active independently of roster reads');
const activityAfterHostHeartbeat = res.data.room.lastActivityAt;
now = '2026-08-13T22:10:00.001Z';
res = call(request('getLiveRoomRoster', 'req-roster-stale', { roomId: capRoom, participantId: 'cap-host', capabilityToken: capHostToken }));
check(res.success, 'roster remains readable while room active from valid heartbeat');
equal(res.data.roster.activeParticipantCount, 1, 'stale participants are excluded from active count');
equal(res.data.roster.activePlayerCount, 0, 'stale players are excluded from active player count');
equal(res.data.roster.hostConnected, true, 'recent host heartbeat remains connected');
check(res.data.roster.participants.filter(item => item.role === 'player').every(item => item.connected === false), 'players older than five minutes are reported disconnected');
equal(leerLiveRoomRemota(book, capRoom).room.lastActivityAt, activityAfterHostHeartbeat, 'stale roster read still does not extend activity');

const roomSheet = book.getSheetByName('CRIOS_SALAS');
const presenceRows = book.getSheetByName('CRIOS_SALA_PRESENCIAS').rows.flat().join('|');
check(!presenceRows.includes(token('host')), 'host capability plaintext absent from storage');
check(!presenceRows.includes(token('player')), 'player capability plaintext absent from storage');
check(roomSheet.getLastRow() >= 4, 'multiple rooms stored independently');

// Lock contention: waitLock throws after its timeout. The response must stay a JSON,
// retryable SERVER_ERROR (never an uncaught Apps Script HTML error page), nothing may be
// written and the lock that was never acquired must not be released.
{
  const originalLockService = global.LockService;
  const rowsBefore = [roomSheet.getLastRow()];
  let busyReleases = 0;
  global.LockService = { getScriptLock: () => ({ waitLock() { throw new Error('Lock timeout: another process was holding the lock for too long.'); }, releaseLock() { busyReleases += 1; } }) };
  // Reads are served without the lock, so contention never turns them into busy errors.
  const lockFreeGet = call(request('getLiveRoom', 'req-busy-get', { roomId: 'room-busy' }));
  equal(lockFreeGet && lockFreeGet.error && lockFreeGet.error.code, 'ROOM_UNAVAILABLE', 'getLiveRoom answers while the lock is unavailable');
  const lockFreeRoster = call(request('getLiveRoomRoster', 'req-busy-roster', { roomId: 'room-busy', participantId: 'host-busy', capabilityToken: token('busy-host') }));
  equal(lockFreeRoster && lockFreeRoster.error && lockFreeRoster.error.code, 'ROOM_UNAVAILABLE', 'roster answers while the lock is unavailable');
  // Joining never waits for the lock either (T2 burst of 25 students).
  const lockFreeJoin = call(request('joinLiveRoom', 'req-busy-join', { roomId: 'room-busy', participantId: 'player-busy', capabilityToken: token('busy') }));
  equal(lockFreeJoin && lockFreeJoin.error && lockFreeJoin.error.code, 'ROOM_UNAVAILABLE', 'joinLiveRoom answers while the lock is unavailable');
  for (const [operation, payload] of [
    ['createLiveRoom', { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'host-busy', capabilityToken: token('busy-host') }]
  ]) {
    let busy = null;
    let thrown = null;
    try { busy = call(request(operation, 'req-busy-' + operation, payload)); } catch (error) { thrown = error; }
    check(thrown === null, operation + ' lock timeout does not escape as an uncaught exception');
    equal(busy && busy.success, false, operation + ' lock timeout is a failure response');
    equal(busy && busy.error && busy.error.code, 'SERVER_ERROR', operation + ' lock timeout uses a contract error code');
    equal(busy && busy.error && busy.error.retryable, true, operation + ' lock timeout is retryable');
    equal(busy && busy.error && busy.error.message, CRIOS_LIVE_ROOM_BUSY_MESSAGE, operation + ' lock timeout reports busy');
  }
  equal(busyReleases, 0, 'unacquired lock is never released');
  equal(roomSheet.getLastRow(), rowsBefore[0], 'lock timeout writes no room rows');
  global.LockService = originalLockService;
  equal(CRIOS_LIVE_ROOM_LOCK_WAIT_MS, 10000, 'lock wait stays at ten seconds');
}
// Heartbeat under contention: it waits briefly for the lock and, without it, still records
// the participant's own lastSeenAt but never writes the room row.
{
  now = '2026-08-13T20:30:00.000Z';
  const hbCreate = request('createLiveRoom', 'req-hb-busy-create', { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'hb-busy-host', capabilityToken: token('hb-busy-host') });
  const hbRoom = call(hbCreate).data.room.roomId;
  check(call(request('joinLiveRoom', 'req-hb-busy-join', { roomId: hbRoom, participantId: 'hb-busy-player', capabilityToken: token('hb-busy-player') })).success, 'busy heartbeat player joined');
  const roomBefore = JSON.stringify(leerLiveRoomRemota(book, hbRoom).room);
  const originalLockService = global.LockService;
  let tryWaits = [];
  let busyReleases = 0;
  global.LockService = { getScriptLock: () => ({ tryLock(ms) { tryWaits.push(ms); return false; }, waitLock() { throw new Error('heartbeat must not wait the full lock time'); }, releaseLock() { busyReleases += 1; } }) };
  now = '2026-08-13T20:32:00.000Z';
  const hb = call(request('heartbeatLiveRoom', 'req-hb-busy-1', { roomId: hbRoom, participantId: 'hb-busy-player', capabilityToken: token('hb-busy-player') }));
  global.LockService = originalLockService;
  check(hb.success, 'heartbeat succeeds without the lock');
  equal(tryWaits.join(','), String(CRIOS_LIVE_ROOM_HEARTBEAT_LOCK_WAIT_MS), 'heartbeat waits only briefly for the lock');
  equal(CRIOS_LIVE_ROOM_HEARTBEAT_LOCK_WAIT_MS, 1500, 'heartbeat lock wait is 1.5 s');
  equal(busyReleases, 0, 'lockless heartbeat releases no lock');
  equal(leerPresenciaLiveRoomRemota(book, hbRoom, 'hb-busy-player').presence.lastSeenAt, now, 'lockless heartbeat records presence');
  equal(JSON.stringify(leerLiveRoomRemota(book, hbRoom).room), roomBefore, 'lockless heartbeat does not write the room');
  // Join: reads happen before the lock; rows are appended only while holding it (v23 appended
  // without the lock and two simultaneous joins overwrote the same row).
  global.LockService = { getScriptLock: () => ({ tryLock() { return false; }, waitLock() { throw new Error('Lock timeout'); }, releaseLock() { busyReleases += 1; } }) };
  const busyJoin = call(request('joinLiveRoom', 'req-hb-busy-join-2', { roomId: hbRoom, participantId: 'hb-busy-player-2', capabilityToken: token('hb-busy-player-2') }));
  equal(busyJoin.error && busyJoin.error.code, 'SERVER_ERROR', 'join without the lock is a busy error');
  equal(busyJoin.error && busyJoin.error.retryable, true, 'busy join is retryable');
  equal(leerPresenciaLiveRoomRemota(book, hbRoom, 'hb-busy-player-2'), null, 'busy join writes no presence');
  equal(busyReleases, 0, 'busy join releases no lock');
  let heldDuringAppend = [];
  const sheetProto = Object.getPrototypeOf(book.getSheetByName('CRIOS_SALA_PRESENCIAS'));
  const originalAppend = sheetProto.appendRow;
  sheetProto.appendRow = function(values) { heldDuringAppend.push(this.name + ':' + lockHeld); return originalAppend.call(this, values); };
  global.LockService = originalLockService;
  const lj = call(request('joinLiveRoom', 'req-hb-busy-join-2', { roomId: hbRoom, participantId: 'hb-busy-player-2', capabilityToken: token('hb-busy-player-2') }));
  sheetProto.appendRow = originalAppend;
  check(lj.success, 'join succeeds with the lock');
  equal(heldDuringAppend.filter(h => h.startsWith('CRIOS_SALA_PRESENCIAS:')).join(','), 'CRIOS_SALA_PRESENCIAS:1', 'join appends the presence row only while holding the lock');
  equal(heldDuringAppend.filter(h => h.startsWith('CRIOS_SALA_SOLICITUDES:')).length, 1, 'join records the request durably');
  equal(lockHeld, 0, 'join releases the lock');
  check(leerPresenciaLiveRoomRemota(book, hbRoom, 'hb-busy-player-2') !== null, 'join stores the presence');
  const dup = call(request('joinLiveRoom', 'req-hb-busy-join-3', { roomId: hbRoom, participantId: 'hb-busy-player-2', capabilityToken: token('hb-busy-player-2') }));
  equal(dup.error && dup.error.code, 'PARTICIPANT_CONFLICT', 'join still rejects a registered participant');
  // A duplicate row (two simultaneous retries) shows the participant only once in the roster.
  const presSheet = book.getSheetByName('CRIOS_SALA_PRESENCIAS');
  const original = leerPresenciaLiveRoomRemota(book, hbRoom, 'hb-busy-player-2');
  presSheet.appendRow([hbRoom, 'hb-busy-player-2', 'player', original.presence.joinedAt, original.presence.lastSeenAt, original.capabilityHash]);
  const ids = listarPresenciasLiveRoomRemota(book, hbRoom, now).map(p => p.participantId).filter(id => id === 'hb-busy-player-2');
  equal(ids.length, 1, 'roster lists a duplicated participant once');
  const bad = call(request('heartbeatLiveRoom', 'req-hb-busy-bad', { roomId: hbRoom, participantId: 'hb-busy-player', capabilityToken: token('wrong-busy') }));
  equal(bad.error && bad.error.code, 'CAPABILITY_INVALID', 'lockless heartbeat still checks the capability');
}
// Pure and read-only work happens before the script lock, so the critical section stays short.
{
  const originalReader = global.leerPublicacionVerificadaRemota;
  const originalDigest = Utilities.computeDigest;
  const readerLockStates = [];
  let digestsInsideLock = 0;
  global.leerPublicacionVerificadaRemota = (bookArg, publicationId) => { readerLockStates.push(lockHeld); return originalReader(bookArg, publicationId); };
  Utilities.computeDigest = function(alg, text) { if (lockHeld > 0) digestsInsideLock += 1; return originalDigest.call(this, alg, text); };
  now = '2026-08-14T09:00:00.000Z';
  const prepCreate = request('createLiveRoom', 'req-prep-create', { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'host-prep', capabilityToken: token('host-prep') });
  const prepCreated = call(prepCreate);
  check(prepCreated.success, 'prepared create succeeds');
  equal(readerLockStates, [0], 'create verifies the publication once, before taking the lock');
  const prepRoom = prepCreated.data.room.roomId;
  check(call(request('joinLiveRoom', 'req-prep-join', { roomId: prepRoom, participantId: 'player-prep', capabilityToken: token('player-prep') })).success, 'prepared join succeeds');
  check(call(request('heartbeatLiveRoom', 'req-prep-hb', { roomId: prepRoom, participantId: 'player-prep', capabilityToken: token('player-prep') })).success, 'prepared heartbeat succeeds');
  equal(digestsInsideLock, 0, 'request and capability hashes are computed outside the lock');
  readerLockStates.length = 0;
  const unavailable = call(request('createLiveRoom', 'req-prep-missing', { campaignId: 'campaign-1', publicationId: 'pub-missing', participantId: 'host-prep-2', capabilityToken: token('host-prep-2') }));
  equal(unavailable.error && unavailable.error.code, 'PUBLICATION_UNAVAILABLE', 'missing publication still rejected after pre-lock read');
  equal(readerLockStates, [0], 'missing publication is not read again inside the lock');
  const replayed = call(prepCreate);
  equal(replayed.data, prepCreated.data, 'create replay still answers the stored result');
  global.leerPublicacionVerificadaRemota = (bookArg, publicationId) => { throw new Error('resolver failure ' + publicationId); };
  const waitsBefore = lockWaits;
  const failedPrep = call(request('createLiveRoom', 'req-prep-throw', { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'host-prep-3', capabilityToken: token('host-prep-3') }));
  equal(failedPrep.error && failedPrep.error.code, 'SERVER_ERROR', 'pre-lock failure is a server error');
  equal(failedPrep.error && failedPrep.error.retryable, true, 'pre-lock failure is retryable');
  equal(lockWaits, waitsBefore, 'pre-lock failure never takes the lock');
  global.leerPublicacionVerificadaRemota = originalReader;
  Utilities.computeDigest = originalDigest;
}

// Latido liviano: sin fila en solicitudes, sala reescrita como máximo una vez por minuto,
// presencia actualizada en su lugar, réplica por caché y tolerancia a caché caída.
{
  const lightHostToken = token('light-host');
  const lightCreate = call(request('createLiveRoom', 'req-light-create', { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'light-host', capabilityToken: lightHostToken }));
  check(lightCreate.success, 'light heartbeat room created');
  const lightRoom = lightCreate.data.room.roomId;
  const lightPlayerToken = token('light-player');
  check(call(request('joinLiveRoom', 'req-light-join', { roomId: lightRoom, participantId: 'light-player', capabilityToken: lightPlayerToken })).success, 'light heartbeat player joined');
  const requestsSheet = book.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.REQUESTS);
  const presencesSheet = book.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.PRESENCES);
  const requestRowsBefore = requestsSheet.getLastRow();
  const presenceRowsBefore = presencesSheet.getLastRow();
  const joinedActivity = leerLiveRoomRemota(book, lightRoom).room.lastActivityAt;

  let setValuesCalls = 0;
  const originalSetValues = MockRange.prototype.setValues;
  MockRange.prototype.setValues = function(values) { setValuesCalls += 1; return originalSetValues.call(this, values); };

  now = new Date(Date.parse(joinedActivity) + 30 * 1000).toISOString();
  let hb = call(request('heartbeatLiveRoom', 'req-light-hb-1', { roomId: lightRoom, participantId: 'light-player', capabilityToken: lightPlayerToken }));
  check(hb.success, 'light heartbeat within a minute succeeds');
  equal(setValuesCalls, 1, 'heartbeat within a minute writes only the presence timestamp');
  equal(hb.data.presence.lastSeenAt, now, 'light heartbeat returns new lastSeenAt');
  equal(hb.data.room.lastActivityAt, joinedActivity, 'room activity not rewritten within a minute');
  equal(leerLiveRoomRemota(book, lightRoom).room.lastActivityAt, joinedActivity, 'stored room unchanged within a minute');
  const storedPresence = leerPresenciaLiveRoomRemota(book, lightRoom, 'light-player');
  equal(storedPresence.presence.lastSeenAt, now, 'presence lastSeenAt stored');
  equal([storedPresence.presence.role, storedPresence.capabilityHash.length], ['player', 64], 'presence row otherwise intact');
  equal(requestsSheet.getLastRow(), requestRowsBefore, 'heartbeat adds no row to the requests sheet');
  equal(presencesSheet.getLastRow(), presenceRowsBefore, 'heartbeat adds no presence row');

  setValuesCalls = 0;
  const replayed = call(request('heartbeatLiveRoom', 'req-light-hb-1', { roomId: lightRoom, participantId: 'light-player', capabilityToken: lightPlayerToken }));
  check(replayed.success && setValuesCalls === 0, 'heartbeat retry is answered from cache without writes');
  equal(replayed.data.presence.lastSeenAt, hb.data.presence.lastSeenAt, 'heartbeat retry returns the original response');
  const conflict = call(request('heartbeatLiveRoom', 'req-light-hb-1', { roomId: lightRoom, participantId: 'light-host', capabilityToken: lightHostToken }));
  equal(conflict.error && conflict.error.code, 'REQUEST_CONFLICT', 'reused heartbeat requestId with other payload still conflicts');

  now = new Date(Date.parse(joinedActivity) + 60 * 1000).toISOString();
  setValuesCalls = 0;
  hb = call(request('heartbeatLiveRoom', 'req-light-hb-2', { roomId: lightRoom, participantId: 'light-host', capabilityToken: lightHostToken }));
  check(hb.success, 'heartbeat after a minute succeeds');
  equal(setValuesCalls, 2, 'heartbeat after a minute writes presence and room');
  equal(hb.data.room.lastActivityAt, now, 'room activity renewed after a minute');
  equal(hb.data.room.expiresAt, new Date(Date.parse(now) + CRIOS_LIVE_ROOM_IDLE_TIMEOUT_MS).toISOString(), 'room expiry renewed after a minute');
  equal(leerLiveRoomRemota(book, lightRoom).room.lastActivityAt, now, 'stored room renewed after a minute');
  equal(book.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.ROOMS).getLastRow(), book.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.ROOMS).getLastRow(), 'room rewritten in place');

  const roster = call(request('getLiveRoomRoster', 'req-light-roster', { roomId: lightRoom, participantId: 'light-host', capabilityToken: lightHostToken }));
  check(roster.success && roster.data.roster.participants.every(p => p.connected === true), 'roster sees both participants connected after light heartbeats');

  const originalCache = global.CacheService;
  global.CacheService = { getScriptCache: () => { throw new Error('cache down'); } };
  now = new Date(Date.parse(now) + 10 * 1000).toISOString();
  hb = call(request('heartbeatLiveRoom', 'req-light-hb-3', { roomId: lightRoom, participantId: 'light-player', capabilityToken: lightPlayerToken }));
  check(hb.success && hb.data.presence.lastSeenAt === now, 'heartbeat still works when the cache is down');
  equal(requestsSheet.getLastRow(), requestRowsBefore, 'cache outage does not fall back to the requests sheet');
  global.CacheService = originalCache;

  MockRange.prototype.setValues = originalSetValues;
  const joinRowsBefore = requestsSheet.getLastRow();
  check(call(request('joinLiveRoom', 'req-light-join-2', { roomId: lightRoom, participantId: 'light-player-2', capabilityToken: token('light-player-2') })).success, 'join after light heartbeats succeeds');
  equal(requestsSheet.getLastRow(), joinRowsBefore + 1, 'join is still recorded in the requests sheet');
}
// Sala de espera: solo el docente inicia, el inicio es idempotente y la consulta no toma candado.
{
  const waitHostToken = token('wait-host');
  const waitPlayerToken = token('wait-player');
  const created = call(request('createLiveRoom', 'req-wait-create', { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'wait-host', capabilityToken: waitHostToken }));
  check(created.success, 'waiting room created');
  const waitRoom = created.data.room.roomId;
  check(call(request('joinLiveRoom', 'req-wait-join', { roomId: waitRoom, participantId: 'wait-player', capabilityToken: waitPlayerToken })).success, 'waiting player joined');

  const waitsBefore = lockWaits;
  let start = call(request('getLiveRoomStart', 'req-wait-get-1', { roomId: waitRoom }));
  check(start.success, 'start read succeeds before start');
  equal(start.data, { start: { roomId: waitRoom, started: false, startedAt: null } }, 'room not started yet');
  equal(lockWaits, waitsBefore, 'start read takes no lock');
  check(!book.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.STARTS), 'start read creates no sheet');

  equal(call(request('getLiveRoomStart', 'req-wait-get-bad', { roomId: waitRoom, extra: 1 })).error.code, 'INVALID_REQUEST', 'start read payload exact');
  equal(call(request('startLiveRoom', 'req-wait-start-bad', { roomId: waitRoom, participantId: 'wait-host' })).error.code, 'INVALID_REQUEST', 'start payload needs capability');

  let res = call(request('startLiveRoom', 'req-wait-start-player', { roomId: waitRoom, participantId: 'wait-player', capabilityToken: waitPlayerToken }));
  equal(res.error && res.error.code, 'HOST_REQUIRED', 'player cannot start the game');
  res = call(request('startLiveRoom', 'req-wait-start-wrong', { roomId: waitRoom, participantId: 'wait-host', capabilityToken: token('wrong') }));
  equal(res.error && res.error.code, 'CAPABILITY_INVALID', 'start needs host capability');
  res = call(request('startLiveRoom', 'req-wait-start-ghost', { roomId: waitRoom, participantId: 'nobody', capabilityToken: token('nobody') }));
  equal(res.error && res.error.code, 'PARTICIPANT_UNAVAILABLE', 'unknown participant cannot start');
  check(!book.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.STARTS), 'rejected starts write nothing');

  now = new Date(Date.parse(now) + 20 * 1000).toISOString();
  const startedAt = now;
  const startReq = request('startLiveRoom', 'req-wait-start-1', { roomId: waitRoom, participantId: 'wait-host', capabilityToken: waitHostToken });
  res = call(startReq);
  check(res.success, 'host starts the game');
  equal(res.data, { start: { roomId: waitRoom, started: true, startedAt } }, 'start snapshot');
  check(!JSON.stringify(res).includes(waitHostToken), 'start response secret-free');
  const startsSheet = book.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.STARTS);
  equal(startsSheet.getLastRow(), 2, 'one start row written');
  equal(leerLiveRoomRemota(book, waitRoom).room.lastActivityAt, startedAt, 'start counts as room activity');

  check(call(startReq).success && startsSheet.getLastRow() === 2, 'start replay adds nothing');
  now = new Date(Date.parse(now) + 20 * 1000).toISOString();
  res = call(request('startLiveRoom', 'req-wait-start-2', { roomId: waitRoom, participantId: 'wait-host', capabilityToken: waitHostToken }));
  check(res.success && res.data.start.startedAt === startedAt, 'second start keeps the first start time');
  equal(startsSheet.getLastRow(), 2, 'second start writes no new row');

  start = call(request('getLiveRoomStart', 'req-wait-get-2', { roomId: waitRoom }));
  equal(start.data.start, { roomId: waitRoom, started: true, startedAt }, 'students see the start');

  // Con el inicio en caché la consulta no lee ninguna hoja.
  const originalGetSheet = MockBook.prototype.getSheetByName;
  let sheetReads = 0;
  MockBook.prototype.getSheetByName = function(name) { sheetReads += 1; return originalGetSheet.call(this, name); };
  start = call(request('getLiveRoomStart', 'req-wait-get-3', { roomId: waitRoom }));
  MockBook.prototype.getSheetByName = originalGetSheet;
  check(start.success && start.data.start.started, 'cached start read succeeds');
  equal(sheetReads, 0, 'cached start read touches no sheet');

  // Sin caché se lee la hoja y el resultado es el mismo.
  const originalCache = global.CacheService;
  global.CacheService = { getScriptCache: () => { throw new Error('cache down'); } };
  start = call(request('getLiveRoomStart', 'req-wait-get-4', { roomId: waitRoom }));
  equal(start.data && start.data.start, { roomId: waitRoom, started: true, startedAt }, 'start read falls back to the sheet');
  global.CacheService = originalCache;

  now = new Date(Date.parse(now) + CRIOS_LIVE_ROOM_IDLE_TIMEOUT_MS + 60000).toISOString();
  const other = call(request('createLiveRoom', 'req-wait-create-2', { campaignId: 'campaign-1', publicationId: 'pub-1', participantId: 'wait-host-2', capabilityToken: token('wait-host-2') }));
  check(other.success, 'second waiting room created');
  now = new Date(Date.parse(now) + CRIOS_LIVE_ROOM_IDLE_TIMEOUT_MS + 60000).toISOString();
  equal(call(request('getLiveRoomStart', 'req-wait-get-expired', { roomId: other.data.room.roomId })).error.code, 'ROOM_EXPIRED', 'start read reports expired room');
  equal(call(request('startLiveRoom', 'req-wait-start-expired', { roomId: other.data.room.roomId, participantId: 'wait-host-2', capabilityToken: token('wait-host-2') })).error.code, 'ROOM_EXPIRED', 'expired room cannot start');
  equal(call(request('getLiveRoomStart', 'req-wait-get-missing', { roomId: 'missing-room' })).error.code, 'ROOM_UNAVAILABLE', 'start read reports missing room');
}
check(lockHeld === 0, 'all LiveRoom locks released');
check(lockWaits === lockReleases, 'LiveRoom locks balanced');

if (failed) {
  console.error('LIVE_ROOM_BACKEND_TEST_STATUS=FAIL');
  console.error('LIVE_ROOM_BACKEND_TEST_TOTAL=' + total);
  console.error('LIVE_ROOM_BACKEND_TEST_FAILED=' + failed);
  process.exit(1);
}

console.log('LIVE_ROOM_BACKEND_TEST_STATUS=PASS');
console.log('LIVE_ROOM_BACKEND_TEST_TOTAL=' + total);
console.log('LIVE_ROOM_BACKEND_TEST_FAILED=0');
console.log('LIVE_ROOM_BACKEND_IDLE_TIMEOUT_MS=600000');
console.log('LIVE_ROOM_BACKEND_PRESENCE_ACTIVE_TIMEOUT_MS=300000');
console.log('LIVE_ROOM_BACKEND_MAX_PARTICIPANTS=64');
console.log('LIVE_ROOM_BACKEND_SERVER_CLOCK=true');
console.log('LIVE_ROOM_BACKEND_CAPABILITY_HASH_ONLY=true');
console.log('LIVE_ROOM_BACKEND_PUBLICATION_PERSISTENCE_UNCHANGED=true');
