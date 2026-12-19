/* CRIOS Runtime LiveRoom Game State — post-commit outbox coordinator */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var CONTEXT_KEYS = Object.freeze(['roomId', 'campaignId', 'publicationId', 'participantId', 'missionOrder']);
  var TERMINAL_CODES = Object.freeze([
    'ROOM_EXPIRED',
    'ROOM_UNAVAILABLE',
    'PARTICIPANT_UNAVAILABLE',
    'CAPABILITY_INVALID',
    'PLAYER_REQUIRED',
    'MISSION_UNAVAILABLE',
    'LIVE_ROOM_GAME_STATE_CONTEXT_MISMATCH',
    'LIVE_ROOM_GAME_STATE_SEMANTIC_INVALID'
  ]);
  var RECONCILIATION_CODE = 'LIVE_ROOM_GAME_STATE_RECONCILIATION_REQUIRED';
  var ERROR_CODES = Object.freeze({
    UNAVAILABLE: 'LIVE_ROOM_GAME_STATE_COORDINATOR_UNAVAILABLE',
    CONTEXT_INVALID: 'LIVE_ROOM_GAME_STATE_COORDINATOR_CONTEXT_INVALID',
    MISSION_INVALID: 'LIVE_ROOM_GAME_STATE_COORDINATOR_MISSION_INVALID',
    REQUEST_ID_UNAVAILABLE: 'LIVE_ROOM_GAME_STATE_COORDINATOR_REQUEST_ID_UNAVAILABLE',
    OUTBOX_FAILED: 'LIVE_ROOM_GAME_STATE_COORDINATOR_OUTBOX_FAILED',
    REMOTE_FAILED: 'LIVE_ROOM_GAME_STATE_COORDINATOR_REMOTE_FAILED'
  });

  function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
      Object.prototype.toString.call(value) === '[object Object]');
  }

  function exactKeys(value, expected) {
    if (!isPlainObject(value)) return false;
    var actual = Object.keys(value).sort();
    var wanted = expected.slice().sort();
    return actual.length === wanted.length && actual.every(function(key, index){ return key === wanted[index]; });
  }

  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(clone);
    var copy = {};
    Object.keys(value).forEach(function(key){ copy[key] = clone(value[key]); });
    return copy;
  }

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  function frozenCopy(value) { return freeze(clone(value)); }
  function text(value) { return typeof value === 'string' ? value.trim() : ''; }

  function errorValue(code, message, retryable) {
    return frozenCopy({
      code: String(code || ERROR_CODES.REMOTE_FAILED),
      message: String(message || code || 'LiveRoom game-state synchronization failed.'),
      retryable: Boolean(retryable)
    });
  }

  function recordResult(accepted, queued, requestId, error) {
    return frozenCopy({
      accepted: Boolean(accepted),
      queued: Boolean(queued),
      requestId: String(requestId || ''),
      error: accepted ? null : error
    });
  }

  function normalizedId(value, maxLength) {
    return typeof value === 'string' && value && value.trim() === value &&
      value.length <= maxLength && !/[\u0000-\u001F\u007F]/.test(value);
  }

  function validateContext(source) {
    if (!exactKeys(source, CONTEXT_KEYS)) throw new Error('LiveRoom game-state coordinator context shape is invalid.');
    if (!normalizedId(source.roomId, 160) || !normalizedId(source.campaignId, 160) ||
        !normalizedId(source.publicationId, 200) || !normalizedId(source.participantId, 160) ||
        !Array.isArray(source.missionOrder)) {
      throw new Error('LiveRoom game-state coordinator context is invalid.');
    }
    var seen = Object.create(null);
    source.missionOrder.forEach(function(missionId){
      if (!normalizedId(missionId, 160) || seen[missionId]) throw new Error('LiveRoom game-state coordinator missionOrder is invalid.');
      seen[missionId] = true;
    });
    return frozenCopy(source);
  }

  function defaultRequestIdFactory() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return 'crios-live-room-game-state-complete-' + window.crypto.randomUUID();
      }
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return 'crios-live-room-game-state-complete-' + Array.prototype.map.call(bytes, function(byte){
          return byte.toString(16).padStart(2, '0');
        }).join('');
      }
    } catch (ignore) {}
    return '';
  }

  function defaultSchedule(callback) {
    Promise.resolve().then(callback).catch(function(){});
  }

  function createCoordinator(options) {
    var opts = isPlainObject(options) ? options : {};
    var context = null;
    var contextError = null;
    var missionSet = Object.create(null);
    try {
      context = validateContext(opts.context);
      context.missionOrder.forEach(function(missionId){ missionSet[missionId] = true; });
    } catch (errorContext) {
      contextError = errorValue(ERROR_CODES.CONTEXT_INVALID, String(errorContext && errorContext.message || errorContext), false);
    }

    var client = opts.client || null;
    var outboxApi = opts.outboxApi || window.CRIOS_LIVE_ROOM_GAME_STATE_OUTBOX || null;
    var outbox = opts.outbox || null;
    if (!outbox && context && outboxApi && typeof outboxApi.createOutbox === 'function') {
      try { outbox = outboxApi.createOutbox({context: context, storage: opts.storage}); }
      catch (ignoreOutboxCreate) { outbox = null; }
    }
    var now = typeof opts.now === 'function' ? opts.now : function(){ return Date.now(); };
    var requestIdFactory = typeof opts.requestIdFactory === 'function' ? opts.requestIdFactory : defaultRequestIdFactory;
    var schedule = typeof opts.schedule === 'function' ? opts.schedule : defaultSchedule;
    var onGameStateChange = typeof opts.onGameStateChange === 'function' ? opts.onGameStateChange : function(){};
    var onAuthoritativeStateChange = typeof opts.onAuthoritativeStateChange === 'function' ? opts.onAuthoritativeStateChange : function(){};
    var onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function(){};
    var destroyed = false;
    var terminal = false;
    var started = false;
    var operationTail = Promise.resolve();
    var state = {
      status: contextError ? 'UNAVAILABLE' : 'IDLE',
      pendingCount: 0,
      lastError: contextError,
      lastGameState: null,
      lastFlushAt: null
    };

    function emit(next) {
      state = Object.assign({}, state, next || {});
      var snapshot = frozenCopy(state);
      try { onStateChange(snapshot); } catch (ignoreStateCallback) {}
      return snapshot;
    }

    function available() {
      return Boolean(!contextError && context && !destroyed && !terminal && client &&
        typeof client.available === 'function' && client.available() === true &&
        typeof client.getLiveRoomGameState === 'function' &&
        typeof client.completeLiveRoomMission === 'function' && outbox &&
        typeof outbox.available === 'function' && outbox.available() === true &&
        typeof outbox.list === 'function' && typeof outbox.enqueue === 'function' &&
        typeof outbox.markAttempt === 'function' && typeof outbox.acknowledge === 'function' &&
        typeof outbox.clear === 'function');
    }

    function timestamp() {
      try { return new Date(now()).toISOString(); } catch (ignoreDate) { return ''; }
    }

    function attemptTimestamp(item) {
      var candidate = timestamp();
      if (!candidate) return '';
      var floor = item && item.lastAttemptAt || item && item.createdAt || candidate;
      return Date.parse(candidate) < Date.parse(floor) ? floor : candidate;
    }

    function requestId() {
      try { return text(requestIdFactory()); } catch (ignoreRequestId) { return ''; }
    }

    function pendingCount() {
      if (!outbox || typeof outbox.list !== 'function') return 0;
      var listed = outbox.list();
      return listed && listed.success && listed.data ? listed.data.pendingCount : 0;
    }

    function publishGameState(gameState) {
      if (!gameState || typeof gameState !== 'object') return false;
      var snapshot = frozenCopy(gameState);
      emit({lastGameState: snapshot, lastError: null});
      try { onGameStateChange(snapshot); } catch (ignoreGameStateCallback) {}
      return true;
    }

    function clearGameState() {
      emit({lastGameState: null});
      try { onGameStateChange(null); } catch (ignoreGameStateCallback) {}
    }

    function clientError(response, fallbackCode, fallbackMessage) {
      var remote = response && response.error ? response.error : null;
      return errorValue(
        remote && remote.code || fallbackCode,
        remote && remote.message || fallbackMessage,
        remote && remote.retryable
      );
    }

    function isTerminal(error) {
      return Boolean(error && TERMINAL_CODES.indexOf(error.code) >= 0);
    }

    function outboxFailure(result, fallbackMessage) {
      var source = result && result.error ? result.error : null;
      return errorValue(source && source.code || ERROR_CODES.OUTBOX_FAILED,
        source && source.message || fallbackMessage || 'LiveRoom game-state outbox failed.', false);
    }

    function discardTerminal(error) {
      terminal = true;
      var cleared = outbox && typeof outbox.clear === 'function' ? outbox.clear() : null;
      var finalError = cleared && cleared.success === false ? outboxFailure(cleared) : error;
      clearGameState();
      return emit({status: 'TERMINAL', pendingCount: pendingCount(), lastError: finalError, lastFlushAt: timestamp() || state.lastFlushAt});
    }

    function runExclusive(work) {
      var run = operationTail.then(work, work);
      operationTail = run.then(function(){}, function(){});
      return run;
    }

    async function performRefresh() {
      if (!available()) {
        return emit({status: destroyed ? 'DESTROYED' : 'UNAVAILABLE', lastError: contextError || errorValue(ERROR_CODES.UNAVAILABLE, 'LiveRoom game-state coordinator is unavailable.', false)});
      }
      var response;
      try { response = await client.getLiveRoomGameState(); }
      catch (ignoreRemote) { response = null; }
      if (!response || response.success !== true || !response.data || !response.data.gameState) {
        var error = clientError(response, ERROR_CODES.REMOTE_FAILED, 'LiveRoom game-state read failed.');
        if (isTerminal(error)) return discardTerminal(error);
        return emit({status: 'DEGRADED', pendingCount: pendingCount(), lastError: error});
      }
      publishGameState(response.data.gameState);
      return emit({status: 'READY', pendingCount: pendingCount(), lastError: null});
    }

    async function reconcileCompletion(item) {
      var response;
      try { response = await client.getLiveRoomGameState(); }
      catch (ignoreRemote) { response = null; }
      if (!response || response.success !== true || !response.data || !response.data.gameState) return {acknowledged: false, response: response};
      publishGameState(response.data.gameState);
      if (!response.data.gameState.completedMissionIds.includes(item.missionId)) return {acknowledged: false, response: response};
      var acknowledged = outbox.acknowledge(item.requestId);
      return {acknowledged: Boolean(acknowledged && acknowledged.success), response: response, outboxResult: acknowledged};
    }

    async function performFlush() {
      if (!available()) {
        return emit({status: destroyed ? 'DESTROYED' : 'UNAVAILABLE', lastError: contextError || errorValue(ERROR_CODES.UNAVAILABLE, 'LiveRoom game-state coordinator is unavailable.', false)});
      }
      var listed = outbox.list();
      if (!listed || !listed.success) return emit({status: 'DEGRADED', pendingCount: 0, lastError: outboxFailure(listed)});
      if (!listed.data.items.length) return emit({status: 'READY', pendingCount: 0, lastError: null, lastFlushAt: timestamp() || state.lastFlushAt});

      emit({status: 'FLUSHING', pendingCount: listed.data.pendingCount, lastError: null});
      for (var index = 0; index < listed.data.items.length; index += 1) {
        var item = listed.data.items[index];
        var attemptedAt = attemptTimestamp(item);
        var marked = attemptedAt ? outbox.markAttempt(item.requestId, attemptedAt) : null;
        if (!marked || !marked.success) {
          return emit({status: 'DEGRADED', pendingCount: pendingCount(), lastError: outboxFailure(marked, 'LiveRoom game-state attempt could not be persisted.')});
        }

        var response;
        try { response = await client.completeLiveRoomMission(item.missionId, {requestId: item.requestId}); }
        catch (ignoreRemote) { response = null; }
        if (response && response.success === true && response.data && response.data.gameState) {
          if (response.data.changed === true) {
            try { onAuthoritativeStateChange(); } catch (ignoreAuthoritativeStateChange) {}
          }
          var acknowledged = outbox.acknowledge(item.requestId);
          if (!acknowledged || !acknowledged.success) {
            return emit({status: 'DEGRADED', pendingCount: pendingCount(), lastError: outboxFailure(acknowledged, 'LiveRoom game-state acknowledgement could not be persisted.')});
          }
          publishGameState(response.data.gameState);
          continue;
        }

        var error = clientError(response, ERROR_CODES.REMOTE_FAILED, 'LiveRoom mission completion could not be synchronized.');
        if (error.code === RECONCILIATION_CODE) {
          var reconciled = await reconcileCompletion(item);
          if (reconciled.acknowledged) continue;
          if (reconciled.outboxResult && reconciled.outboxResult.success === false) {
            return emit({status: 'DEGRADED', pendingCount: pendingCount(), lastError: outboxFailure(reconciled.outboxResult)});
          }
          error = clientError(reconciled.response, RECONCILIATION_CODE, 'LiveRoom game-state reconciliation is still required.');
        }
        if (isTerminal(error)) return discardTerminal(error);
        return emit({status: 'DEGRADED', pendingCount: pendingCount(), lastError: error, lastFlushAt: timestamp() || state.lastFlushAt});
      }
      return emit({status: 'READY', pendingCount: pendingCount(), lastError: null, lastFlushAt: timestamp() || state.lastFlushAt});
    }

    function refresh() { return runExclusive(performRefresh); }
    function flush() { return runExclusive(performFlush); }

    async function start() {
      if (started) return flush();
      started = true;
      if (!available()) return emit({status: 'UNAVAILABLE', lastError: contextError || errorValue(ERROR_CODES.UNAVAILABLE, 'LiveRoom game-state coordinator is unavailable.', false)});
      if (typeof outbox.pruneOtherContexts === 'function') {
        var pruned = outbox.pruneOtherContexts();
        if (!pruned || !pruned.success) return emit({status: 'DEGRADED', lastError: outboxFailure(pruned)});
      }
      await refresh();
      if (state.status === 'TERMINAL') return getState();
      return flush();
    }

    function scheduleFlush() {
      try { schedule(function(){ if (!destroyed) return flush(); }); }
      catch (ignoreSchedule) {}
    }

    function recordCommittedMission(missionId) {
      if (!available()) return recordResult(false, false, '', contextError || errorValue(ERROR_CODES.UNAVAILABLE, 'LiveRoom game-state coordinator is unavailable.', false));
      if (!normalizedId(missionId, 160) || !missionSet[missionId]) {
        return recordResult(false, false, '', errorValue(ERROR_CODES.MISSION_INVALID, 'Committed mission does not belong to this room publication.', false));
      }
      var createdAt = timestamp();
      var generated = requestId();
      if (!createdAt || !normalizedId(generated, 160)) {
        return recordResult(false, false, '', errorValue(ERROR_CODES.REQUEST_ID_UNAVAILABLE, 'LiveRoom game-state request identity is unavailable.', false));
      }
      var queued = outbox.enqueue({requestId: generated, missionId: missionId, createdAt: createdAt});
      if (!queued || !queued.success || !queued.data || !queued.data.item) {
        return recordResult(false, false, '', outboxFailure(queued));
      }
      emit({status: state.status === 'IDLE' ? 'READY' : state.status, pendingCount: queued.data.pendingCount});
      scheduleFlush();
      return recordResult(true, true, queued.data.item.requestId, null);
    }

    function discard() {
      terminal = true;
      if (!outbox || typeof outbox.clear !== 'function') return false;
      var cleared = outbox.clear();
      clearGameState();
      emit({status: 'TERMINAL', pendingCount: 0, lastError: null});
      return Boolean(cleared && cleared.success);
    }

    function destroy() {
      destroyed = true;
      emit({status: 'DESTROYED'});
    }

    function getState() { return frozenCopy(state); }

    return Object.freeze({
      version: VERSION,
      available: available,
      start: start,
      refresh: refresh,
      flush: flush,
      recordCommittedMission: recordCommittedMission,
      discard: discard,
      destroy: destroy,
      getState: getState
    });
  }

  window.CRIOS_RUNTIME_LIVE_ROOM_GAME_STATE_COORDINATOR_FACTORY = Object.freeze({
    version: VERSION,
    terminalCodes: TERMINAL_CODES,
    errorCodes: ERROR_CODES,
    createCoordinator: createCoordinator
  });
})();

;
/* ---- js/runtime/live-room/runtime-live-room-player.js ---- */
/* CRIOS Runtime LiveRoom player - visible join and player presence */
(function(){
  'use strict';

  var VERSION = '1.8.0';
  var HEARTBEAT_INTERVAL_MS = 2 * 60 * 1000;
  // Un latido de rutina no cambia quién está en la sala: solo se avisa a la consola si el
  // latido anterior falló o si pasó tanto tiempo que el alumno ya pudo figurar como desconectado.
  var HEARTBEAT_PRESENCE_SIGNAL_AFTER_MS = 4 * 60 * 1000;
  var HEARTBEAT_RETRY_DELAY_MS = 20 * 1000;
  var FOREGROUND_REFRESH_MIN_INTERVAL_MS = 30 * 1000;
  var CONTEXT_KEY = 'crios-live-room-player-context-v1';
  var EXPIRED_MESSAGE = 'Esta sesión finalizó por inactividad.';
  var REALTIME_SIGNAL_TYPE = 'presence-change';
  var START_RETRY_DELAYS_MS = Object.freeze([1000, 2000, 4000, 8000]);
  // Ingreso: más reintentos (unos 45 s en total) y cada espera con hasta +50 % al azar, para que
  // una clase que entra toda junta no reintente al mismo tiempo (T2, 2026-12-18: con 50 alumnos
  // entrando en 30 s, 20 se quedaban afuera tras 4 reintentos).
  var JOIN_RETRY_DELAYS_MS = Object.freeze([1000, 2000, 4000, 8000, 12000, 16000]);
  var GAME_STATE_SIGNAL_TYPE = 'game-state-change';
  // Sala de espera: el aviso principal es la señal en tiempo real que publica la consola al
  // iniciar (en T1 los alumnos entraron 4 a 11 s después). La consulta periódica es el respaldo
  // por si la señal no llega: cada 60 a 75 s, para no cargar al servidor mientras esperan.
  var START_POLL_INTERVAL_MS = 60 * 1000;
  var START_POLL_JITTER_MS = 15 * 1000;
  var START_SIGNAL_JITTER_MS = 3 * 1000;
  var WAITING_MESSAGE = 'Esperando que el docente inicie la partida…';

  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(clone);
    var copy = {};
    Object.keys(value).forEach(function(key){ copy[key] = clone(value[key]); });
    return copy;
  }

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  function frozen(value) { return freeze(clone(value)); }
  function text(value) { return typeof value === 'string' ? value.trim() : ''; }

  function errorValue(code, message) {
    return frozen({code: text(code) || 'LIVE_ROOM_PLAYER_ERROR', message: String(message || code || 'No se pudo conectar con la partida en vivo.')});
  }

  function parseRoomLaunch(search, runtimeLaunch) {
    var raw = typeof search === 'string' ? search : '';
    var params;
    try { params = new URLSearchParams(raw); }
    catch (ignore) { return frozen({requested:false,valid:false,roomId:null,campaignId:null,publicationId:null,error:errorValue('INVALID_ROOM_LINK','El enlace de partida no es válido.')}); }

    var roomValues = typeof params.getAll === 'function' ? params.getAll('roomId') : [];
    if (!roomValues.length) return frozen({requested:false,valid:true,roomId:null,campaignId:null,publicationId:null,error:null});
    if (roomValues.length !== 1) return frozen({requested:true,valid:false,roomId:null,campaignId:null,publicationId:null,error:errorValue('INVALID_ROOM_LINK','El enlace de partida no es válido.')});

    var roomId = text(roomValues[0]);
    var launch = runtimeLaunch && typeof runtimeLaunch === 'object' ? runtimeLaunch : {};
    var campaignId = text(launch.campaignId);
    var publicationId = text(launch.publicationId);
    var published = launch.blocked !== true && launch.sourceMode === 'published';

    if (!roomId || roomId.length > 160 || !published || !campaignId || !publicationId) {
      return frozen({requested:true,valid:false,roomId:roomId || null,campaignId:campaignId || null,publicationId:publicationId || null,error:errorValue('INVALID_ROOM_LINK','El enlace de partida no es válido.')});
    }

    return frozen({requested:true,valid:true,roomId:roomId,campaignId:campaignId,publicationId:publicationId,error:null});
  }

  function defaultStorage() {
    var storage = null;
    try { storage = window.sessionStorage || null; } catch (ignore) { storage = null; }
    return Object.freeze({
      available: function(){
        if (!storage) return false;
        var key = CONTEXT_KEY + ':probe';
        try { storage.setItem(key, '1'); var ok = storage.getItem(key) === '1'; storage.removeItem(key); return ok; } catch (ignore) { return false; }
      },
      get: function(){
        if (!storage) return null;
        try {
          var raw = storage.getItem(CONTEXT_KEY);
          if (!raw) return null;
          var parsed = JSON.parse(raw);
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
        } catch (ignore) { return null; }
      },
      set: function(value){
        if (!storage) return false;
        try { storage.setItem(CONTEXT_KEY, JSON.stringify(value)); return true; } catch (ignore) { return false; }
      },
      clear: function(){
        if (!storage) return false;
        try { storage.removeItem(CONTEXT_KEY); return true; } catch (ignore) { return false; }
      }
    });
  }

  function defaultRealtimeTransportFactory() {
    var config = typeof CRIOS_CONFIG !== 'undefined' && CRIOS_CONFIG ? CRIOS_CONFIG.realtime : null;
    var firebaseProvider = window.CRIOS_FIREBASE_LIVE_ROOM_REALTIME_PROVIDER;
    if (firebaseProvider && typeof firebaseProvider.isCompleteConfig === 'function' && firebaseProvider.isCompleteConfig(config) && typeof firebaseProvider.createTransport === 'function') {
      try { return firebaseProvider.createTransport(config); } catch (ignoreFirebaseProviderError) {}
    }
    var api = window.CRIOS_LIVE_ROOM_REALTIME_TRANSPORT;
    if (api && typeof api.createTransport === 'function') {
      try { return api.createTransport(); } catch (ignoreBaseTransportError) {}
    }
    return Object.freeze({
      subscribeRoom:function(){ return true; },
      unsubscribeRoom:function(){ return true; },
      publishSignal:function(){ return true; },
      destroy:function(){}
    });
  }

  function defaultRealtimeEventIdFactory(signalType) {
    var prefix = signalType === GAME_STATE_SIGNAL_TYPE ? 'game-state-' : 'presence-';
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return prefix + window.crypto.randomUUID();
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return prefix + Array.prototype.map.call(bytes, function(byte){ return byte.toString(16).padStart(2, '0'); }).join('');
      }
    } catch (ignore) {}
    return '';
  }

  function defaultParticipantIdFactory() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return 'player-' + window.crypto.randomUUID();
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return 'player-' + Array.prototype.map.call(bytes, function(byte){ return byte.toString(16).padStart(2, '0'); }).join('');
      }
    } catch (ignore) {}
    return '';
  }

  function defaultMissionOrderProvider() {
    var crios = window.CRIOS || null;
    return crios && typeof crios.obtenerMisionesActivas === 'function' ? crios.obtenerMisionesActivas() : [];
  }

  function defaultGameStateCoordinatorFactory() {
    return window.CRIOS_RUNTIME_LIVE_ROOM_GAME_STATE_COORDINATOR_FACTORY || null;
  }

  function defaultGameStateReconciliationFactory() {
    return window.CRIOS_LIVE_ROOM_GAME_STATE_RECONCILIATION || null;
  }

  function defaultGameStateChange(gameState) {
    var crios = window.CRIOS || null;
    var api = crios && crios.api;
    if (!api || typeof api.applyLiveRoomSharedGameState !== 'function') return false;
    try { return api.applyLiveRoomSharedGameState(gameState) === true; }
    catch (ignore) { return false; }
  }


  function baseState(status) {
    return {
      status: status || 'IDLE',
      busy: false,
      launch: null,
      room: null,
      participantId: null,
      lastError: null,
      lastHeartbeatAt: null
    };
  }

  function sameRoom(room, launch) {
    return Boolean(room && launch &&
      text(room.roomId) === text(launch.roomId) &&
      text(room.campaignId) === text(launch.campaignId) &&
      text(room.publicationId) === text(launch.publicationId));
  }

  function sameContext(context, launch) {
    return Boolean(context && launch &&
      Number(context.version) === 1 &&
      text(context.roomId) === text(launch.roomId) &&
      text(context.campaignId) === text(launch.campaignId) &&
      text(context.publicationId) === text(launch.publicationId) &&
      text(context.participantId));
  }

  function normalizedRetryDelays(value) {
    if (!Array.isArray(value)) return START_RETRY_DELAYS_MS;
    var delays = value.filter(function(item){ return Number.isFinite(Number(item)) && Number(item) >= 0; }).map(function(item){ return Math.floor(Number(item)); });
    return Object.freeze(delays.slice(0, 8));
  }

  function createPlayerController(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var client = opts.client || null;
    var storage = opts.storage || defaultStorage();
    var participantIdFactory = typeof opts.participantIdFactory === 'function' ? opts.participantIdFactory : defaultParticipantIdFactory;
    var setIntervalImpl = typeof opts.setIntervalImpl === 'function' ? opts.setIntervalImpl : window.setInterval.bind(window);
    var clearIntervalImpl = typeof opts.clearIntervalImpl === 'function' ? opts.clearIntervalImpl : window.clearInterval.bind(window);
    var now = typeof opts.now === 'function' ? opts.now : function(){ return Date.now(); };
    var onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function(){};
    var realtimeTransportFactory = typeof opts.realtimeTransportFactory === 'function' ? opts.realtimeTransportFactory : defaultRealtimeTransportFactory;
    var realtimeEventIdFactory = typeof opts.realtimeEventIdFactory === 'function' ? opts.realtimeEventIdFactory : defaultRealtimeEventIdFactory;
    var missionOrderProvider = typeof opts.missionOrderProvider === 'function' ? opts.missionOrderProvider : defaultMissionOrderProvider;
    var gameStateCoordinatorFactory = opts.gameStateCoordinatorFactory || defaultGameStateCoordinatorFactory();
    var gameStateReconciliationFactory = opts.gameStateReconciliationFactory || defaultGameStateReconciliationFactory();
    var gameStateStorage = opts.gameStateStorage;
    var onGameStateChange = typeof opts.onGameStateChange === 'function' ? opts.onGameStateChange : defaultGameStateChange;
    var startRetryDelaysMs = normalizedRetryDelays(opts.startRetryDelaysMs);
    var joinRetryDelaysMs = Array.isArray(opts.joinRetryDelaysMs) ? normalizedRetryDelays(opts.joinRetryDelaysMs) : JOIN_RETRY_DELAYS_MS;
    var randomImpl = typeof opts.randomImpl === 'function' ? opts.randomImpl : Math.random;
    var sleepImpl = typeof opts.sleepImpl === 'function' ? opts.sleepImpl : function(ms){ return new Promise(function(resolve){ window.setTimeout(resolve, ms); }); };
    var state = baseState(client && typeof client.available === 'function' && client.available() ? 'IDLE' : 'UNAVAILABLE');
    var timer = null;
    var heartbeatInFlight = null;
    var presenceRequestGeneration = 0;
    var lastForegroundRefreshAt = null;
    var realtimeTransport = null;
    var realtimeSubscribedRoomId = null;
    var realtimeSubscriptionGeneration = 0;
    var destroyed = false;

    var gameStateCoordinator = null;
    var gameStateCoordinatorGeneration = 0;
    var gameStateReconciliation = null;
    var gameStateVisible = opts.gameStateVisible !== false;
    var setTimeoutImpl = typeof opts.setTimeoutImpl === 'function' ? opts.setTimeoutImpl : function(fn, ms){ return (typeof window.setTimeout === 'function' ? window.setTimeout : setTimeout)(fn, ms); };
    var clearTimeoutImpl = typeof opts.clearTimeoutImpl === 'function' ? opts.clearTimeoutImpl : function(id){ return (typeof window.clearTimeout === 'function' ? window.clearTimeout : clearTimeout)(id); };
    var random = typeof opts.random === 'function' ? opts.random : Math.random;
    var onWaitingChange = typeof opts.onWaitingChange === 'function' ? opts.onWaitingChange : function(){};
    var startKnown = false;
    var pendingEntry = null;
    var waiting = false;
    var startTimer = null;
    var startCheckInFlight = null;

    function emit(next) {
      state = Object.assign(baseState(next && next.status || state.status), state, next || {});
      var snapshot = frozen(state);
      try { onStateChange(snapshot); } catch (ignore) {}
      followEntryGate();
      return snapshot;
    }

    // ---- Sala de espera ----
    function connectingStatus(status) { return status === 'CHECKING' || status === 'JOINING' || status === 'RESTORING'; }

    function setWaiting(value) {
      var next = value === true;
      if (waiting === next) return;
      waiting = next;
      try { onWaitingChange(waiting); } catch (ignoreWaitingChange) {}
    }

    function clearStartTimer() {
      if (startTimer !== null) {
        try { clearTimeoutImpl(startTimer); } catch (ignoreClearStart) {}
        startTimer = null;
      }
    }

    function runEntry(proceed) {
      try { proceed(); } catch (ignoreProceed) {}
    }

    // Deja pasar al alumno: el juego empezó, o no hay sala que esperar.
    function releaseEntry(started) {
      if (started) startKnown = true;
      clearStartTimer();
      var proceed = pendingEntry;
      pendingEntry = null;
      setWaiting(false);
      if (proceed) runEntry(proceed);
    }

    function scheduleStartCheck(delayMs) {
      if (destroyed || !pendingEntry) return;
      clearStartTimer();
      var delay = Math.max(0, Math.floor(Number(delayMs) || 0));
      startTimer = setTimeoutImpl(function(){ startTimer = null; checkStart(); }, delay);
    }

    function pollDelay() { return START_POLL_INTERVAL_MS + Math.floor(Math.max(0, Math.min(1, Number(random()) || 0)) * START_POLL_JITTER_MS); }

    function checkStart() {
      if (startCheckInFlight) return startCheckInFlight;
      if (destroyed || !pendingEntry || state.status !== 'ACTIVE' || !state.launch) return Promise.resolve(false);
      clearStartTimer();
      var roomId = text(state.launch.roomId);
      var request = Promise.resolve().then(function(){ return client.getLiveRoomStart(roomId); }).then(function(response){
        startCheckInFlight = null;
        if (destroyed || !pendingEntry) return false;
        if (response && response.success === true && response.data && response.data.start && response.data.start.started === true) {
          releaseEntry(true);
          return true;
        }
        var code = response && response.error ? text(response.error.code) : '';
        // Servidor sin sala de espera, o sala que ya no existe: se entra como antes.
        if (code === 'UNSUPPORTED_OPERATION' || code === 'LIVE_ROOM_CLIENT_UNAVAILABLE' || code === 'ROOM_EXPIRED' || code === 'ROOM_UNAVAILABLE') {
          releaseEntry(code === 'UNSUPPORTED_OPERATION' || code === 'LIVE_ROOM_CLIENT_UNAVAILABLE');
          return true;
        }
        if (startTimer === null) scheduleStartCheck(pollDelay());
        return false;
      }, function(){
        startCheckInFlight = null;
        if (!destroyed && pendingEntry && startTimer === null) scheduleStartCheck(pollDelay());
        return false;
      });
      startCheckInFlight = request;
      return request;
    }

    function followEntryGate() {
      if (!pendingEntry || destroyed) return;
      if (state.status === 'ACTIVE') {
        if (!startCheckInFlight && startTimer === null) checkStart();
        return;
      }
      if (!connectingStatus(state.status)) releaseEntry(false);
    }

    function requestEntry(proceed) {
      if (typeof proceed !== 'function') return false;
      var supported = client && typeof client.getLiveRoomStart === 'function';
      if (destroyed || startKnown || !supported || !(state.status === 'ACTIVE' || connectingStatus(state.status))) {
        runEntry(proceed);
        return true;
      }
      pendingEntry = proceed;
      setWaiting(true);
      followEntryGate();
      return false;
    }

    function isWaitingForStart() { return waiting; }

    function resetPresenceRequests() {
      presenceRequestGeneration += 1;
      heartbeatInFlight = null;
      lastForegroundRefreshAt = null;
      return presenceRequestGeneration;
    }

    function activePresenceRequest(generation, roomId, participantId) {
      return !destroyed && generation === presenceRequestGeneration && state.status === 'ACTIVE' && state.launch &&
        text(state.launch.roomId) === roomId && text(state.participantId) === participantId;
    }

    // Si un latido falla, se vuelve a intentar a los 20 s en lugar de esperar 2 min: con dos
    // fallas seguidas el alumno quedaba cerca de figurar desconectado (la presencia dura 5 min).
    var heartbeatRetryTimer = null;
    function clearHeartbeatRetry() {
      if (heartbeatRetryTimer !== null) {
        try { clearTimeoutImpl(heartbeatRetryTimer); } catch (ignoreRetryClear) {}
        heartbeatRetryTimer = null;
      }
    }
    function scheduleHeartbeatRetry() {
      if (destroyed || heartbeatRetryTimer !== null) return;
      try { heartbeatRetryTimer = setTimeoutImpl(function(){ heartbeatRetryTimer = null; return heartbeat(); }, HEARTBEAT_RETRY_DELAY_MS); }
      catch (ignoreRetrySchedule) { heartbeatRetryTimer = null; }
    }

    function stopHeartbeat() {
      clearHeartbeatRetry();
      if (timer !== null) {
        try { clearIntervalImpl(timer); } catch (ignore) {}
        timer = null;
      }
    }

    function startHeartbeat() {
      stopHeartbeat();
      if (destroyed || state.status !== 'ACTIVE' || !state.launch || !state.participantId) return;
      timer = setIntervalImpl(function(){ heartbeat(); }, HEARTBEAT_INTERVAL_MS);
    }

    function ensureRealtimeTransport() {
      if (realtimeTransport) return realtimeTransport;
      try { realtimeTransport = realtimeTransportFactory(); }
      catch (ignoreRealtimeFactory) { realtimeTransport = null; }
      return realtimeTransport;
    }

    function destroyRealtime() {
      realtimeSubscriptionGeneration += 1;
      if (!realtimeTransport) {
        realtimeSubscribedRoomId = null;
        return;
      }
      if (realtimeSubscribedRoomId && typeof realtimeTransport.unsubscribeRoom === 'function') {
        try { realtimeTransport.unsubscribeRoom(realtimeSubscribedRoomId); } catch (ignoreUnsubscribeRealtime) {}
      }
      if (typeof realtimeTransport.destroy === 'function') {
        try { realtimeTransport.destroy(); } catch (ignoreDestroyRealtime) {}
      }
      realtimeTransport = null;
      realtimeSubscribedRoomId = null;
    }

    function attachRealtime(roomId) {
      if (destroyed) return false;
      var normalizedRoomId = text(roomId);
      if (!normalizedRoomId) return false;
      var transport = ensureRealtimeTransport();
      if (!transport || typeof transport.subscribeRoom !== 'function') return false;
      if (realtimeSubscribedRoomId === normalizedRoomId) return true;
      if (realtimeSubscribedRoomId && typeof transport.unsubscribeRoom === 'function') {
        try { transport.unsubscribeRoom(realtimeSubscribedRoomId); } catch (ignorePreviousUnsubscribe) {}
      }
      realtimeSubscribedRoomId = null;
      var subscriptionGeneration = realtimeSubscriptionGeneration + 1;
      realtimeSubscriptionGeneration = subscriptionGeneration;
      var subscribed;
      try {
        subscribed = transport.subscribeRoom(normalizedRoomId, function(signal){
          if (destroyed || realtimeSubscriptionGeneration !== subscriptionGeneration || realtimeSubscribedRoomId !== normalizedRoomId) return;
          if (state.status !== 'ACTIVE' || !state.launch || text(state.launch.roomId) !== normalizedRoomId) return;
          // El docente inició: los alumnos en espera consultan con un pequeño desfase.
          if (signal && signal.type === GAME_STATE_SIGNAL_TYPE && pendingEntry && !startCheckInFlight) {
            scheduleStartCheck(Math.floor(Math.max(0, Math.min(1, Number(random()) || 0)) * START_SIGNAL_JITTER_MS));
          }
          if (!signal || signal.type !== GAME_STATE_SIGNAL_TYPE || !gameStateReconciliation || typeof gameStateReconciliation.request !== 'function') return;
          try { gameStateReconciliation.request('signal'); } catch (ignoreSignalRefresh) {}
        });
      } catch (ignoreSubscribe) { subscribed = false; }
      if (subscribed === false) return false;
      realtimeSubscribedRoomId = normalizedRoomId;
      return true;
    }

    function publishRealtimeSignal(roomId, signalType) {
      if (destroyed) return false;
      var normalizedRoomId = text(roomId);
      if (!normalizedRoomId) return false;
      var transport = ensureRealtimeTransport();
      if (!transport || typeof transport.publishSignal !== 'function') return false;
      var eventId = text(realtimeEventIdFactory(signalType));
      if (!eventId) return false;
      var emittedAt;
      try { emittedAt = new Date(now()).toISOString(); } catch (ignoreDate) { return false; }
      try {
        return transport.publishSignal(normalizedRoomId, {type:signalType,eventId:eventId,emittedAt:emittedAt}) !== false;
      } catch (ignorePublish) { return false; }
    }

    function publishRealtimePresence(roomId) { return publishRealtimeSignal(roomId, REALTIME_SIGNAL_TYPE); }
    function publishRealtimeGameState(roomId) { return publishRealtimeSignal(roomId, GAME_STATE_SIGNAL_TYPE); }

    function clearContext(context) {
      if (storage && typeof storage.clear === 'function') storage.clear();
      if (context && client && typeof client.forgetCapability === 'function') {
        var roomId = text(context.roomId);
        var participantId = text(context.participantId);
        if (roomId && participantId) {
          try { client.forgetCapability(roomId, participantId); } catch (ignore) {}
        }
      }
    }

    function saveContext(launch, participantId) {
      var context = {
        version: 1,
        roomId: text(launch.roomId),
        campaignId: text(launch.campaignId),
        publicationId: text(launch.publicationId),
        participantId: text(participantId)
      };
      if (!context.roomId || !context.campaignId || !context.publicationId || !context.participantId) return false;
      return storage && typeof storage.set === 'function' ? storage.set(context) === true : false;
    }

    function destroyGameStateReconciliation() {
      if (!gameStateReconciliation) return;
      var activeReconciliation = gameStateReconciliation;
      gameStateReconciliation = null;
      if (typeof activeReconciliation.stop === 'function') {
        try { activeReconciliation.stop(); } catch (ignoreReconciliationStop) {}
      }
    }

    function destroyGameStateCoordinator(discard) {
      destroyGameStateReconciliation();
      if (!gameStateCoordinator) return;
      var activeCoordinator = gameStateCoordinator;
      gameStateCoordinator = null;
      gameStateCoordinatorGeneration += 1;
      if (discard && typeof activeCoordinator.discard === 'function') {
        try { activeCoordinator.discard(); } catch (ignoreDiscard) {}
      }
      if (typeof activeCoordinator.destroy === 'function') {
        try { activeCoordinator.destroy(); } catch (ignoreDestroy) {}
      }
      if (discard) {
        try { onGameStateChange(null); } catch (ignoreGameStateClear) {}
      }
    }

    function ensureGameStateCoordinator() {
      if (gameStateCoordinator) return gameStateCoordinator;
      if (state.status !== 'ACTIVE' || !state.launch || !state.participantId) return null;
      if (!client || typeof client.createGameStateClient !== 'function') return null;
      var missionOrder;
      try { missionOrder = missionOrderProvider(); }
      catch (ignoreMissionOrder) { return null; }
      if (!Array.isArray(missionOrder) || !missionOrder.length) return null;
      var coordinatorContext = {
        roomId: state.launch.roomId,
        campaignId: state.launch.campaignId,
        publicationId: state.launch.publicationId,
        participantId: state.participantId,
        missionOrder: missionOrder.slice()
      };
      var gameStateClient = client.createGameStateClient(coordinatorContext);
      if (!gameStateClient || typeof gameStateClient.available !== 'function' || gameStateClient.available() !== true) return null;
      if (!gameStateCoordinatorFactory || typeof gameStateCoordinatorFactory.createCoordinator !== 'function') return null;
      var created;
      var createdGeneration = gameStateCoordinatorGeneration + 1;
      try {
        created = gameStateCoordinatorFactory.createCoordinator({
          context: coordinatorContext,
          client: gameStateClient,
          storage: gameStateStorage,
          onGameStateChange: function(gameState){
            if (destroyed || gameStateCoordinatorGeneration !== createdGeneration || gameStateCoordinator !== created) return;
            onGameStateChange(gameState);
          },
          onAuthoritativeStateChange: function(){
            if (destroyed || gameStateCoordinatorGeneration !== createdGeneration || gameStateCoordinator !== created) return;
            if (state.status !== 'ACTIVE' || !state.launch) return;
            publishRealtimeGameState(state.launch.roomId);
          }
        });
      } catch (ignoreCoordinatorCreate) { return null; }
      if (!created || typeof created.available !== 'function' || created.available() !== true) return null;
      gameStateCoordinatorGeneration = createdGeneration;
      gameStateCoordinator = created;
      return gameStateCoordinator;
    }

    function reconciliationOutcome(result) {
      var current = result && typeof result === 'object' ? result : {};
      if (current.status === 'READY') return {success:true,retryable:true,terminal:false};
      if (current.status === 'TERMINAL' || current.status === 'DESTROYED') return {success:false,retryable:false,terminal:true};
      return {success:false,retryable:!(current.lastError && current.lastError.retryable === false),terminal:false};
    }

    function ensureGameStateReconciliation(coordinator, generation) {
      if (gameStateReconciliation) return gameStateReconciliation;
      if (!coordinator || gameStateCoordinator !== coordinator || gameStateCoordinatorGeneration !== generation) return null;
      if (!gameStateReconciliationFactory || typeof gameStateReconciliationFactory.createScheduler !== 'function') return null;
      var created;
      try {
        created = gameStateReconciliationFactory.createScheduler({
          visible: gameStateVisible,
          refresh: async function(){
            if (destroyed || gameStateCoordinator !== coordinator || gameStateCoordinatorGeneration !== generation) {
              return {success:false,retryable:false,terminal:true};
            }
            var result;
            try { result = await coordinator.refresh(); }
            catch (ignoreCoordinatorRefresh) { result = null; }
            return reconciliationOutcome(result);
          }
        });
      } catch (ignoreReconciliationCreate) { return null; }
      if (!created || typeof created.available !== 'function' || created.available() !== true) return null;
      gameStateReconciliation = created;
      if (typeof created.start === 'function') {
        try { created.start(); } catch (ignoreReconciliationStart) {}
      }
      return gameStateReconciliation;
    }

    function synchronizeGameState() {
      var coordinator = ensureGameStateCoordinator();
      if (!coordinator || typeof coordinator.start !== 'function') return Promise.resolve(null);
      var generation = gameStateCoordinatorGeneration;
      try {
        return Promise.resolve(coordinator.start()).then(function(result){
          if (destroyed || gameStateCoordinator !== coordinator || gameStateCoordinatorGeneration !== generation) return result;
          if (result && (result.status === 'TERMINAL' || result.status === 'DESTROYED' || result.status === 'UNAVAILABLE')) {
            destroyGameStateReconciliation();
            return result;
          }
          ensureGameStateReconciliation(coordinator, generation);
          return result;
        }).catch(function(){ return null; });
      }
      catch (ignoreStart) { return Promise.resolve(null); }
    }

    function refreshGameState() {
      if (gameStateReconciliation && typeof gameStateReconciliation.request === 'function') {
        try { return Promise.resolve(gameStateReconciliation.request('manual')); }
        catch (ignoreManualRequest) { return Promise.resolve(false); }
      }
      return synchronizeGameState();
    }

    function setGameStateVisibility(visible) {
      gameStateVisible = visible === true;
      if (!gameStateReconciliation || typeof gameStateReconciliation.setVisible !== 'function') return false;
      try { gameStateReconciliation.setVisible(gameStateVisible); return true; }
      catch (ignoreVisibility) { return false; }
    }

    function recordCommittedMission(missionId) {
      var coordinator = ensureGameStateCoordinator();
      if (!coordinator || typeof coordinator.recordCommittedMission !== 'function') return false;
      try { return coordinator.recordCommittedMission(missionId); }
      catch (ignoreRecord) { return false; }
    }


    // Start-time retries are delegated to the client, which resends the identical request
    // (same requestId) so backend replay and request accounting see one logical operation.
    function startRetryOptions(lifecycleGeneration) {
      return {
        retryDelaysMs: startRetryDelaysMs,
        sleepImpl: sleepImpl,
        isCancelled: function(){ return destroyed || lifecycleGeneration !== presenceRequestGeneration; }
      };
    }

    function joinRetryOptions(lifecycleGeneration) {
      var options = startRetryOptions(lifecycleGeneration);
      options.retryDelaysMs = Object.freeze(joinRetryDelaysMs.map(function(delay){
        var r = Number(randomImpl());
        return delay + Math.floor(delay * 0.5 * (Number.isFinite(r) && r > 0 ? Math.min(r, 1) : 0));
      }));
      return options;
    }

    function terminalError(error, fallbackCode, fallbackMessage) {
      var value = errorValue(error && error.code || fallbackCode, error && error.message || fallbackMessage);
      var expired = value.code === 'ROOM_EXPIRED';
      resetPresenceRequests();
      stopHeartbeat();
      destroyRealtime();
      destroyGameStateReconciliation();
      var discardGameState = expired || value.code === 'ROOM_UNAVAILABLE' || value.code === 'PARTICIPANT_UNAVAILABLE' ||
        value.code === 'CAPABILITY_INVALID' || value.code === 'CAPABILITY_STORAGE_UNAVAILABLE';
      if (discardGameState) destroyGameStateCoordinator(true);
      if (expired) clearContext(state.launch && {roomId:state.launch.roomId, participantId:state.participantId});
      return emit({status:expired ? 'EXPIRED' : 'ERROR',busy:false,room:null,lastError:expired ? errorValue('ROOM_EXPIRED', EXPIRED_MESSAGE) : value});
    }

    async function start(launchInput) {
      if (destroyed) return getState();
      var lifecycleGeneration = resetPresenceRequests();
      stopHeartbeat();
      destroyRealtime();
      if (gameStateCoordinator) {
        destroyGameStateCoordinator(false);
        try { onGameStateChange(null); } catch (ignoreGameStateClear) {}
      }
      var launch = launchInput && typeof launchInput === 'object' ? frozen(launchInput) : null;
      if (!launch || launch.requested !== true) return emit({status:'IDLE',busy:false,launch:null,room:null,participantId:null,lastError:null});
      if (launch.valid !== true) return emit({status:'INVALID',busy:false,launch:launch,room:null,participantId:null,lastError:launch.error || errorValue('INVALID_ROOM_LINK','El enlace de partida no es válido.')});
      if (!client || typeof client.available !== 'function' || client.available() !== true) return emit({status:'UNAVAILABLE',busy:false,launch:launch,lastError:errorValue('LIVE_ROOM_CLIENT_UNAVAILABLE','El servicio de partidas en vivo no está disponible.')});
      if (!storage || typeof storage.available !== 'function' || storage.available() !== true) return emit({status:'ERROR',busy:false,launch:launch,lastError:errorValue('PLAYER_CONTEXT_STORAGE_UNAVAILABLE','El navegador no puede guardar la conexión de esta partida en la pestaña actual.')});

      emit({status:'CHECKING',busy:true,launch:launch,room:null,participantId:null,lastError:null});
      var checked = await client.getLiveRoom(launch.roomId, startRetryOptions(lifecycleGeneration));
      if (destroyed || lifecycleGeneration !== presenceRequestGeneration) return getState();
      if (!checked || checked.success !== true || !checked.data || !checked.data.room) {
        return terminalError(checked && checked.error, 'ROOM_UNAVAILABLE', 'La partida en vivo no está disponible.');
      }
      if (!sameRoom(checked.data.room, launch)) {
        return emit({status:'INVALID',busy:false,launch:launch,room:null,participantId:null,lastError:errorValue('ROOM_PUBLICATION_MISMATCH','Este enlace de partida no coincide con la campaña publicada.')});
      }

      var context = storage && typeof storage.get === 'function' ? storage.get() : null;
      if (context && !sameContext(context, launch)) {
        clearContext(context);
        context = null;
      }

      if (context) {
        var restoredId = text(context.participantId);
        emit({status:'RESTORING',busy:true,launch:launch,room:checked.data.room,participantId:restoredId,lastError:null});
        var restored = await client.heartbeatLiveRoom(launch.roomId, restoredId);
        if (destroyed || lifecycleGeneration !== presenceRequestGeneration) return getState();
        if (!restored || restored.success !== true || !restored.data || !restored.data.room) {
          return terminalError(restored && restored.error, 'PLAYER_RESTORE_FAILED', 'No se pudo recuperar la conexión del jugador en esta pestaña.');
        }
        if (!sameRoom(restored.data.room, launch)) return emit({status:'INVALID',busy:false,launch:launch,room:null,participantId:restoredId,lastError:errorValue('ROOM_PUBLICATION_MISMATCH','La sala recuperada no coincide con la campaña publicada.')});
        var restoredState = emit({status:'ACTIVE',busy:false,launch:launch,room:restored.data.room,participantId:restoredId,lastError:null,lastHeartbeatAt:now()});
        attachRealtime(launch.roomId);
        publishRealtimePresence(launch.roomId);
        startHeartbeat();
        synchronizeGameState();
        return restoredState;
      }

      var participantId = text(participantIdFactory());
      if (!participantId) return emit({status:'ERROR',busy:false,launch:launch,lastError:errorValue('PLAYER_ID_UNAVAILABLE','No se pudo generar la identidad interna del jugador.')});

      emit({status:'JOINING',busy:true,launch:launch,room:checked.data.room,participantId:participantId,lastError:null});
      // The client retries the exact same join request, so the backend replays it instead of
      // registering a second presence when an earlier attempt was applied but its response lost.
      var joined = await client.joinLiveRoom(launch.roomId, participantId, joinRetryOptions(lifecycleGeneration));
      if (destroyed || lifecycleGeneration !== presenceRequestGeneration) return getState();
      if (!joined || joined.success !== true || !joined.data || !joined.data.room || !joined.data.presence) {
        return terminalError(joined && joined.error, 'LIVE_ROOM_JOIN_FAILED', 'No se pudo unir el jugador a la partida en vivo.');
      }
      if (!sameRoom(joined.data.room, launch) || text(joined.data.presence.participantId) !== participantId || text(joined.data.presence.role) !== 'player') {
        try { if (typeof client.forgetCapability === 'function') client.forgetCapability(launch.roomId, participantId); } catch (ignore) {}
        return emit({status:'ERROR',busy:false,launch:launch,room:null,participantId:null,lastError:errorValue('PLAYER_JOIN_RESPONSE_INVALID','La respuesta de unión a la partida no es válida.')});
      }
      if (!saveContext(launch, participantId)) {
        try { if (typeof client.forgetCapability === 'function') client.forgetCapability(launch.roomId, participantId); } catch (ignore) {}
        return emit({status:'ERROR',busy:false,launch:launch,room:null,participantId:null,lastError:errorValue('PLAYER_CONTEXT_STORAGE_UNAVAILABLE','La conexión se creó, pero no pudo guardarse en esta pestaña.')});
      }

      var joinedState = emit({status:'ACTIVE',busy:false,launch:launch,room:joined.data.room,participantId:participantId,lastError:null,lastHeartbeatAt:now()});
      attachRealtime(launch.roomId);
      publishRealtimePresence(launch.roomId);
      startHeartbeat();
      synchronizeGameState();
      return joinedState;
    }

    function heartbeat() {
      if (heartbeatInFlight) return heartbeatInFlight;
      var request = performHeartbeat();
      heartbeatInFlight = request;
      request.then(function(){ clearHeartbeatInFlight(request); }, function(){ clearHeartbeatInFlight(request); });
      return request;
    }
    function clearHeartbeatInFlight(request) { if (heartbeatInFlight === request) heartbeatInFlight = null; }

    async function performHeartbeat() {
      if (destroyed || state.status !== 'ACTIVE' || !state.launch || !state.participantId) return getState();
      var launch = state.launch;
      var roomId = text(launch.roomId);
      var participantId = text(state.participantId);
      var requestGeneration = presenceRequestGeneration;
      var previousHeartbeatAt = Number(state.lastHeartbeatAt);
      var signalPresence = Boolean(state.lastError) || !Number.isFinite(previousHeartbeatAt) || Number(now()) - previousHeartbeatAt >= HEARTBEAT_PRESENCE_SIGNAL_AFTER_MS;
      var response = await client.heartbeatLiveRoom(roomId, participantId);
      if (!activePresenceRequest(requestGeneration, roomId, participantId)) return getState();
      if (!response || response.success !== true || !response.data || !response.data.room) {
        var error = response && response.error ? response.error : {code:'LIVE_ROOM_HEARTBEAT_FAILED',message:'No se pudo actualizar la presencia del jugador.'};
        if (error.code === 'ROOM_EXPIRED' || error.code === 'ROOM_UNAVAILABLE' || error.code === 'PARTICIPANT_UNAVAILABLE' || error.code === 'CAPABILITY_INVALID' || error.code === 'CAPABILITY_STORAGE_UNAVAILABLE') {
          return terminalError(error, 'LIVE_ROOM_HEARTBEAT_FAILED', 'No se pudo actualizar la presencia del jugador.');
        }
        var failedState = emit({status:'ACTIVE',busy:false,lastError:errorValue(error.code || 'LIVE_ROOM_HEARTBEAT_FAILED',error.message || 'La conexión está temporalmente inestable.'),lastHeartbeatAt:state.lastHeartbeatAt});
        scheduleHeartbeatRetry();
        return failedState;
      }
      if (!sameRoom(response.data.room, launch)) {
        destroyGameStateCoordinator(true);
        return emit({status:'ERROR',busy:false,lastError:errorValue('ROOM_PUBLICATION_MISMATCH','La sala dejó de coincidir con la campaña publicada.')});
      }
      if (signalPresence) publishRealtimePresence(launch.roomId);
      return emit({status:'ACTIVE',busy:false,room:response.data.room,lastError:null,lastHeartbeatAt:now()});
    }

    function refreshAfterForeground() {
      if (destroyed || state.status !== 'ACTIVE') return false;
      var current = Number(now());
      if (!Number.isFinite(current)) current = Date.now();
      if (lastForegroundRefreshAt !== null) {
        var elapsed = current - lastForegroundRefreshAt;
        if (elapsed >= 0 && elapsed < FOREGROUND_REFRESH_MIN_INTERVAL_MS) return false;
      }
      lastForegroundRefreshAt = current;
      heartbeat();
      return true;
    }

    function getState() { return frozen(state); }
    function destroy() {
      destroyed = true;
      clearStartTimer();
      pendingEntry = null;
      setWaiting(false);
      resetPresenceRequests();
      stopHeartbeat();
      destroyRealtime();
      destroyGameStateCoordinator(false);
    }

    return Object.freeze({version:VERSION,start:start,heartbeat:heartbeat,refreshAfterForeground:refreshAfterForeground,synchronizeGameState:synchronizeGameState,refreshGameState:refreshGameState,setGameStateVisibility:setGameStateVisibility,recordCommittedMission:recordCommittedMission,requestEntry:requestEntry,isWaitingForStart:isWaitingForStart,getState:getState,destroy:destroy});
  }

  function createStatusPanel() {
    var existing = document.getElementById('runtimeLiveRoomPlayerStatus');
    if (existing) return existing;
    var panel = document.createElement('div');
    panel.id = 'runtimeLiveRoomPlayerStatus';
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');
    panel.style.position = 'fixed';
    panel.style.right = '14px';
    panel.style.bottom = '14px';
    panel.style.zIndex = '100000';
    panel.style.maxWidth = 'min(360px, calc(100vw - 28px))';
    panel.style.padding = '9px 12px';
    panel.style.border = '1px solid rgba(91,215,255,.7)';
    panel.style.borderRadius = '10px';
    panel.style.background = 'rgba(4,23,36,.94)';
    panel.style.color = '#dff8ff';
    panel.style.font = '700 13px/1.35 system-ui, sans-serif';
    panel.style.boxShadow = '0 8px 24px rgba(0,0,0,.35)';
    document.body.appendChild(panel);
    return panel;
  }

  function renderStatus(panel, state) {
    if (!panel || !state) return;
    var message;
    if (state.status === 'CHECKING' || state.status === 'JOINING' || state.status === 'RESTORING') message = 'Partida en vivo · conectando…';
    else if (state.status === 'ACTIVE') message = state.lastError ? 'Partida en vivo · conexión inestable' : 'Partida en vivo · conectado';
    else if (state.status === 'EXPIRED') message = EXPIRED_MESSAGE;
    else if (state.status === 'INVALID') message = state.lastError && state.lastError.message || 'El enlace de partida no es válido.';
    else if (state.status === 'UNAVAILABLE') message = 'El servicio de partidas en vivo no está disponible.';
    else if (state.status === 'ERROR') message = state.lastError && state.lastError.message || 'No se pudo conectar con la partida en vivo.';
    else message = 'Partida en vivo';
    panel.textContent = message;
    panel.dataset.status = state.status;
    if (state.room && state.room.roomId) panel.dataset.roomId = String(state.room.roomId);
    else delete panel.dataset.roomId;
  }

  function createWaitingOverlay() {
    var existing = document.getElementById('runtimeLiveRoomWaitingOverlay');
    if (existing) return existing;
    var overlay = document.createElement('div');
    overlay.id = 'runtimeLiveRoomWaitingOverlay';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.hidden = true;
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.zIndex = '99999';
    overlay.style.display = 'none';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.padding = '24px';
    overlay.style.background = 'rgba(2,12,20,.92)';
    overlay.style.color = '#dff8ff';
    overlay.style.textAlign = 'center';
    overlay.style.font = '700 clamp(18px, 3vw, 28px)/1.4 system-ui, sans-serif';
    var box = document.createElement('div');
    box.style.maxWidth = '560px';
    var title = document.createElement('div');
    title.textContent = WAITING_MESSAGE;
    var detail = document.createElement('div');
    detail.textContent = 'Ya estás en la sala. El juego empieza cuando el docente lo indique.';
    detail.style.marginTop = '12px';
    detail.style.font = '500 clamp(14px, 2vw, 18px)/1.4 system-ui, sans-serif';
    detail.style.opacity = '.8';
    box.appendChild(title);
    box.appendChild(detail);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    return overlay;
  }

  function renderWaiting(overlay, waiting) {
    if (!overlay) return;
    overlay.hidden = !waiting;
    overlay.style.display = waiting ? 'flex' : 'none';
    overlay.dataset.waiting = waiting ? 'true' : 'false';
  }

  function bootstrapUi() {
    var crios = window.CRIOS || null;
    var launch = parseRoomLaunch(window.location && window.location.search || '', crios && crios.runtimeLaunch);
    if (!launch.requested) return false;

    var panel = createStatusPanel();
    if (!launch.valid) {
      renderStatus(panel, {status:'INVALID',lastError:launch.error});
      return true;
    }

    var live = window.CRIOS_LIVE_ROOM_BROWSER;
    var client = live && live.configured && !live.error ? live.client : null;
    var overlay = null;
    var controller = createPlayerController({
      client:client,
      onStateChange:function(state){ renderStatus(panel,state); },
      onWaitingChange:function(waiting){
        if (!overlay && waiting) overlay = createWaitingOverlay();
        renderWaiting(overlay, waiting);
      }
    });
    window.CRIOS_RUNTIME_LIVE_ROOM_PLAYER_CONTROLLER = controller;
    controller.setGameStateVisibility(document.visibilityState !== 'hidden');
    controller.start(launch);

    document.addEventListener('visibilitychange', function(){
      controller.setGameStateVisibility(document.visibilityState !== 'hidden');
      if (document.visibilityState === 'visible') controller.refreshAfterForeground();
    });
    if (typeof window.addEventListener === 'function') window.addEventListener('focus', function(){ controller.refreshAfterForeground(); });
    return true;
  }

  window.CRIOS_RUNTIME_LIVE_ROOM_PLAYER = Object.freeze({
    version: VERSION,
    heartbeatIntervalMs: HEARTBEAT_INTERVAL_MS,
    contextKey: CONTEXT_KEY,
    foregroundRefreshMinIntervalMs: FOREGROUND_REFRESH_MIN_INTERVAL_MS,
    expiredMessage: EXPIRED_MESSAGE,
    waitingMessage: WAITING_MESSAGE,
    startPollIntervalMs: START_POLL_INTERVAL_MS,
    heartbeatPresenceSignalAfterMs: HEARTBEAT_PRESENCE_SIGNAL_AFTER_MS,
    heartbeatRetryDelayMs: HEARTBEAT_RETRY_DELAY_MS,
    realtimeSignalType: REALTIME_SIGNAL_TYPE,
    gameStateRealtimeSignalType: GAME_STATE_SIGNAL_TYPE,
    defaultRealtimeTransportFactory: defaultRealtimeTransportFactory,
    parseRoomLaunch: parseRoomLaunch,
    createPlayerController: createPlayerController,
    createStatusPanel: createStatusPanel,
    renderStatus: renderStatus,
    createWaitingOverlay: createWaitingOverlay,
    renderWaiting: renderWaiting,
    bootstrapUi: bootstrapUi
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrapUi);
  else bootstrapUi();
})();

;
/* ---- js/base/base-module-catalog.js ---- */
/* CRIOS Base Module Catalog — the places of the Antarctic base */
(function(){
  'use strict';

  // The "place" side of the game: modules of the base and suggested zones.
  // Exercises live apart (mission specs); Studio puts exercises in zones.
  // The first four modules match the four original missions, whose ids are
  // kept in legacyMissionId so old campaigns map to the same place.

  const VERSION = '1.0.0';

  function zone(zoneId, title) { return {zoneId: zoneId, title: title}; }
  function module(moduleId, title, subtitle, objective, legacyMissionId, zones) {
    return {moduleId: moduleId, title: title, subtitle: subtitle, objective: objective, legacyMissionId: legacyMissionId, suggestedZones: zones};
  }

  const MODULES = [
    module('energia', 'Centro de Energía', 'Calefacción', 'Recuperar la energía que calefacciona la base.', 'energy',
      [zone('energia.paneles', 'Paneles solares'), zone('energia.generador', 'Generador'), zone('energia.baterias', 'Sala de baterías')]),
    module('invernadero', 'Invernadero', 'Cultivos', 'Recuperar la superficie de cultivo de alimentos.', 'greenhouse',
      [zone('invernadero.vivero', 'Vivero'), zone('invernadero.estanque', 'Estanque'), zone('invernadero.semillas', 'Depósito de semillas')]),
    module('banco-hielo', 'Banco de Hielo', 'Muestras', 'Poner en marcha el banco de muestras de hielo.', 'ice',
      [zone('banco-hielo.superficie', 'Superficie'), zone('banco-hielo.perforacion', 'Perforación'), zone('banco-hielo.camara', 'Cámara de muestras')]),
    module('hangar', 'Hangar de Perforación', 'Perforación', 'Despejar el hangar para que el perforador pueda maniobrar.', 'hangar',
      [zone('hangar.pista', 'Pista'), zone('hangar.taller', 'Taller de motos de nieve'), zone('hangar.deposito', 'Depósito')]),
    module('comunicaciones', 'Comunicaciones', 'Contacto', 'Restablecer el contacto con el continente.', null,
      [zone('comunicaciones.antena', 'Antena'), zone('comunicaciones.radio', 'Sala de radio'), zone('comunicaciones.satelite', 'Satélite')]),
    module('enfermeria', 'Enfermería', 'Salud', 'Dejar lista la enfermería para atender a la dotación.', null,
      [zone('enfermeria.consultorio', 'Consultorio'), zone('enfermeria.farmacia', 'Farmacia'), zone('enfermeria.aislamiento', 'Aislamiento')]),
    module('laboratorio', 'Laboratorio', 'Ciencia', 'Reactivar los equipos de investigación.', null,
      [zone('laboratorio.mesadas', 'Mesadas'), zone('laboratorio.microscopia', 'Microscopía'), zone('laboratorio.archivo', 'Archivo de datos')]),
    module('meteorologia', 'Estación Meteorológica', 'Clima', 'Volver a pronosticar las tormentas.', null,
      [zone('meteorologia.torre', 'Torre'), zone('meteorologia.sensores', 'Sensores'), zone('meteorologia.pronostico', 'Sala de pronóstico')]),
    module('combustible', 'Depósito de Combustible', 'Reservas', 'Asegurar el combustible del invierno.', null,
      [zone('combustible.tanques', 'Tanques'), zone('combustible.bombeo', 'Bombeo'), zone('combustible.distribucion', 'Distribución')]),
    module('cocina', 'Cocina y Víveres', 'Alimentos', 'Organizar los víveres de la dotación.', null,
      [zone('cocina.camara-fria', 'Cámara fría'), zone('cocina.despensa', 'Despensa'), zone('cocina.comedor', 'Comedor')]),
    module('taller', 'Taller Mecánico', 'Mantenimiento', 'Reparar las máquinas de la base.', null,
      [zone('taller.herramientas', 'Herramientas'), zone('taller.repuestos', 'Repuestos'), zone('taller.pruebas', 'Banco de pruebas')]),
    module('dormitorios', 'Dormitorios', 'Descanso', 'Recuperar los dormitorios antes de la noche polar.', null,
      [zone('dormitorios.habitaciones', 'Habitaciones'), zone('dormitorios.calefaccion', 'Calefacción'), zone('dormitorios.lavanderia', 'Lavandería')])
  ];

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach((key) => freeze(value[key]));
    return Object.freeze(value);
  }

  const CATALOG = freeze(MODULES);

  function list() { return CATALOG; }

  function get(moduleId) {
    const found = CATALOG.find((item) => item.moduleId === moduleId);
    if (!found) {
      const error = new Error('Módulo desconocido: ' + moduleId);
      error.code = 'BASE_MODULE_NOT_FOUND';
      throw error;
    }
    return found;
  }

  function findByLegacyMissionId(missionId) {
    return CATALOG.find((item) => item.legacyMissionId === missionId) || null;
  }

  // Missions written for the new modules (js/base/base-module-missions.js).
  const STARTER_MISSIONS = Object.freeze({
    comunicaciones: 'comms', enfermeria: 'infirmary', laboratorio: 'lab', meteorologia: 'weather',
    combustible: 'fuel', cocina: 'kitchen', taller: 'workshop', dormitorios: 'dorms'
  });

  // The module a mission belongs to by default: the original four by their
  // legacy id, the new ones by their starter mission.
  function findByMissionId(missionId) {
    const legacy = findByLegacyMissionId(missionId);
    if (legacy) return legacy;
    const moduleId = Object.keys(STARTER_MISSIONS).find((id) => STARTER_MISSIONS[id] === missionId);
    return moduleId ? get(moduleId) : null;
  }

  window.CRIOS_BASE_MODULE_CATALOG = Object.freeze({VERSION, list, get, findByLegacyMissionId, findByMissionId, starterMissions: STARTER_MISSIONS});
})();

;
/* ---- js/runtime/live-room/runtime-live-room-identity.js ---- */
/* CRIOS — Estudiante en la sala: su nombre, su grupo y el módulo que le tocó */
(function(){
  'use strict';

  // After joining a room the student says who they are: they pick their name
  // from the class list the teacher opened, or type it the first time. Then the
  // badge shows their group and module once the teacher saves the groups.

  var VERSION = '1.0.0';
  var NAME_KEY = 'crios:player-name';
  var REFRESH_INTERVAL_MS = 8000;
  var PLAYER_WAIT_INTERVAL_MS = 1000;
  var MAX_NAME_LENGTH = 60;

  function text(value){ return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''; }
  function key(value){ return text(value).toLowerCase(); }
  function validName(value){
    var clean = text(value);
    return clean && clean.length <= MAX_NAME_LENGTH && !/[\u0000-\u001F\u007F<>]/.test(clean) ? clean : '';
  }

  function defaultNameStore(){
    var store = null;
    try { store = window.localStorage || null; } catch (ignore) { store = null; }
    return {
      get: function(){ try { return store ? text(store.getItem(NAME_KEY)) : ''; } catch (ignore) { return ''; } },
      set: function(value){ try { if (store) store.setItem(NAME_KEY, value); } catch (ignore) {} }
    };
  }

  // options: {groupsClient, participantId, catalog?, nameStore?, onChange?}
  function createIdentityController(options){
    var opts = options || {};
    var groupsClient = opts.groupsClient;
    var participantId = text(opts.participantId);
    var catalog = opts.catalog || null;
    var nameStore = opts.nameStore || defaultNameStore();
    var onChange = typeof opts.onChange === 'function' ? opts.onChange : function(){};
    if (!groupsClient || !participantId) throw new Error('groupsClient and participantId are required.');

    var state = {status: 'LOADING', name: '', suggestedName: nameStore.get(), classNames: [], availableNames: [], group: null, busy: false, error: ''};
    var last = '';
    var editing = false;
    var pending = [];
    function emit(patch){
      Object.assign(state, patch || {});
      var snapshot = JSON.stringify(state);
      if (snapshot !== last) { last = snapshot; onChange(getState()); }
      return getState();
    }
    function getState(){ return JSON.parse(JSON.stringify(state)); }

    function moduleTitle(moduleId){
      if (!moduleId) return '';
      try { return catalog ? catalog.get(moduleId).title : moduleId; } catch (ignore) { return moduleId; }
    }

    async function refresh(){
      var r = await groupsClient.getGroups();
      if (!r.success) return emit({error: state.status === 'LOADING' ? '' : state.error});
      var data = r.data || {};
      var names = data.names || {};
      var classNames = Array.isArray(data.classNames) ? data.classNames : [];
      var taken = {};
      Object.keys(names).forEach(function(id){ if (id !== participantId) taken[key(names[id])] = true; });
      var mine = names[participantId] || '';
      var groups = data.groups && Array.isArray(data.groups.groups) ? data.groups.groups : [];
      var found = groups.filter(function(g){ return g.participantIds.indexOf(participantId) >= 0; })[0] || null;
      var group = found ? {
        groupId: found.groupId,
        label: found.groupId.replace('grupo-', 'Grupo '),
        moduleId: found.moduleId || '',
        moduleTitle: moduleTitle(found.moduleId),
        members: found.participantIds.filter(function(id){ return id !== participantId; }).map(function(id){ return names[id] || ''; }).filter(Boolean),
        completedIds: (function(){
          var entry = data.progress && data.progress[found.groupId];
          return entry && entry.moduleId === (found.moduleId || '') && Array.isArray(entry.completedIds) ? entry.completedIds : [];
        })()
      } : null;
      if (group && pending.length) setTimeout(flushPending, 0);
      return emit({
        status: mine && !editing ? 'READY' : 'NEEDS_NAME',
        name: mine,
        classNames: classNames,
        availableNames: classNames.filter(function(n){ return !taken[key(n)]; }),
        group: group
      });
    }

    async function submitName(value){
      var name = validName(value);
      if (!name) return emit({error: 'Escribí tu nombre (hasta 60 letras, sin < ni >).'});
      if (state.busy) return getState();
      emit({busy: true, error: ''});
      var r = await groupsClient.setPlayerName(name);
      if (!r.success) return emit({busy: false, error: 'No se pudo guardar tu nombre. Probá de nuevo.'});
      nameStore.set(name);
      editing = false;
      emit({busy: false, name: name, suggestedName: name, status: 'READY'});
      return refresh();
    }

    // An exercise solved by this student counts for the whole group. Solved
    // before the teacher saved the groups, it waits until there is a group.
    async function flushPending(){
      if (!state.group || !pending.length) return getState();
      var items = pending.slice();
      pending = [];
      var failedItems = [];
      for (var i = 0; i < items.length; i += 1) {
        var r = await groupsClient.reportProgress(items[i]);
        if (!r.success && r.error && r.error.code !== 'INVALID_REQUEST') failedItems.push(items[i]);
      }
      pending = failedItems.concat(pending);
      return refresh();
    }

    function recordSolved(itemId){
      var id = text(itemId);
      if (!id) return false;
      if (pending.indexOf(id) < 0) pending.push(id);
      if (state.group) flushPending();
      return true;
    }

    function changeName(){ editing = true; return emit({status: 'NEEDS_NAME', error: ''}); }

    return Object.freeze({getState: getState, refresh: refresh, submitName: submitName, changeName: changeName, recordSolved: recordSolved, pendingCount: function(){ return pending.length; }});
  }

  // ---- DOM ----

  function el(tag, style, content){
    var node = document.createElement(tag);
    if (style) node.style.cssText = style;
    if (content !== undefined) node.textContent = content;
    return node;
  }
  var BUTTON = 'border:1px solid rgba(91,215,255,.7);border-radius:10px;background:#0b2b40;color:#eaf8ff;padding:10px 14px;font:700 15px system-ui,sans-serif;cursor:pointer;';

  function mount(controller){
    var card = el('div', 'position:fixed;inset:0;z-index:100001;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(2,12,20,.94);color:#eaf8ff;font:500 16px/1.4 system-ui,sans-serif;');
    card.id = 'runtimeLiveRoomNameCard';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Tu nombre');
    var badge = el('div', 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:100000;display:none;max-width:calc(100vw - 20px);padding:8px 14px;border:1px solid rgba(91,215,255,.7);border-radius:999px;background:rgba(4,23,36,.94);color:#dff8ff;font:700 14px/1.3 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);text-align:center;');
    badge.id = 'runtimeLiveRoomGroupBadge';
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    badge.style.cursor = 'pointer';
    badge.addEventListener('click', function(){ controller.changeName(); });
    document.body.appendChild(card);
    document.body.appendChild(badge);
    var typing = false;

    function renderCard(state){
      card.innerHTML = '';
      var box = el('div', 'width:min(480px,100%);display:flex;flex-direction:column;gap:12px;');
      box.appendChild(el('div', 'font:800 22px system-ui,sans-serif;', '¿Quién sos?'));
      var showList = state.availableNames.length && !typing;
      if (showList) {
        box.appendChild(el('div', 'opacity:.8;', 'Tocá tu nombre.'));
        var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;max-height:55vh;overflow:auto;');
        state.availableNames.forEach(function(name){
          var b = el('button', BUTTON, name);
          b.type = 'button';
          b.disabled = state.busy;
          b.addEventListener('click', function(){ controller.submitName(name); });
          grid.appendChild(b);
        });
        box.appendChild(grid);
        var other = el('button', BUTTON + 'background:transparent;', 'No estoy en la lista');
        other.type = 'button';
        other.addEventListener('click', function(){ typing = true; renderCard(controller.getState()); });
        box.appendChild(other);
      } else {
        box.appendChild(el('div', 'opacity:.8;', 'Escribí tu nombre y apellido, así el docente sabe quién sos.'));
        var input = el('input', 'padding:12px;border-radius:10px;border:1px solid rgba(91,215,255,.7);background:#071725;color:#eaf8ff;font:600 18px system-ui,sans-serif;');
        input.type = 'text';
        input.maxLength = MAX_NAME_LENGTH;
        input.autocomplete = 'name';
        input.value = state.suggestedName || '';
        input.setAttribute('aria-label', 'Tu nombre');
        var send = el('button', BUTTON, state.busy ? 'Guardando…' : 'Listo');
        send.type = 'button';
        send.disabled = state.busy;
        send.addEventListener('click', function(){ controller.submitName(input.value); });
        input.addEventListener('keydown', function(event){ if (event.key === 'Enter') controller.submitName(input.value); });
        box.appendChild(input);
        box.appendChild(send);
        if (state.availableNames.length) {
          var back = el('button', BUTTON + 'background:transparent;', 'Volver a la lista');
          back.type = 'button';
          back.addEventListener('click', function(){ typing = false; renderCard(controller.getState()); });
          box.appendChild(back);
        }
        setTimeout(function(){ try { input.focus(); } catch (ignore) {} }, 0);
      }
      if (state.error) box.appendChild(el('div', 'color:#ffb62e;font-weight:700;', state.error));
      card.appendChild(box);
    }

    function render(state){
      var needsName = state.status === 'NEEDS_NAME';
      card.style.display = needsName ? 'flex' : 'none';
      if (needsName) renderCard(state); else typing = false;
      if (state.status !== 'READY') { badge.style.display = 'none'; return; }
      var parts = [state.name];
      if (state.group) {
        parts.push(state.group.label);
        if (state.group.moduleTitle) parts.push('Módulo: ' + state.group.moduleTitle);
      } else {
        parts.push('esperando tu grupo');
      }
      badge.textContent = parts.join(' · ');
      badge.title = (state.group && state.group.members.length ? 'Con: ' + state.group.members.join(', ') + '. ' : '') + 'Tocá para cambiar tu nombre.';
      badge.style.display = 'block';
      badge.dataset.groupId = state.group ? state.group.groupId : '';
      badge.dataset.moduleId = state.group ? state.group.moduleId : '';
    }
    return render;
  }

  function bootstrap(){
    var live = window.CRIOS_LIVE_ROOM_BROWSER;
    if (!live || !live.client || typeof live.client.createGroupsClient !== 'function') return false;
    var playerApi = window.CRIOS_RUNTIME_LIVE_ROOM_PLAYER;
    var crios = window.CRIOS || null;
    if (!playerApi || !playerApi.parseRoomLaunch(window.location && window.location.search || '', crios && crios.runtimeLaunch).requested) return false;
    var started = false;
    var ticks = 0;
    // Waits for the join to finish; gives up after two minutes or on a final error.
    var waitTimer = setInterval(function(){
      ticks += 1;
      if (ticks > 120) { clearInterval(waitTimer); return; }
      var player = window.CRIOS_RUNTIME_LIVE_ROOM_PLAYER_CONTROLLER;
      if (!player || typeof player.getState !== 'function') return;
      var ps = player.getState();
      if (ps.status === 'INVALID' || ps.status === 'UNAVAILABLE' || ps.status === 'EXPIRED') { clearInterval(waitTimer); return; }
      if (started || ps.status !== 'ACTIVE' || !ps.participantId || !ps.room) return;
      started = true;
      clearInterval(waitTimer);
      var groupsClient = live.client.createGroupsClient({roomId: ps.room.roomId, participantId: ps.participantId});
      if (!groupsClient) return;
      var render = null;
      var controller = createIdentityController({
        groupsClient: groupsClient,
        participantId: ps.participantId,
        catalog: window.CRIOS_BASE_MODULE_CATALOG || null,
        onChange: function(state){
          if (render) render(state);
          try { document.dispatchEvent(new CustomEvent('crios-live-room-identity', {detail: state})); } catch (ignore) {}
        }
      });
      render = mount(controller);
      window.CRIOS_RUNTIME_LIVE_ROOM_IDENTITY_CONTROLLER = controller;
      controller.refresh();
      var refreshTimer = setInterval(function(){
        var now = player.getState();
        if (now.status === 'EXPIRED' || now.status === 'ERROR') { clearInterval(refreshTimer); return; }
        if (document.visibilityState !== 'hidden') controller.refresh();
      }, REFRESH_INTERVAL_MS);
    }, PLAYER_WAIT_INTERVAL_MS);
    return true;
  }

  window.CRIOS_RUNTIME_LIVE_ROOM_IDENTITY = Object.freeze({version: VERSION, nameKey: NAME_KEY, createIdentityController: createIdentityController, bootstrap: bootstrap});
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap); else bootstrap();
  }
})();

;
/* ---- js/runtime/live-room/runtime-live-room-module-view.js ---- */
/* CRIOS — En la partida en vivo, cada grupo ve su módulo y sus zonas */
(function(){
  'use strict';

  // Once the teacher saves the groups, a student's map shows only the missions
  // of their group's module. Missions of locked zones stay visible but closed,
  // and open as the group solves the zones they depend on. Progress is the
  // group's: what a teammate solves counts for everyone.

  var VERSION = '1.0.0';
  var MISSION_STATE = Object.freeze({HIDDEN: 'HIDDEN', LOCKED: 'LOCKED', OPEN: 'OPEN', COMPLETED: 'COMPLETED'});

  function resolveLayout(model, source){
    if (!model || !source || !Array.isArray(source.missionOrder) || !source.missionOrder.length) return null;
    try {
      if (source.baseLayout) return model.createBaseLayout(source.baseLayout, source.missionOrder);
      return model.createLegacyBaseLayout(source.missionOrder, source.titles || {});
    } catch (ignore) { return null; }
  }

  // Pure: what each mission of the campaign looks like for this group.
  // Returns null when there is nothing to restrict (no group or no module yet,
  // or a module that is not in this campaign).
  function computeView(model, layout, group, localCompletedIds){
    if (!model || !layout || !group || !group.moduleId) return null;
    var module = layout.modules.filter(function(m){ return m.moduleId === group.moduleId; })[0];
    if (!module) return null;
    var completed = (Array.isArray(group.completedIds) ? group.completedIds : []).slice();
    (Array.isArray(localCompletedIds) ? localCompletedIds : []).forEach(function(id){ if (completed.indexOf(id) < 0) completed.push(id); });
    var progress = model.computeModuleProgress(layout, module.moduleId, completed);
    var missions = {};
    layout.modules.forEach(function(m){ m.zones.forEach(function(z){ z.exerciseIds.forEach(function(id){ missions[id] = MISSION_STATE.HIDDEN; }); }); });
    module.zones.forEach(function(zone, index){
      var status = progress.zones[index].status;
      zone.exerciseIds.forEach(function(id){
        if (completed.indexOf(id) >= 0) missions[id] = MISSION_STATE.COMPLETED;
        else missions[id] = status === 'LOCKED' ? MISSION_STATE.LOCKED : MISSION_STATE.OPEN;
      });
    });
    return {
      moduleId: module.moduleId,
      moduleTitle: module.title,
      groupLabel: group.label || group.groupId,
      completed: progress.completed,
      zones: module.zones.map(function(zone, index){
        var z = progress.zones[index];
        return {zoneId: zone.zoneId, title: zone.title, status: z.status, solvedCount: z.solvedCount, exerciseCount: z.exerciseCount};
      }),
      missions: missions
    };
  }

  // ---- DOM ----

  var LOCK_STYLE_ID = 'crios-module-view-style';
  function ensureStyle(){
    if (document.getElementById(LOCK_STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = LOCK_STYLE_ID;
    style.textContent = '.module[data-zone-state="LOCKED"]{opacity:.45;filter:grayscale(.7);cursor:not-allowed}' +
      '.module[data-zone-state="LOCKED"]:hover{transform:none}' +
      '.module .crios-lock{display:block;margin-top:4px;font-size:.75rem;color:var(--warn,#ffb62e)}' +
      '#criosModuleView{margin:0 0 10px;padding:10px 12px;border:1px solid rgba(91,215,255,.45);border-radius:12px;background:rgba(4,23,36,.85);color:#dff8ff;font:600 13px/1.4 system-ui,sans-serif}' +
      '#criosModuleView strong{font-size:15px}' +
      '#criosModuleView ol{margin:6px 0 0;padding-left:18px}' +
      '#criosModuleView li[data-status="COMPLETED"]{color:#9affc6}' +
      '#criosModuleView li[data-status="LOCKED"]{opacity:.6}' +
      '#criosModuleView .crios-module-done{margin-top:6px;color:#9affc6;font-weight:800}';
    document.head.appendChild(style);
  }

  function applyView(view){
    var container = document.getElementById('missionMapModules');
    var panel = document.getElementById('criosModuleView');
    var finalBtn = document.getElementById('finalBtn');
    if (!view) {
      if (panel) panel.remove();
      if (container) Array.prototype.forEach.call(container.querySelectorAll('.module'), function(card){
        card.hidden = false; card.style.display = ''; card.disabled = false; delete card.dataset.zoneState;
        var lock = card.querySelector('.crios-lock'); if (lock) lock.remove();
      });
      if (finalBtn) { finalBtn.hidden = false; finalBtn.style.display = ''; }
      if (document.querySelectorAll) Array.prototype.forEach.call(document.querySelectorAll('[id^="mini-"]'), function(mini){ mini.hidden = false; mini.style.display = ''; });
      return;
    }
    ensureStyle();
    Object.keys(view.missions).forEach(function(id){
      var card = document.getElementById('card-' + id);
      var mini = document.getElementById('mini-' + id);
      var state = view.missions[id];
      // Inline display wins over the map's own .module rules.
      if (mini) { mini.hidden = state === MISSION_STATE.HIDDEN; mini.style.display = mini.hidden ? 'none' : ''; }
      if (!card) return;
      card.hidden = state === MISSION_STATE.HIDDEN;
      card.style.display = card.hidden ? 'none' : '';
      card.disabled = state === MISSION_STATE.LOCKED;
      card.dataset.zoneState = state;
      if (state === MISSION_STATE.COMPLETED) card.classList.add('done');
      var lock = card.querySelector('.crios-lock');
      if (state === MISSION_STATE.LOCKED && !lock) {
        lock = document.createElement('span');
        lock.className = 'crios-lock';
        lock.textContent = '🔒 Se abre al completar la zona anterior';
        card.appendChild(lock);
      } else if (state !== MISSION_STATE.LOCKED && lock) lock.remove();
    });
    // The final protocol is for the whole base; in groups each one finishes its module.
    if (finalBtn) { finalBtn.hidden = true; finalBtn.style.display = 'none'; }
    // In the side panel, above the mission list, so the map art stays clear.
    var anchor = document.getElementById('missionStatusList') || container;
    if (!panel && anchor && anchor.parentElement) {
      panel = document.createElement('div');
      panel.id = 'criosModuleView';
      panel.setAttribute('role', 'status');
      anchor.parentElement.insertBefore(panel, anchor);
    }
    if (!panel) return;
    panel.innerHTML = '';
    var title = document.createElement('strong');
    title.textContent = view.groupLabel + ' · Módulo: ' + view.moduleTitle;
    panel.appendChild(title);
    var list = document.createElement('ol');
    view.zones.forEach(function(z){
      var li = document.createElement('li');
      li.dataset.status = z.status;
      li.textContent = z.title + ' — ' + (z.status === 'COMPLETED' ? '✓ completa' : z.status === 'LOCKED' ? '🔒 bloqueada' : z.solvedCount + ' de ' + z.exerciseCount);
      list.appendChild(li);
    });
    panel.appendChild(list);
    if (view.completed) {
      var done = document.createElement('div');
      done.className = 'crios-module-done';
      done.textContent = '¡Tu grupo completó el módulo! Esperá las indicaciones del docente.';
      panel.appendChild(done);
    }
  }

  function bootstrap(){
    var model = window.CRIOS_BASE_LAYOUT_MODEL;
    if (!model || typeof document === 'undefined') return false;
    var group = null;
    var layout = null;
    var scheduled = false;

    function localCompleted(){
      var ids = [];
      var source = window.CRIOS_RUNTIME_BASE_SOURCE;
      if (!source) return ids;
      source.missionOrder.forEach(function(id){
        var card = document.getElementById('card-' + id);
        if (card && card.classList.contains('done') && card.dataset.zoneState !== MISSION_STATE.COMPLETED) ids.push(id);
      });
      return ids;
    }
    function apply(){
      scheduled = false;
      if (!layout) layout = resolveLayout(model, window.CRIOS_RUNTIME_BASE_SOURCE);
      var view = null;
      try { view = computeView(model, layout, group, localCompleted()); } catch (ignore) { view = null; }
      applyView(view);
    }
    function schedule(){ if (!scheduled) { scheduled = true; setTimeout(apply, 0); } }

    document.addEventListener('crios-live-room-identity', function(event){
      group = event && event.detail && event.detail.group || null;
      schedule();
    });
    document.addEventListener('crios-runtime-base-source', function(){ layout = null; schedule(); });
    var container = document.getElementById('missionMapModules');
    if (container && typeof MutationObserver === 'function') {
      new MutationObserver(function(records){
        // Only rebuilt cards matter; our own changes touch attributes, not the list.
        if (records.some(function(r){ return r.type === 'childList' && r.target === container; })) schedule();
      }).observe(container, {childList: true});
    }
    return true;
  }

  window.CRIOS_RUNTIME_LIVE_ROOM_MODULE_VIEW = Object.freeze({version: VERSION, MISSION_STATE: MISSION_STATE, resolveLayout: resolveLayout, computeView: computeView, applyView: applyView, bootstrap: bootstrap});
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap); else bootstrap();
  }
})();

/* CRIOS bundle runtime-live-room-player (sloppy), generado por tools/build-runtime-bundles.js. No editar a mano.
 * Primer archivo: js/runtime/live-room/runtime-live-room-game-state-coordinator.js */
