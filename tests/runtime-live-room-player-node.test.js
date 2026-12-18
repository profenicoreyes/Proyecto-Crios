const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = process.argv[2] || path.resolve(__dirname, '..');
const sourcePath = path.join(root, 'js', 'runtime', 'live-room', 'runtime-live-room-player.js');
const source = fs.readFileSync(sourcePath, 'utf8');

let total = 0;
let failed = 0;
function check(condition, label) {
  total += 1;
  if (!condition) {
    failed += 1;
    console.error('FAIL', label);
  }
}
function eq(actual, expected, label) { check(actual === expected, `${label} expected=${expected} actual=${actual}`); }

const listeners = {};
const documentStub = {
  readyState: 'loading',
  visibilityState: 'visible',
  addEventListener(type, fn) { listeners[type] = fn; },
  getElementById() { return null; },
  createElement() { throw new Error('not expected during module load'); },
  body: { appendChild() {} }
};
const windowStub = {
  document: documentStub,
  location: { search: '', href: 'http://localhost:4173/' },
  setInterval,
  clearInterval,
  sessionStorage: null,
  crypto: { randomUUID: () => 'uuid-test' }
};
windowStub.window = windowStub;
const context = {
  window: windowStub,
  document: documentStub,
  URLSearchParams,
  URL,
  Uint8Array,
  Object,
  Array,
  String,
  Number,
  Boolean,
  Date,
  JSON,
  Math,
  Promise,
  console,
  setInterval,
  clearInterval
};
vm.createContext(context);
vm.runInContext(source, context, { filename: sourcePath });
const api = windowStub.CRIOS_RUNTIME_LIVE_ROOM_PLAYER;

check(Boolean(api), 'API exported');
eq(api.version, '1.8.0', 'version');
eq(api.heartbeatIntervalMs, 120000, 'heartbeat interval');
eq(api.contextKey, 'crios-live-room-player-context-v1', 'context key');
eq(api.expiredMessage, 'Esta sesión finalizó por inactividad.', 'expired message');
eq(api.realtimeSignalType, 'presence-change', 'realtime signal type');
eq(api.gameStateRealtimeSignalType, 'game-state-change', 'game-state realtime signal type');
check(typeof api.defaultRealtimeTransportFactory === 'function', 'defaultRealtimeTransportFactory exported');
check(typeof api.parseRoomLaunch === 'function', 'parseRoomLaunch exported');
check(typeof api.createPlayerController === 'function', 'createPlayerController exported');
check(typeof api.createStatusPanel === 'function', 'createStatusPanel exported');
check(typeof api.renderStatus === 'function', 'renderStatus exported');
check(typeof api.bootstrapUi === 'function', 'bootstrapUi exported');
check(typeof listeners.DOMContentLoaded === 'function', 'DOMContentLoaded bootstrap registered');

const published = Object.freeze({ blocked:false, sourceMode:'published', campaignId:'campaign-a', publicationId:'publication-a' });
let parsed = api.parseRoomLaunch('?source=published&campaignId=campaign-a&publicationId=publication-a', published);
eq(parsed.requested, false, 'no room not requested');
eq(parsed.valid, true, 'no room remains valid');
eq(parsed.roomId, null, 'no room id null');
check(Object.isFrozen(parsed), 'parse result frozen');

parsed = api.parseRoomLaunch('?source=published&campaignId=campaign-a&publicationId=publication-a&roomId=room-1', published);
eq(parsed.requested, true, 'room requested');
eq(parsed.valid, true, 'valid room link');
eq(parsed.roomId, 'room-1', 'room id parsed');
eq(parsed.campaignId, 'campaign-a', 'campaign from runtime launch');
eq(parsed.publicationId, 'publication-a', 'publication from runtime launch');
eq(parsed.error, null, 'valid link has no error');

let invalid = api.parseRoomLaunch('?roomId=a&roomId=b', published);
eq(invalid.requested, true, 'duplicate room requested');
eq(invalid.valid, false, 'duplicate room rejected');
eq(invalid.error.code, 'INVALID_ROOM_LINK', 'duplicate error code');
invalid = api.parseRoomLaunch('?roomId=room-1', {blocked:false,sourceMode:'legacy',campaignId:'campaign-a',publicationId:'publication-a'});
eq(invalid.valid, false, 'legacy room link rejected');
invalid = api.parseRoomLaunch('?roomId=room-1', {blocked:true,sourceMode:'published',campaignId:'campaign-a',publicationId:'publication-a'});
eq(invalid.valid, false, 'blocked runtime rejected');
invalid = api.parseRoomLaunch('?roomId=room-1', {blocked:false,sourceMode:'published',campaignId:'',publicationId:'publication-a'});
eq(invalid.valid, false, 'missing campaign rejected');
invalid = api.parseRoomLaunch('?roomId=' + 'x'.repeat(161), published);
eq(invalid.valid, false, 'oversized room rejected');

function makeStorage(initial) {
  let value = initial || null;
  let available = true;
  return {
    available: () => available,
    get: () => value,
    set(v) { value = JSON.parse(JSON.stringify(v)); return true; },
    clear() { value = null; return true; },
    inspect: () => value,
    setAvailable(v) { available = v; }
  };
}
function room(last='2026-08-13T23:00:00.000Z') {
  return {roomId:'room-1',campaignId:'campaign-a',publicationId:'publication-a',createdAt:'2026-08-13T22:00:00.000Z',lastActivityAt:last,expiresAt:'2026-08-13T23:10:00.000Z',status:'active'};
}
function presence(id, role='player') { return {roomId:'room-1',participantId:id,role,joinedAt:'2026-08-13T23:00:00.000Z',lastSeenAt:'2026-08-13T23:00:00.000Z'}; }
function successRoom(data) { return {success:true,data,error:null,requestId:'r'}; }
function failure(code, message=code) { return {success:false,data:null,error:{code,message,retryable:false},requestId:'r'}; }
function makeTimer() {
  let cb = null; let ms = null; let cleared = 0;
  return {
    set(fn, delay) { cb = fn; ms = delay; return 77; },
    clear(id) { if (id === 77) cleared += 1; cb = null; },
    fire() { if (cb) return cb(); },
    ms: () => ms,
    cleared: () => cleared,
    active: () => Boolean(cb)
  };
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

(async () => {
  const launch = api.parseRoomLaunch('?roomId=room-1', published);
  {
    const calls = [];
    const storage = makeStorage();
    const timer = makeTimer();
    let now = 1000;
    const client = {
      available: () => true,
      async getLiveRoom(id) { calls.push(['get', id]); return successRoom({room:room()}); },
      async joinLiveRoom(id, participantId) { calls.push(['join', id, participantId]); return successRoom({room:room(),presence:presence(participantId)}); },
      async heartbeatLiveRoom(id, participantId) { calls.push(['heartbeat', id, participantId]); return successRoom({room:room('2026-08-13T23:02:00.000Z'),presence:presence(participantId)}); },
      forgetCapability(id, participantId) { calls.push(['forget', id, participantId]); return true; }
    };
    const states = [];
    const realtimeSignals = [];
    let realtimeDestroyed = 0;
    const realtimeTransport = {
      publishSignal(roomId, signal) { realtimeSignals.push({roomId, signal:JSON.parse(JSON.stringify(signal))}); return true; },
      destroy() { realtimeDestroyed += 1; }
    };
    const controller = api.createPlayerController({client,storage,participantIdFactory:()=> 'player-abc',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,now:()=>now,onStateChange:s=>states.push(s),realtimeTransportFactory:()=>realtimeTransport,realtimeEventIdFactory:()=>`evt-${realtimeSignals.length+1}`});
    check(Object.isFrozen(controller), 'controller frozen');
    eq(controller.getState().status, 'IDLE', 'initial state idle');
    const active = await controller.start(launch);
    eq(active.status, 'ACTIVE', 'fresh join active');
    eq(active.participantId, 'player-abc', 'fresh participant id');
    eq(active.room.roomId, 'room-1', 'fresh room retained');
    eq(active.lastHeartbeatAt, 1000, 'fresh join heartbeat timestamp');
    check(Object.isFrozen(active), 'state snapshot frozen');
    eq(calls.length, 2, 'fresh start two remote calls');
    eq(calls[0][0], 'get', 'get before join');
    eq(calls[1][0], 'join', 'join after get');
    eq(calls[1][2], 'player-abc', 'join internal participant');
    const ctx = storage.inspect();
    eq(ctx.version, 1, 'context version');
    eq(ctx.roomId, 'room-1', 'context room');
    eq(ctx.campaignId, 'campaign-a', 'context campaign');
    eq(ctx.publicationId, 'publication-a', 'context publication');
    eq(ctx.participantId, 'player-abc', 'context participant');
    check(!Object.prototype.hasOwnProperty.call(ctx, 'capabilityToken'), 'context has no capabilityToken');
    check(!JSON.stringify(ctx).includes('secret'), 'context contains no secret literal');
    eq(timer.ms(), 120000, 'heartbeat timer interval');
    eq(timer.active(), true, 'heartbeat timer active');
    eq(realtimeSignals.length, 1, 'fresh join emits one realtime signal');
    eq(realtimeSignals[0].roomId, 'room-1', 'join signal uses room id as transport scope');
    eq(realtimeSignals[0].signal.type, 'presence-change', 'join signal type');
    eq(realtimeSignals[0].signal.eventId, 'evt-1', 'join signal event id');
    eq(realtimeSignals[0].signal.emittedAt, '1970-01-01T00:00:01.000Z', 'join signal timestamp');
    eq(Object.keys(realtimeSignals[0].signal).sort().join(','), 'emittedAt,eventId,type', 'join signal payload is minimal');
    check(!JSON.stringify(realtimeSignals[0]).includes('player-abc'), 'join realtime signal excludes participant id');
    check(!JSON.stringify(realtimeSignals[0]).includes('capability'), 'join realtime signal excludes capability');
    now = 2000;
    await controller.heartbeat();
    eq(controller.getState().lastHeartbeatAt, 2000, 'manual heartbeat updates timestamp');
    eq(calls[calls.length-1][0], 'heartbeat', 'manual heartbeat remote call');
    eq(realtimeSignals.length, 1, 'routine heartbeat does not emit a presence signal');
    now = 2000 + api.heartbeatPresenceSignalAfterMs;
    await controller.heartbeat();
    eq(realtimeSignals.length, 2, 'late heartbeat emits realtime signal');
    eq(realtimeSignals[1].signal.eventId, 'evt-2', 'heartbeat signal gets fresh event id');
    eq(realtimeSignals[1].signal.emittedAt, new Date(now).toISOString(), 'heartbeat signal timestamp follows successful heartbeat');
    controller.destroy();
    eq(realtimeDestroyed, 1, 'destroy tears down realtime transport');
    eq(timer.active(), false, 'destroy stops timer');
    check(timer.cleared() >= 1, 'destroy clears interval');
    check(states.some(s=>s.status==='CHECKING'), 'checking state emitted');
    check(states.some(s=>s.status==='JOINING'), 'joining state emitted');
    check(states.some(s=>s.status==='ACTIVE'), 'active state emitted');
  }

  {
    const calls = [];
    const storage = makeStorage({version:1,roomId:'room-1',campaignId:'campaign-a',publicationId:'publication-a',participantId:'player-old'});
    const timer = makeTimer();
    const client = {
      available:()=>true,
      async getLiveRoom(id){ calls.push(['get',id]); return successRoom({room:room()}); },
      async joinLiveRoom(id,p){ calls.push(['join',id,p]); return successRoom({room:room(),presence:presence(p)}); },
      async heartbeatLiveRoom(id,p){ calls.push(['heartbeat',id,p]); return successRoom({room:room(),presence:presence(p)}); },
      forgetCapability(){ calls.push(['forget']); return true; }
    };
    const restoredSignals = [];
    const controller = api.createPlayerController({client,storage,participantIdFactory:()=> 'player-new',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,now:()=>3000,realtimeTransportFactory:()=>({publishSignal(roomId, signal){restoredSignals.push({roomId,signal});return true;},destroy(){}}),realtimeEventIdFactory:()=> 'evt-restored'});
    const restored = await controller.start(launch);
    eq(restored.status, 'ACTIVE', 'restore active');
    eq(restored.participantId, 'player-old', 'restore same participant');
    eq(calls.length, 2, 'restore two remote calls');
    eq(calls[0][0], 'get', 'restore get first');
    eq(calls[1][0], 'heartbeat', 'restore heartbeat second');
    check(!calls.some(c=>c[0]==='join'), 'restore does not duplicate join');
    eq(storage.inspect().participantId, 'player-old', 'restore context unchanged');
    eq(timer.active(), true, 'restore starts timer');
    eq(restoredSignals.length, 1, 'successful restore heartbeat emits realtime signal');
    eq(restoredSignals[0].roomId, 'room-1', 'restore signal uses room id scope');
    eq(restoredSignals[0].signal.eventId, 'evt-restored', 'restore signal event id');
    controller.destroy();
  }

  {
    const calls=[];
    const storage=makeStorage();
    const client={available:()=>true,async getLiveRoom(){calls.push('get');return successRoom({room:{...room(),publicationId:'other'}})},async joinLiveRoom(){calls.push('join');return successRoom({})},async heartbeatLiveRoom(){calls.push('heartbeat');return successRoom({})}};
    const controller=api.createPlayerController({client,storage,participantIdFactory:()=> 'player-x',setIntervalImpl:()=>1,clearIntervalImpl:()=>{}});
    const result=await controller.start(launch);
    eq(result.status,'INVALID','room publication mismatch invalid');
    eq(result.lastError.code,'ROOM_PUBLICATION_MISMATCH','room mismatch code');
    eq(calls.join(','),'get','mismatch performs get only');
    eq(storage.inspect(),null,'mismatch does not store context');
  }

  {
    const storage=makeStorage();
    const client={available:()=>true,async getLiveRoom(){return failure('ROOM_EXPIRED','old')},async joinLiveRoom(){throw new Error('must not join')},async heartbeatLiveRoom(){throw new Error('must not heartbeat')}};
    const controller=api.createPlayerController({client,storage,setIntervalImpl:()=>1,clearIntervalImpl:()=>{}});
    const result=await controller.start(launch);
    eq(result.status,'EXPIRED','expired get state');
    eq(result.lastError.code,'ROOM_EXPIRED','expired code');
    eq(result.lastError.message,'Esta sesión finalizó por inactividad.','expired exact UX');
  }

  {
    const storage=makeStorage(); storage.setAvailable(false);
    let calls=0;
    const client={available:()=>true,async getLiveRoom(){calls++;return successRoom({room:room()})}};
    const controller=api.createPlayerController({client,storage});
    const result=await controller.start(launch);
    eq(result.status,'ERROR','storage unavailable blocks player');
    eq(result.lastError.code,'PLAYER_CONTEXT_STORAGE_UNAVAILABLE','storage error code');
    eq(calls,0,'storage unavailable performs zero remote calls');
  }

  {
    const storage=makeStorage();
    let calls=0;
    const client={available:()=>false};
    const controller=api.createPlayerController({client,storage});
    eq(controller.getState().status,'UNAVAILABLE','unavailable client initial state');
    const result=await controller.start(launch);
    eq(result.status,'UNAVAILABLE','unavailable client start');
    eq(calls,0,'unavailable client no calls');
  }

  {
    const storage=makeStorage({version:1,roomId:'old-room',campaignId:'old-c',publicationId:'old-p',participantId:'old-player'});
    const calls=[];
    const client={available:()=>true,async getLiveRoom(){calls.push('get');return successRoom({room:room()})},async joinLiveRoom(id,p){calls.push('join');return successRoom({room:room(),presence:presence(p)})},async heartbeatLiveRoom(){calls.push('heartbeat');return successRoom({})},forgetCapability(id,p){calls.push(`forget:${id}:${p}`);return true}};
    const controller=api.createPlayerController({client,storage,participantIdFactory:()=> 'player-new',setIntervalImpl:()=>1,clearIntervalImpl:()=>{}});
    const result=await controller.start(launch);
    eq(result.status,'ACTIVE','mismatched old context replaced');
    check(calls.includes('forget:old-room:old-player'),'old capability forgotten');
    check(calls.includes('join'),'new context joins');
    eq(storage.inspect().participantId,'player-new','new context stored');
  }

  {
    const storage=makeStorage();
    let heartbeatMode='ok';
    const timer=makeTimer();
    const client={available:()=>true,async getLiveRoom(){return successRoom({room:room()})},async joinLiveRoom(id,p){return successRoom({room:room(),presence:presence(p)})},async heartbeatLiveRoom(){if(heartbeatMode==='transient')return failure('LIVE_ROOM_TRANSPORT_FAILED','network');if(heartbeatMode==='expired')return failure('ROOM_EXPIRED','expired');return successRoom({room:room()})},forgetCapability(){return true}};
    const controller=api.createPlayerController({client,storage,participantIdFactory:()=> 'player-z',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,now:()=>5000});
    await controller.start(launch);
    heartbeatMode='transient';
    let state=await controller.heartbeat();
    eq(state.status,'ACTIVE','transient heartbeat keeps active');
    eq(state.lastError.code,'LIVE_ROOM_TRANSPORT_FAILED','transient error exposed');
    eq(timer.active(),true,'transient keeps timer');
    heartbeatMode='ok';
    state=await controller.heartbeat();
    eq(state.status,'ACTIVE','heartbeat recovers active');
    eq(state.lastError,null,'successful heartbeat clears transient error');
    heartbeatMode='expired';
    state=await controller.heartbeat();
    eq(state.status,'EXPIRED','heartbeat expiry terminal');
    eq(state.lastError.message,'Esta sesión finalizó por inactividad.','heartbeat expiry exact message');
    eq(timer.active(),false,'expiry stops timer');
    eq(storage.inspect(),null,'expiry clears context');
  }

  {
    const storage=makeStorage();
    let heartbeatCalls=0;
    let resolveHeartbeat;
    const heartbeatGate=new Promise(resolve=>{resolveHeartbeat=resolve;});
    const client={
      available:()=>true,
      async getLiveRoom(){return successRoom({room:room()});},
      async joinLiveRoom(id,p){return successRoom({room:room(),presence:presence(p)});},
      async heartbeatLiveRoom(){heartbeatCalls+=1;return heartbeatGate;}
    };
    const controller=api.createPlayerController({client,storage,participantIdFactory:()=> 'player-single-flight',setIntervalImpl:()=>1,clearIntervalImpl:()=>{}});
    await controller.start(launch);
    const first=controller.heartbeat();
    const second=controller.heartbeat();
    check(first===second,'concurrent heartbeats share one promise');
    eq(heartbeatCalls,1,'concurrent heartbeats make one request');
    resolveHeartbeat(successRoom({room:room()}));
    await Promise.all([first,second]);
    const third=controller.heartbeat();
    eq(heartbeatCalls,2,'heartbeat single-flight releases after completion');
    eq((await third).status,'ACTIVE','heartbeat after release remains active');
    let rejectHeartbeat;
    const rejectedHeartbeatGate=new Promise((resolve,reject)=>{rejectHeartbeat=reject;});
    client.heartbeatLiveRoom=async function(){heartbeatCalls+=1;return rejectedHeartbeatGate;};
    const failedFirst=controller.heartbeat();
    const failedSecond=controller.heartbeat();
    check(failedFirst===failedSecond,'rejected concurrent heartbeats share one promise');
    eq(heartbeatCalls,3,'rejected concurrent heartbeats make one request');
    rejectHeartbeat(new Error('heartbeat rejected'));
    const failedOutcomes=await Promise.allSettled([failedFirst,failedSecond]);
    check(failedOutcomes.every(outcome=>outcome.status==='rejected'),'shared heartbeat rejection reaches all callers');
    client.heartbeatLiveRoom=async function(){heartbeatCalls+=1;return successRoom({room:room()});};
    await controller.heartbeat();
    eq(heartbeatCalls,4,'heartbeat single-flight releases after rejection');
  }

  {
    const storage=makeStorage();
    let nowValue=1000;
    const states=[];
    const delayedHeartbeat=createDeferred();
    const client={
      available:()=>true,
      async getLiveRoom(){return successRoom({room:room()});},
      async joinLiveRoom(id,p){return successRoom({room:room(),presence:presence(p)});},
      async heartbeatLiveRoom(){return delayedHeartbeat.promise;}
    };
    const controller=api.createPlayerController({client,storage,participantIdFactory:()=> 'player-destroy-race',setIntervalImpl:()=>1,clearIntervalImpl:()=>{},now:()=>nowValue,onStateChange:function(state){states.push(state);}});
    await controller.start(launch);
    const beforeDestroyHeartbeatAt=controller.getState().lastHeartbeatAt;
    const beforeDestroyStates=states.length;
    nowValue=9000;
    const pending=controller.heartbeat();
    controller.destroy();
    delayedHeartbeat.resolve(successRoom({room:room()}));
    await pending;
    eq(controller.getState().lastHeartbeatAt,beforeDestroyHeartbeatAt,'late heartbeat after destroy does not update timestamp');
    eq(states.length,beforeDestroyStates,'late heartbeat after destroy emits no new state');
  }

  {
    const storage=makeStorage();
    const client={available:()=>true,async getLiveRoom(){return successRoom({room:room()})},async joinLiveRoom(id,p){return successRoom({room:room(),presence:presence(p,'host')})},forgetCapability(){return true}};
    const controller=api.createPlayerController({client,storage,participantIdFactory:()=> 'player-bad',setIntervalImpl:()=>1,clearIntervalImpl:()=>{}});
    const result=await controller.start(launch);
    eq(result.status,'ERROR','wrong join role rejected');
    eq(result.lastError.code,'PLAYER_JOIN_RESPONSE_INVALID','wrong join role code');
    eq(storage.inspect(),null,'wrong join role not stored');
  }

  {
    const storage=makeStorage();
    const timer=makeTimer();
    const client={available:()=>true,async getLiveRoom(){return successRoom({room:room()})},async joinLiveRoom(id,p){return successRoom({room:room(),presence:presence(p)})},async heartbeatLiveRoom(){return successRoom({room:room()})}};
    const controller=api.createPlayerController({client,storage,participantIdFactory:()=> 'player-realtime-fail',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,now:()=>7000,realtimeTransportFactory:()=>({publishSignal(){throw new Error('realtime down');},destroy(){throw new Error('destroy down');}}),realtimeEventIdFactory:()=> 'evt-fail'});
    let state=await controller.start(launch);
    eq(state.status,'ACTIVE','realtime publish failure does not break join');
    state=await controller.heartbeat();
    eq(state.status,'ACTIVE','realtime publish failure does not break heartbeat');
    eq(state.lastError,null,'realtime failure remains outside authoritative player state');
    controller.destroy();
  }

  {
    const timer=makeTimer();
    const timeouts=[];
    let failHeartbeat=true; let heartbeats=0;
    const client={available:()=>true,async getLiveRoom(){return successRoom({room:room()})},async joinLiveRoom(id,p){return successRoom({room:room(),presence:presence(p)})},async heartbeatLiveRoom(){heartbeats+=1;return failHeartbeat?{success:false,data:null,error:{code:'LIVE_ROOM_TRANSPORT_FAILED',message:'timeout',retryable:true},requestId:'r'}:successRoom({room:room()});}};
    const controller=api.createPlayerController({client,storage:makeStorage(),participantIdFactory:()=> 'player-hb-retry',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,setTimeoutImpl:(fn,ms)=>{timeouts.push({fn,ms,cleared:false});return timeouts.length;},clearTimeoutImpl:(id)=>{if(timeouts[id-1])timeouts[id-1].cleared=true;},now:()=>8000,realtimeTransportFactory:()=>({publishSignal(){return true;},destroy(){}}),realtimeEventIdFactory:()=> 'evt-hb'});
    await controller.start(launch);
    let state=await controller.heartbeat();
    eq(state.status,'ACTIVE','failed heartbeat keeps player active');
    const retries=timeouts.filter(t=>t.ms===api.heartbeatRetryDelayMs);
    eq(retries.length,1,'failed heartbeat schedules one quick retry');
    eq(api.heartbeatRetryDelayMs,20000,'quick heartbeat retry after 20 s');
    await controller.heartbeat();
    eq(timeouts.filter(t=>t.ms===api.heartbeatRetryDelayMs).length,1,'pending quick retry is not duplicated');
    failHeartbeat=false;
    const before=heartbeats;
    await retries[0].fn();
    eq(heartbeats,before+1,'quick retry sends a heartbeat');
    eq(controller.getState().lastError,null,'quick retry success clears the error');
    controller.destroy();
  }

  {
    const panel={textContent:'',dataset:{}};
    api.renderStatus(panel,{status:'CHECKING'}); eq(panel.textContent,'Partida en vivo · conectando…','checking visible text'); eq(panel.dataset.status,'CHECKING','checking dataset');
    api.renderStatus(panel,{status:'ACTIVE',room:{roomId:'room-1'},lastError:null}); eq(panel.textContent,'Partida en vivo · conectado','active visible text'); eq(panel.dataset.status,'ACTIVE','active dataset'); eq(panel.dataset.roomId,'room-1','active room dataset');
    api.renderStatus(panel,{status:'ACTIVE',room:{roomId:'room-1'},lastError:{code:'x'}}); eq(panel.textContent,'Partida en vivo · conexión inestable','unstable visible text');
    api.renderStatus(panel,{status:'EXPIRED',lastError:{}}); eq(panel.textContent,'Esta sesión finalizó por inactividad.','expired visible text'); eq(panel.dataset.status,'EXPIRED','expired dataset'); check(!('roomId' in panel.dataset),'expired clears room dataset');
    api.renderStatus(panel,{status:'INVALID',lastError:{message:'mismatch'}}); eq(panel.textContent,'mismatch','invalid message visible');
    api.renderStatus(panel,{status:'UNAVAILABLE'}); eq(panel.textContent,'El servicio de partidas en vivo no está disponible.','unavailable text');
  }

  {
    const controller=api.createPlayerController({client:{available:()=>true},storage:makeStorage()});
    const state=await controller.start({requested:false,valid:true});
    eq(state.status,'IDLE','not requested stays idle');
    eq(state.launch,null,'not requested stores no launch');
  }

  const index = require(path.resolve(root,'tools','build-runtime-bundles.js')).readEffectiveRuntimeHtml(path.resolve(root));
  const realtimeBoundaryScript = '<script src="js/live-room/realtime/live-room-realtime-transport.js"></script>';
  const firebaseProviderScript = '<script src="js/live-room/realtime/firebase-live-room-realtime-provider.js"></script>';
  const playerScript = '<script src="js/runtime/live-room/runtime-live-room-player.js"></script>';
  check(index.includes(realtimeBoundaryScript),'runtime index loads realtime boundary');
  check(index.includes(firebaseProviderScript),'runtime index loads Firebase provider adapter');
  check(index.includes(playerScript),'runtime index loads player module');
  check(index.indexOf(realtimeBoundaryScript) < index.indexOf(playerScript),'realtime boundary loads before player module');
  check(index.indexOf(firebaseProviderScript) < index.indexOf(playerScript),'Firebase adapter loads before player module');
  check(index.indexOf(playerScript) > index.indexOf('<script src="js/crios.js"></script>'),'player module loads after CRIOS');
  eq((index.match(/live-room-realtime-transport\.js/g)||[]).length,1,'runtime realtime boundary loaded once');
  eq((index.match(/firebase-live-room-realtime-provider\.js/g)||[]).length,1,'runtime Firebase adapter loaded once');
  eq((index.match(/runtime-live-room-player\.js/g)||[]).length,1,'player module loaded once');
  check(source.includes("client.getLiveRoom(launch.roomId,"),'source preflights room with GET');
  check(source.indexOf('client.getLiveRoom(launch.roomId,') < source.indexOf('client.joinLiveRoom(launch.roomId, participantId,'),'GET occurs before join in source');
  check(source.includes("parseRoomLaunch(window.location && window.location.search || '', crios && crios.runtimeLaunch)"),'bootstrap uses canonical CRIOS runtime launch object');
  check(!source.includes('StudentSession'),'does not reference StudentSession');
  check(!source.includes('sessionData'),'does not reference legacy sessionData');
  check(!source.includes('idSesion'),'does not reference result idSesion');
  check(!source.includes('deleteLiveRoom'),'no delete operation');
  check(!source.includes('activateLiveRoom'),'no room reactivation');
  check(source.includes('HEARTBEAT_INTERVAL_MS = 2 * 60 * 1000'),'2 minute heartbeat constant');
  check(source.includes("REALTIME_SIGNAL_TYPE = 'presence-change'"),'runtime signal type is fixed');
  check(source.includes('publishRealtimePresence(launch.roomId);'),'successful player lifecycle publishes realtime invalidation signal');
  check(!source.includes('capabilityToken'),'runtime realtime producer never handles capability token');
  check(source.includes("if (!launch.requested) return false"),'no roomId bootstrap exits before UI/client actions');

  // Start retry: the player delegates getLiveRoom/join retries to the client, which resends
  // the identical request (same requestId) with 1/2/4/8 s backoff. The retry loop itself is
  // covered in live-room-remote-client-node.test.js; here the fake client emulates it.
  async function emulateClientRetry(options, attempt) {
    let response = await attempt();
    for (let i = 0; i < options.retryDelaysMs.length && response && response.success !== true && response.error && response.error.retryable === true; i += 1) {
      if (options.isCancelled()) return response;
      await options.sleepImpl(options.retryDelaysMs[i]);
      if (options.isCancelled()) return response;
      response = await attempt();
    }
    return response;
  }
  function retryable(code='SERVER_ERROR') { return {success:false,data:null,error:{code,message:code,retryable:true},requestId:'r'}; }
  {
    const sleeps = [];
    const calls = [];
    const getOptions = [];
    const joinOptions = [];
    let getFailures = 2;
    let joinFailures = 1;
    let ids = 0;
    const client = {
      available: () => true,
      async getLiveRoom(id, options) { getOptions.push(options); return emulateClientRetry(options, async () => { calls.push(['get', id]); if (getFailures > 0) { getFailures -= 1; return retryable('TRANSPORT_FAILED'); } return successRoom({room:room()}); }); },
      async joinLiveRoom(id, participantId, options) { joinOptions.push(options); return emulateClientRetry(options, async () => { calls.push(['join', id, participantId]); if (joinFailures > 0) { joinFailures -= 1; return retryable(); } return successRoom({room:room(),presence:presence(participantId)}); }); },
      async heartbeatLiveRoom(id, participantId) { return successRoom({room:room(),presence:presence(participantId)}); },
      forgetCapability() { return true; }
    };
    const timer = makeTimer();
    const controller = api.createPlayerController({client,storage:makeStorage(),participantIdFactory:()=> `player-retry-${++ids}`,setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,now:()=>5000,realtimeTransportFactory:()=>({publishSignal(){return true;},destroy(){}}),realtimeEventIdFactory:()=> 'evt-retry',randomImpl:()=>0,sleepImpl:ms=>{ sleeps.push(ms); return Promise.resolve(); }});
    const result = await controller.start(launch);
    eq(result.status, 'ACTIVE', 'retryable get/join failures recover to ACTIVE');
    eq(JSON.stringify(calls.map(c => c[0])), JSON.stringify(['get','get','get','join','join']), 'get retried twice, join retried once');
    eq(JSON.stringify(sleeps), JSON.stringify([1000,2000,1000]), 'progressive backoff per step');
    eq(getOptions.length, 1, 'player issues one logical getLiveRoom');
    eq(joinOptions.length, 1, 'player issues one logical joinLiveRoom');
    eq(JSON.stringify(getOptions[0].retryDelaysMs), JSON.stringify([1000,2000,4000,8000]), 'getLiveRoom asks the client for retries');
    eq(JSON.stringify(joinOptions[0].retryDelaysMs), JSON.stringify([1000,2000,4000,8000,12000,16000]), 'joinLiveRoom asks the client for longer retries');
    eq(calls[3][2], calls[4][2], 'join retry keeps the same participant');
    eq(ids, 1, 'a single participant identity is generated');
    eq(result.participantId, 'player-retry-1', 'active participant keeps its identity across retries');
    eq(getOptions[0].isCancelled(), false, 'retry active while starting');
    controller.destroy();
    eq(getOptions[0].isCancelled(), true, 'destroy cancels pending start retries');
  }
  {
    const sleeps = [];
    let gets = 0;
    const client = {
      available: () => true,
      async getLiveRoom(_id, options) { return emulateClientRetry(options, async () => { gets += 1; return retryable('TRANSPORT_FAILED'); }); },
      async joinLiveRoom() { throw new Error('join must not run'); },
      async heartbeatLiveRoom() { throw new Error('heartbeat must not run'); },
      forgetCapability() { return true; }
    };
    const timer = makeTimer();
    const controller = api.createPlayerController({client,storage:makeStorage(),participantIdFactory:()=> 'player-x',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,sleepImpl:ms=>{ sleeps.push(ms); return Promise.resolve(); }});
    const result = await controller.start(launch);
    eq(result.status, 'ERROR', 'persistent retryable failure ends in ERROR after the retry budget');
    eq(gets, 5, 'one attempt plus four retries');
    eq(JSON.stringify(sleeps), JSON.stringify([1000,2000,4000,8000]), 'default backoff 1s/2s/4s/8s');
    eq(result.lastError.code, 'TRANSPORT_FAILED', 'last retryable error surfaced');
    controller.destroy();
  }
  {
    let gets = 0;
    const sleeps = [];
    const client = {
      available: () => true,
      async getLiveRoom(_id, options) { return emulateClientRetry(options, async () => { gets += 1; return failure('ROOM_EXPIRED'); }); },
      async joinLiveRoom() { throw new Error('join must not run'); },
      async heartbeatLiveRoom() { throw new Error('heartbeat must not run'); },
      forgetCapability() { return true; }
    };
    const timer = makeTimer();
    const controller = api.createPlayerController({client,storage:makeStorage(),participantIdFactory:()=> 'player-y',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,sleepImpl:ms=>{ sleeps.push(ms); return Promise.resolve(); }});
    const result = await controller.start(launch);
    eq(result.status, 'EXPIRED', 'non-retryable failure is not retried');
    eq(gets, 1, 'non-retryable get called once');
    eq(sleeps.length, 0, 'no backoff for non-retryable failure');
    controller.destroy();
  }

  // Sala de espera: el alumno no entra al mapa hasta que el docente inicia.
  {
    const flush = () => new Promise(resolve => setImmediate(resolve));
    let started = false; let startReads = 0; let startCode = null;
    let signalHandler = null;
    const client = {
      available: () => true,
      async getLiveRoom() { return successRoom({room:room()}); },
      async joinLiveRoom(id, participantId) { return successRoom({room:room(),presence:presence(participantId)}); },
      async heartbeatLiveRoom(id, participantId) { return successRoom({room:room(),presence:presence(participantId)}); },
      async getLiveRoomStart(id) {
        startReads += 1;
        if (startCode) return {success:false,data:null,error:{code:startCode,message:startCode}};
        return {success:true,data:{start:{roomId:id,started,startedAt:started?'2026-08-13T23:05:00.000Z':null}},error:null};
      },
      forgetCapability() { return true; }
    };
    const timeouts = [];
    const setTimeoutImpl = (fn, ms) => { const t = {ms, live:true}; t.fn = () => { t.live = false; return fn(); }; timeouts.push(t); return timeouts.length; };
    const clearTimeoutImpl = id => { if (timeouts[id-1]) timeouts[id-1].live = false; };
    const liveTimeouts = () => timeouts.filter(t => t.live);
    const waitingChanges = [];
    const timer = makeTimer();
    const controller = api.createPlayerController({client,storage:makeStorage(),participantIdFactory:()=> 'player-wait',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,now:()=>9000,
      setTimeoutImpl,clearTimeoutImpl,random:()=>0.5,onWaitingChange:w=>waitingChanges.push(w),
      realtimeTransportFactory:()=>({subscribeRoom(roomId, handler){ signalHandler = handler; return true; },publishSignal(){return true;},destroy(){}}),realtimeEventIdFactory:()=> 'evt-wait'});

    const pending = controller.start(launch);
    let entered = 0;
    eq(controller.requestEntry(()=>{ entered += 1; }), false, 'entry held while still connecting');
    eq(controller.isWaitingForStart(), true, 'waiting while connecting');
    await pending; await flush();
    eq(startReads, 1, 'start checked once the player is in the room');
    eq(entered, 0, 'player stays out while the game has not started');
    eq(liveTimeouts().length, 1, 'next start check scheduled');
    eq(liveTimeouts()[0].ms, api.startPollIntervalMs + 7500, 'start poll every 60-75 s with jitter');

    liveTimeouts()[0].fn(); await flush();
    eq(startReads, 2, 'poll checks again');
    eq(entered, 0, 'still waiting');

    started = true;
    signalHandler({type:'presence-change'});
    eq(liveTimeouts()[0].ms, api.startPollIntervalMs + 7500, 'presence signal does not trigger a start check');
    signalHandler({type:'game-state-change'});
    const signalTimer = liveTimeouts();
    eq(signalTimer.length, 1, 'one pending check after the signal');
    eq(signalTimer[0].ms, 1500, 'start signal checks within a few seconds');
    signalTimer[0].fn(); await flush();
    eq(entered, 1, 'player enters once the teacher starts');
    eq(controller.isWaitingForStart(), false, 'waiting cleared');
    eq(JSON.stringify(waitingChanges), JSON.stringify([true,false]), 'overlay shown then hidden');
    eq(liveTimeouts().length, 0, 'no checks left after start');

    const readsBefore = startReads;
    eq(controller.requestEntry(()=>{ entered += 1; }), true, 'later entries pass straight through');
    eq(entered, 2, 'later entry runs immediately');
    eq(startReads, readsBefore, 'known start needs no request');
    controller.destroy();
  }

  for (const [code, label] of [['UNSUPPORTED_OPERATION','server without waiting room'],['ROOM_EXPIRED','expired room']]) {
    const flush = () => new Promise(resolve => setImmediate(resolve));
    const client = {
      available: () => true,
      async getLiveRoom() { return successRoom({room:room()}); },
      async joinLiveRoom(id, participantId) { return successRoom({room:room(),presence:presence(participantId)}); },
      async heartbeatLiveRoom(id, participantId) { return successRoom({room:room(),presence:presence(participantId)}); },
      async getLiveRoomStart() { return {success:false,data:null,error:{code,message:code}}; },
      forgetCapability() { return true; }
    };
    const timer = makeTimer();
    const controller = api.createPlayerController({client,storage:makeStorage(),participantIdFactory:()=> 'player-open',setIntervalImpl:timer.set,clearIntervalImpl:timer.clear,now:()=>9000,
      setTimeoutImpl:()=>1,clearTimeoutImpl:()=>{},realtimeTransportFactory:()=>({publishSignal(){return true;},destroy(){}}),realtimeEventIdFactory:()=> 'evt-open'});
    await controller.start(launch);
    let entered = 0;
    controller.requestEntry(()=>{ entered += 1; });
    await flush();
    eq(entered, 1, label + ' lets the player in');
    eq(controller.isWaitingForStart(), false, label + ' clears waiting');
    controller.destroy();
  }

  {
    let entered = 0;
    const idle = api.createPlayerController({client:{available:()=>true,getLiveRoomStart(){ throw new Error('must not run'); }},storage:makeStorage(),setIntervalImpl:()=>1,clearIntervalImpl:()=>{},setTimeoutImpl:()=>1,clearTimeoutImpl:()=>{}});
    eq(idle.requestEntry(()=>{ entered += 1; }), true, 'no live room: entry passes through');
    eq(entered, 1, 'no live room: player enters immediately');
    const old = api.createPlayerController({client:{available:()=>true},storage:makeStorage(),setIntervalImpl:()=>1,clearIntervalImpl:()=>{}});
    eq(old.requestEntry(()=>{ entered += 1; }), true, 'client without waiting room: entry passes through');
    eq(entered, 2, 'client without waiting room: player enters');
  }

  {
    // Si la conexión falla mientras espera, el alumno entra igual (como antes de la sala de espera).
    const flush = () => new Promise(resolve => setImmediate(resolve));
    const client = {
      available: () => true,
      async getLiveRoom() { return {success:false,data:null,error:{code:'ROOM_EXPIRED',message:'x'}}; },
      async getLiveRoomStart() { throw new Error('must not run'); },
      forgetCapability() { return true; }
    };
    const controller = api.createPlayerController({client,storage:makeStorage(),setIntervalImpl:()=>1,clearIntervalImpl:()=>{},setTimeoutImpl:()=>1,clearTimeoutImpl:()=>{},realtimeTransportFactory:()=>({publishSignal(){return true;},destroy(){}})});
    const pending = controller.start(launch);
    let entered = 0;
    controller.requestEntry(()=>{ entered += 1; });
    eq(entered, 0, 'held while checking');
    await pending; await flush();
    eq(entered, 1, 'terminal error releases the waiting player');
    controller.destroy();
  }

  const doc = fs.readFileSync(path.join(root,'docs','architecture','A4_RUNTIME_LIVE_ROOM_PLAYER_FLOW.md'),'utf8');
  check(doc.includes('StudentSession'),'architecture documents StudentSession separation');
  check(doc.includes('getLiveRoom'),'architecture documents GET preflight');
  check(doc.includes('120 segundos'),'architecture documents heartbeat cadence');
  check(doc.includes('Esta sesión finalizó por inactividad.'),'architecture documents exact expired UX');
  check(doc.includes('Fuera de alcance'),'architecture defines scope boundary');

  console.log(`RUNTIME_LIVE_ROOM_PLAYER_TEST_STATUS=${failed===0?'PASS':'FAIL'}`);
  console.log(`RUNTIME_LIVE_ROOM_PLAYER_TEST_TOTAL=${total}`);
  console.log(`RUNTIME_LIVE_ROOM_PLAYER_TEST_FAILED=${failed}`);
  process.exitCode = failed === 0 ? 0 : 1;
})().catch(error => {
  console.error(error && error.stack || error);
  console.log('RUNTIME_LIVE_ROOM_PLAYER_TEST_STATUS=FAIL');
  console.log(`RUNTIME_LIVE_ROOM_PLAYER_TEST_TOTAL=${total}`);
  console.log(`RUNTIME_LIVE_ROOM_PLAYER_TEST_FAILED=${failed + 1}`);
  process.exitCode = 1;
});
