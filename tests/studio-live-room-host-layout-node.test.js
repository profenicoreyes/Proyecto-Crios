// Studio pasa el árbol de la base (módulos y zonas) a la consola junto con la sala.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = process.argv[2] || path.resolve(__dirname, '..');
const sourcePath = path.join(repo, 'js', 'studio', 'live-room', 'studio-live-room-host.js');
const source = fs.readFileSync(sourcePath, 'utf8');

let total = 0;
let failed = 0;
function check(condition, message) {
  total += 1;
  if (!condition) {
    failed += 1;
    console.error('FAIL ' + message);
  }
}
function equal(actual, expected, message) { check(actual === expected, `${message} expected=${expected} actual=${actual}`); }

const docListeners = {};
const documentStub = {
  readyState: 'loading',
  addEventListener(name, fn) { docListeners[name] = fn; },
  getElementById() { return null; },
  createElement() { throw new Error('UI not expected in controller focal tests'); },
  visibilityState: 'visible'
};
const windowStub = {
  document: documentStub,
  location: { href: 'https://example.test/studio/index.html' },
  setInterval() { return 1; },
  clearInterval() {},
  crypto: {
    randomUUID() { return '00000000-0000-4000-8000-000000000001'; },
    getRandomValues(bytes) { for (let i = 0; i < bytes.length; i += 1) bytes[i] = i; return bytes; }
  },
  sessionStorage: {
    getItem() { return null; },
    setItem() {},
    removeItem() {}
  },
  localStorage: {
    getItem() { return null; },
    setItem() {},
    removeItem() {}
  }
};
const context = {Set, Map, Error, Array, Object,
  window: windowStub,
  document: documentStub,
  URL,
  URLSearchParams,
  Uint8Array,
  Object,
  Array,
  String,
  Number,
  Boolean,
  JSON,
  Math,
  Date,
  encodeURIComponent,
  console
};
windowStub.window = windowStub;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(repo, 'js/base/base-layout-model.js'), 'utf8'), context);
vm.runInContext(source, context, { filename: sourcePath });
const api = windowStub.CRIOS_STUDIO_LIVE_ROOM_HOST;

check(Boolean(api), 'host API exported');
equal(api.version, '1.4.0', 'version');
equal(api.heartbeatIntervalMs, 120000, 'heartbeat interval');
equal(api.rosterRefreshIntervalMs, 30000, 'roster refresh interval');
equal(api.foregroundRefreshMinIntervalMs, 30000, 'foreground refresh min interval');
equal(api.contextKey, 'crios-live-room-host-context-v1', 'context key');
check(source.includes('window.localStorage'), 'host context supports persistent browser storage');
check(source.includes('window.sessionStorage'), 'host context keeps session mirror');
check(source.includes('var persisted = write(persistent, value)'), 'host context requires persistent write');
check(!source.includes('asociada a esta pestaña'), 'host context error is not tab scoped');

check(typeof api.createHostController === 'function', 'controller factory exported');
check(typeof api.buildPlayerHref === 'function', 'player href builder exported');
check(typeof api.buildHostConsoleHref === 'function', 'host console href builder exported');
check(typeof api.bootstrapUi === 'function', 'UI bootstrap exported');
check(Boolean(docListeners.DOMContentLoaded), 'DOMContentLoaded bootstrap registered');

const href = api.buildPlayerHref(
  '../index.html?campaignId=camp-1&publicationId=pub-1',
  'room-1',
  'https://example.test/studio/index.html'
);
const hrefUrl = new URL(href);
equal(hrefUrl.origin, 'https://example.test', 'player href origin');
equal(hrefUrl.pathname, '/index.html', 'player href runtime path');
equal(hrefUrl.searchParams.get('campaignId'), 'camp-1', 'player href campaign id');
equal(hrefUrl.searchParams.get('publicationId'), 'pub-1', 'player href publication id');
equal(hrefUrl.searchParams.get('roomId'), 'room-1', 'player href room id');
equal(api.buildPlayerHref('', 'room-1', 'https://example.test/'), '', 'empty runtime href rejected');
equal(api.buildPlayerHref('/index.html', '', 'https://example.test/'), '', 'empty room id rejected');


const consoleHref = api.buildHostConsoleHref(
  { roomId: 'room-1' },
  { campaignId: 'camp-1', publicationId: 'pub-1' },
  'https://example.test/studio/index.html'
);
const consoleUrl = new URL(consoleHref);
equal(consoleUrl.pathname, '/host/', 'host console path');
equal(consoleUrl.searchParams.get('roomId'), 'room-1', 'host console room id');
equal(consoleUrl.searchParams.get('campaignId'), 'camp-1', 'host console campaign id');
equal(consoleUrl.searchParams.get('publicationId'), 'pub-1', 'host console publication id');
check(!/capability|token|participantId/i.test(consoleUrl.search), 'host console URL contains no host secret');

function makeStorage(initial, setResult = true) {
  let value = initial || null;
  let setCalls = 0;
  let clearCalls = 0;
  return {
    get() { return value; },
    set(v) { setCalls += 1; if (setResult) value = JSON.parse(JSON.stringify(v)); return setResult; },
    clear() { clearCalls += 1; value = null; return true; },
    inspect() { return value; },
    setCalls() { return setCalls; },
    clearCalls() { return clearCalls; }
  };
}

function makeClient(overrides = {}) {
  const calls = { create: [], heartbeat: [], get: [], roster: [], forget: [] };
  const client = {
    available() { return true; },
    async createLiveRoom(campaignId, publicationId, participantId) {
      calls.create.push([campaignId, publicationId, participantId]);
      return { success: true, data: { room: { roomId: 'room-abc', campaignId, publicationId, status: 'active', expiresAt: '2099-01-01T00:10:00.000Z' }, presence: { participantId, role: 'host' } }, error: null };
    },
    async heartbeatLiveRoom(roomId, participantId) {
      calls.heartbeat.push([roomId, participantId]);
      return { success: true, data: { room: { roomId, campaignId: 'camp-1', publicationId: 'pub-1', status: 'active', expiresAt: '2099-01-01T00:10:00.000Z' }, presence: { participantId, role: 'host' } }, error: null };
    },
    async getLiveRoom(roomId) {
      calls.get.push(roomId);
      return { success: true, data: { room: { roomId, campaignId: 'camp-1', publicationId: 'pub-1', status: 'active', expiresAt: '2099-01-01T00:10:00.000Z' } }, error: null };
    },
    async getLiveRoomRoster(roomId, participantId) {
      calls.roster.push([roomId, participantId]);
      return { success: true, data: { room: { roomId, campaignId: 'camp-1', publicationId: 'pub-1', status: 'active', expiresAt: '2099-01-01T00:10:00.000Z' }, roster: { generatedAt: '2099-01-01T00:00:00.000Z', registeredParticipantCount: 2, activeParticipantCount: 2, activePlayerCount: 1, hostConnected: true, participants: [{ participantId, role: 'host', joinedAt: '2099-01-01T00:00:00.000Z', lastSeenAt: '2099-01-01T00:00:00.000Z', connected: true }, { participantId: 'player-1', role: 'player', joinedAt: '2099-01-01T00:00:00.000Z', lastSeenAt: '2099-01-01T00:00:00.000Z', connected: true }] } }, error: null };
    },
    forgetCapability(roomId, participantId) { calls.forget.push([roomId, participantId]); return true; }
  };
  Object.assign(client, overrides);
  client.calls = calls;
  return client;
}

const baseLayout = {schemaVersion: '1.0', modules: [
  {moduleId: 'energia', title: 'Centro de Energía', zones: [{zoneId: 'energia.z1', title: 'Paneles', exerciseIds: ['energy'], requires: []}]},
  {moduleId: 'invernadero', title: 'Invernadero', zones: [{zoneId: 'invernadero.z1', title: 'Cultivos', exerciseIds: ['greenhouse'], requires: []}]}
]};
const base = { available: true, campaignId: 'camp-1', publicationId: 'pub-1', href: '../index.html?campaignId=camp-1&publicationId=pub-1', missionOrder: ['energy','greenhouse'] };

(async () => {
  {
    const client = makeClient();
    const storage = makeStorage();
    const controller = api.createHostController({ client, storage, participantIdFactory: () => 'host-1', setIntervalImpl: () => 1, clearIntervalImpl() {}, now: () => 1, baseHref: 'https://example.test/studio/index.html' });
    controller.setPublication(Object.assign({}, base, { baseLayout }));
    check(controller.getState().publication.baseLayout.modules.length === 2, 'valid tree kept with the publication');
    const result = await controller.createRoom();
    equal(result.status, 'ACTIVE', 'room created');
    check(storage.inspect().baseLayout && storage.inspect().baseLayout.modules[1].moduleId === 'invernadero', 'host context carries the base tree');
    controller.destroy && controller.destroy();
  }
  {
    const client = makeClient();
    const storage = makeStorage();
    const controller = api.createHostController({ client, storage, participantIdFactory: () => 'host-2', setIntervalImpl: () => 1, clearIntervalImpl() {}, now: () => 1, baseHref: 'https://example.test/studio/index.html' });
    controller.setPublication(Object.assign({}, base, { baseLayout: { schemaVersion: '9', modules: [] } }));
    check(!controller.getState().publication.baseLayout, 'invalid tree dropped');
    await controller.createRoom();
    check(!Object.prototype.hasOwnProperty.call(storage.inspect(), 'baseLayout'), 'context without tree keeps its old shape');
    controller.destroy && controller.destroy();
  }
  check(source.includes('publicationBaseLayout(launch, missionOrder)'), 'Studio resolves the tree from the publication it launches');
  console.log((failed ? 'FAIL' : 'PASS') + ' studio-live-room-host-layout ' + (total - failed) + '/' + total);
  process.exit(failed ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
