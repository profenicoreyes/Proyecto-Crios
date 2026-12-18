/* CRIOS LiveRoom Remote - transport client and ephemeral capability holder */
(function(){
  'use strict';

  var VERSION = '1.4.0';
  var ERROR_CODES = Object.freeze({
    CLIENT_UNAVAILABLE: 'LIVE_ROOM_CLIENT_UNAVAILABLE',
    TRANSPORT_FAILED: 'LIVE_ROOM_TRANSPORT_FAILED',
    HTTP_ERROR: 'LIVE_ROOM_HTTP_ERROR',
    RESPONSE_PARSE_FAILED: 'LIVE_ROOM_RESPONSE_PARSE_FAILED',
    CAPABILITY_GENERATION_UNAVAILABLE: 'CAPABILITY_GENERATION_UNAVAILABLE',
    CAPABILITY_STORAGE_UNAVAILABLE: 'CAPABILITY_STORAGE_UNAVAILABLE'
  });
  var STORE_PREFIX = 'crios-live-room-capability-v1:';

  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(clone);
    var copy = {}; Object.keys(value).forEach(function(key){ copy[key] = clone(value[key]); }); return copy;
  }
  function freeze(value) { if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value; Object.keys(value).forEach(function(key){ freeze(value[key]); }); return Object.freeze(value); }
  function frozen(value) { return freeze(clone(value)); }
  function text(value) { return typeof value === 'string' ? value.trim() : ''; }
  function errorPayload(code, message, retryable, metadata) { return frozen({code: String(code || ERROR_CODES.TRANSPORT_FAILED), message: String(message || code || 'LiveRoom transport failed.'), retryable: Boolean(retryable), metadata: metadata == null ? null : metadata}); }
  function result(success, requestId, data, error) { return frozen({success: Boolean(success), requestId: String(requestId || ''), data: success ? data : null, error: success ? null : error}); }
  function validEndpoint(value) { var endpoint = text(value); return endpoint && !/[\u0000-\u001F\u007F]/.test(endpoint) ? endpoint : ''; }

  function defaultRequestIdFactory(operation) {
    var suffix = '';
    if (window.crypto && typeof window.crypto.randomUUID === 'function') suffix = window.crypto.randomUUID();
    else suffix = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    return 'crios-live-room-' + String(operation || 'remote') + '-' + suffix;
  }

  function defaultCapabilityFactory() {
    if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') return '';
    var bytes = new Uint8Array(32); window.crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function(byte){ return byte.toString(16).padStart(2, '0'); }).join('');
  }

  function storageKey(roomId, participantId) { return STORE_PREFIX + encodeURIComponent(roomId) + ':' + encodeURIComponent(participantId); }

  function defaultCredentialStore() {
    var session = null;
    var persistent = null;
    try { session = window.sessionStorage || null; } catch (ignoreSession) { session = null; }
    try { persistent = window.localStorage || null; } catch (ignorePersistent) { persistent = null; }

    function read(store, key) {
      if (!store) return '';
      try { return text(store.getItem(key)); } catch (ignore) { return ''; }
    }
    function write(store, key, value) {
      if (!store) return false;
      try { store.setItem(key, value); return true; } catch (ignore) { return false; }
    }
    function remove(store, key) {
      if (!store) return false;
      try { store.removeItem(key); return true; } catch (ignore) { return false; }
    }

    return Object.freeze({
      get: function(roomId, participantId) {
        var key = storageKey(roomId, participantId);
        var value = read(session, key);
        if (value) return value;
        value = read(persistent, key);
        if (value && session) write(session, key, value);
        return value;
      },
      set: function(roomId, participantId, token) {
        return write(session, storageKey(roomId, participantId), token);
      },
      setPersistent: function(roomId, participantId, token) {
        var key = storageKey(roomId, participantId);
        var persisted = write(persistent, key, token);
        if (session) write(session, key, token);
        return persisted;
      },
      remove: function(roomId, participantId) {
        var key = storageKey(roomId, participantId);
        var a = remove(session, key);
        var b = remove(persistent, key);
        return a || b;
      }
    });
  }

  function createClient(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var contract = opts.contract || window.CRIOS_REMOTE_LIVE_ROOM_CONTRACT || null;
    var endpoint = validEndpoint(opts.endpoint);
    var fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : (typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
    var requestIdFactory = typeof opts.requestIdFactory === 'function' ? opts.requestIdFactory : defaultRequestIdFactory;
    var capabilityFactory = typeof opts.capabilityFactory === 'function' ? opts.capabilityFactory : defaultCapabilityFactory;
    var credentials = opts.credentialStore && typeof opts.credentialStore === 'object' ? opts.credentialStore : defaultCredentialStore();
    var gameStateContract = opts.gameStateContract || window.CRIOS_REMOTE_LIVE_ROOM_GAME_STATE_CONTRACT || null;
    var gameStateModel = opts.gameStateModel || window.CRIOS_LIVE_ROOM_GAME_STATE_MODEL || null;
    var gameStateClientFactory = opts.gameStateClientFactory || window.CRIOS_REMOTE_LIVE_ROOM_GAME_STATE_CLIENT || null;
    var groupsClientFactory = opts.groupsClientFactory || null;
    var timeoutMs = Number.isFinite(Number(opts.timeoutMs)) && Number(opts.timeoutMs) > 0 ? Math.floor(Number(opts.timeoutMs)) : 30000;

    function available() {
      return Boolean(contract && endpoint && fetchImpl &&
        typeof contract.createLiveRoomRequest === 'function' &&
        typeof contract.createJoinLiveRoomRequest === 'function' &&
        typeof contract.createHeartbeatLiveRoomRequest === 'function' &&
        typeof contract.createGetLiveRoomRequest === 'function' &&
        typeof contract.createGetLiveRoomRosterRequest === 'function' &&
        typeof contract.parseResponse === 'function');
    }

    function createRequestId(operation, supplied) {
      var explicit = text(supplied); if (explicit) return explicit;
      var generated = text(requestIdFactory(operation));
      if (!generated) throw new Error('requestIdFactory returned an empty id.');
      return generated;
    }

    function newCapability() {
      var generated = text(capabilityFactory());
      var limits = contract && contract.limits ? contract.limits : {MIN_CAPABILITY_LENGTH: 32, MAX_CAPABILITY_LENGTH: 256};
      if (!generated || generated.length < Number(limits.MIN_CAPABILITY_LENGTH || 32) || generated.length > Number(limits.MAX_CAPABILITY_LENGTH || 256)) return '';
      return generated;
    }

    function retryableFailure(response) {
      return Boolean(response && response.success !== true && response.error && response.error.retryable === true);
    }

    function normalizedRetryDelays(value) {
      if (!Array.isArray(value)) return [];
      return value.filter(function(item){ return Number.isFinite(Number(item)) && Number(item) >= 0; }).map(function(item){ return Math.floor(Number(item)); }).slice(0, 8);
    }

    function defaultSleep(ms) { return new Promise(function(resolve){ setTimeout(resolve, ms); }); }

    function clientUnavailable(requestId) { return result(false, requestId, null, errorPayload(ERROR_CODES.CLIENT_UNAVAILABLE, 'LiveRoom client is not configured.', false, null)); }

    async function fetchText(init) {
      var timer = null; var controller = null; var requestInit = Object.assign({}, init || {});
      if (typeof AbortController === 'function' && timeoutMs > 0) {
        controller = new AbortController(); requestInit.signal = controller.signal; timer = setTimeout(function(){ controller.abort(); }, timeoutMs);
      }
      try {
        var response = await fetchImpl(endpoint, requestInit);
        if (!response || typeof response.text !== 'function') return {ok:false,error:errorPayload(ERROR_CODES.TRANSPORT_FAILED,'LiveRoom fetch returned an invalid response object.',true,null)};
        var body = await response.text();
        if (response.ok === false) {
          var status = Number(response.status || 0);
          return {ok:false,error:errorPayload(ERROR_CODES.HTTP_ERROR,'LiveRoom endpoint returned HTTP ' + status + '.',status === 0 || status === 408 || status === 429 || status >= 500,{status:status})};
        }
        return {ok:true,text:body,error:null};
      } catch (error) {
        var aborted = Boolean(error && (error.name === 'AbortError' || error.code === 'ABORT_ERR'));
        return {ok:false,error:errorPayload(ERROR_CODES.TRANSPORT_FAILED,aborted ? 'LiveRoom request timed out.' : String(error && error.message || error || 'LiveRoom transport failed.'),true,{timeout:aborted})};
      } finally { if (timer !== null) clearTimeout(timer); }
    }

    function parseBody(body, request, requestId) {
      var raw;
      try { raw = JSON.parse(String(body || '')); }
      catch (error) { return result(false, requestId, null, errorPayload(ERROR_CODES.RESPONSE_PARSE_FAILED, 'LiveRoom response is not valid JSON.', true, null)); }
      var parsed = contract.parseResponse(raw, request);
      if (!parsed || parsed.accepted !== true || !parsed.response) {
        var rejected = parsed && parsed.error ? parsed.error : null;
        return result(false, requestId, null, errorPayload(rejected && rejected.code || ERROR_CODES.RESPONSE_PARSE_FAILED, rejected && rejected.message || 'LiveRoom response failed contract validation.', false, null));
      }
      if (!parsed.response.success) return result(false, requestId, null, errorPayload(parsed.response.error.code, parsed.response.error.message, parsed.response.error.retryable, null));
      return result(true, requestId, parsed.response.data, null);
    }

    async function execute(request) {
      var requestId = request && request.requestId ? request.requestId : '';
      if (!available()) return clientUnavailable(requestId);
      var transport = await fetchText({method:'POST',credentials:'omit',cache:'no-store',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({liveRoomRequest:request})});
      if (!transport.ok) return result(false, requestId, null, transport.error);
      return parseBody(transport.text, request, requestId);
    }

    // Resends the identical request on retryable failures when the caller opts in with
    // call.retryDelaysMs; without it a single attempt is made, as before.
    async function executeWithRetry(request, call) {
      var retryDelays = normalizedRetryDelays(call.retryDelaysMs);
      var sleepImpl = typeof call.sleepImpl === 'function' ? call.sleepImpl : defaultSleep;
      var cancelled = typeof call.isCancelled === 'function' ? call.isCancelled : function(){ return false; };
      var response = await execute(request);
      for (var attempt = 0; attempt < retryDelays.length && retryableFailure(response); attempt += 1) {
        if (cancelled()) return response;
        try { await sleepImpl(retryDelays[attempt]); } catch (ignoreSleep) {}
        if (cancelled()) return response;
        response = await execute(request);
      }
      return response;
    }

    async function createLiveRoom(campaignId, publicationId, participantId, callOptions) {
      var call = callOptions && typeof callOptions === 'object' ? callOptions : {}; var requestId;
      try { requestId = createRequestId('create', call.requestId); } catch (error) { return clientUnavailable(''); }
      if (!available()) return clientUnavailable(requestId);
      var capability = newCapability();
      if (!capability) return result(false, requestId, null, errorPayload(ERROR_CODES.CAPABILITY_GENERATION_UNAVAILABLE, 'Secure LiveRoom capability generation is unavailable.', false, null));
      var request;
      try { request = contract.createLiveRoomRequest({campaignId:campaignId,publicationId:publicationId,participantId:participantId,capabilityToken:capability}, requestId); }
      catch (errorRequest) { return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null)); }
      // Reintentar es seguro: es el mismo pedido (mismo requestId y misma credencial) y el
      // servidor devuelve la sala ya creada en vez de crear otra.
      var response = await executeWithRetry(request, call);
      if (!response.success) return response;
      var roomId = response.data && response.data.room ? response.data.room.roomId : '';
      var persistHostCapability = credentials && typeof credentials.setPersistent === 'function'
        ? credentials.setPersistent.bind(credentials)
        : (credentials && typeof credentials.set === 'function' ? credentials.set.bind(credentials) : null);
      if (!roomId || !persistHostCapability || persistHostCapability(roomId, participantId, capability) !== true) {
        return result(false, requestId, null, errorPayload(ERROR_CODES.CAPABILITY_STORAGE_UNAVAILABLE, 'LiveRoom host capability could not be persisted in this browser.', false, {roomCreated:true, roomId:roomId || null}));
      }
      return response;
    }

    async function joinLiveRoom(roomId, participantId, callOptions) {
      var call = callOptions && typeof callOptions === 'object' ? callOptions : {}; var requestId;
      try { requestId = createRequestId('join', call.requestId); } catch (error) { return clientUnavailable(''); }
      if (!available()) return clientUnavailable(requestId);
      var capability = newCapability();
      if (!capability) return result(false, requestId, null, errorPayload(ERROR_CODES.CAPABILITY_GENERATION_UNAVAILABLE, 'Secure LiveRoom capability generation is unavailable.', false, null));
      var request;
      try { request = contract.createJoinLiveRoomRequest({roomId:roomId,participantId:participantId,capabilityToken:capability}, requestId); }
      catch (errorRequest) { return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null)); }
      // Optional retry resends the exact same request (same requestId, participantId and
      // capability). The backend replays an already-processed requestId with its stored
      // response, so a retry after a lost response cannot register a second presence.
      var response = await executeWithRetry(request, call);
      if (!response.success) return response;
      if (!credentials || typeof credentials.set !== 'function' || credentials.set(roomId, participantId, capability) !== true) {
        return result(false, requestId, null, errorPayload(ERROR_CODES.CAPABILITY_STORAGE_UNAVAILABLE, 'LiveRoom capability could not be stored for this browser session.', false, {joined:true, roomId:roomId}));
      }
      return response;
    }

    async function heartbeatLiveRoom(roomId, participantId, callOptions) {
      var call = callOptions && typeof callOptions === 'object' ? callOptions : {}; var requestId;
      try { requestId = createRequestId('heartbeat', call.requestId); } catch (error) { return clientUnavailable(''); }
      if (!available()) return clientUnavailable(requestId);
      var capability = credentials && typeof credentials.get === 'function' ? text(credentials.get(roomId, participantId)) : '';
      if (!capability) return result(false, requestId, null, errorPayload(ERROR_CODES.CAPABILITY_STORAGE_UNAVAILABLE, 'LiveRoom capability is unavailable in this browser.', false, null));
      var request;
      try { request = contract.createHeartbeatLiveRoomRequest({roomId:roomId,participantId:participantId,capabilityToken:capability}, requestId); }
      catch (errorRequest) { return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null)); }
      return execute(request);
    }

    async function getLiveRoom(roomId, callOptions) {
      var call = callOptions && typeof callOptions === 'object' ? callOptions : {}; var requestId;
      try { requestId = createRequestId('get', call.requestId); } catch (error) { return clientUnavailable(''); }
      if (!available()) return clientUnavailable(requestId);
      var request;
      try { request = contract.createGetLiveRoomRequest(roomId, requestId); }
      catch (errorRequest) { return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null)); }
      return executeWithRetry(request, call);
    }

    async function getLiveRoomRoster(roomId, participantId, callOptions) {
      var call = callOptions && typeof callOptions === 'object' ? callOptions : {}; var requestId;
      try { requestId = createRequestId('roster', call.requestId); } catch (error) { return clientUnavailable(''); }
      if (!available()) return clientUnavailable(requestId);
      var capability = credentials && typeof credentials.get === 'function' ? text(credentials.get(roomId, participantId)) : '';
      if (!capability) return result(false, requestId, null, errorPayload(ERROR_CODES.CAPABILITY_STORAGE_UNAVAILABLE, 'LiveRoom capability is unavailable in this browser.', false, null));
      var request;
      try { request = contract.createGetLiveRoomRosterRequest({roomId:roomId,participantId:participantId,capabilityToken:capability}, requestId); }
      catch (errorRequest) { return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null)); }
      return execute(request);
    }

    // Sala de espera. Si el contrato cargado es anterior y no trae estos builders, se responde
    // UNSUPPORTED_OPERATION y quien llama sigue de largo como antes (el juego no se bloquea).
    function unsupported(requestId) { return result(false, requestId, null, errorPayload('UNSUPPORTED_OPERATION', 'LiveRoom waiting room is unsupported.', false, null)); }

    async function startLiveRoom(roomId, participantId, callOptions) {
      var call = callOptions && typeof callOptions === 'object' ? callOptions : {}; var requestId;
      try { requestId = createRequestId('start', call.requestId); } catch (error) { return clientUnavailable(''); }
      if (!available()) return clientUnavailable(requestId);
      if (typeof contract.createStartLiveRoomRequest !== 'function') return unsupported(requestId);
      var capability = credentials && typeof credentials.get === 'function' ? text(credentials.get(roomId, participantId)) : '';
      if (!capability) return result(false, requestId, null, errorPayload(ERROR_CODES.CAPABILITY_STORAGE_UNAVAILABLE, 'LiveRoom capability is unavailable in this browser.', false, null));
      var request;
      try { request = contract.createStartLiveRoomRequest({roomId:roomId,participantId:participantId,capabilityToken:capability}, requestId); }
      catch (errorRequest) { return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null)); }
      // Reintentar es seguro: el servidor repite la respuesta guardada para el mismo requestId.
      return executeWithRetry(request, call);
    }

    async function getLiveRoomStart(roomId, callOptions) {
      var call = callOptions && typeof callOptions === 'object' ? callOptions : {}; var requestId;
      try { requestId = createRequestId('start-status', call.requestId); } catch (error) { return clientUnavailable(''); }
      if (!available()) return clientUnavailable(requestId);
      if (typeof contract.createGetLiveRoomStartRequest !== 'function') return unsupported(requestId);
      var request;
      try { request = contract.createGetLiveRoomStartRequest(roomId, requestId); }
      catch (errorRequest) { return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null)); }
      return executeWithRetry(request, call);
    }

    function forgetCapability(roomId, participantId) {
      return Boolean(credentials && typeof credentials.remove === 'function' && credentials.remove(roomId, participantId));
    }

    function createGameStateClient(context) {
      if (!gameStateContract || !gameStateModel || !gameStateClientFactory ||
          typeof gameStateClientFactory.createClient !== 'function') return null;
      try {
        return gameStateClientFactory.createClient({
          context: context,
          contract: gameStateContract,
          model: gameStateModel,
          endpoint: endpoint,
          fetchImpl: fetchImpl,
          credentialStore: credentials,
          timeoutMs: timeoutMs
        });
      } catch (ignore) {
        return null;
      }
    }

    // Optional: names and groups inside a room (LiveRoomGroupsBackend.gs).
    // context: {roomId, participantId}. Returns null when the module is absent.
    function createGroupsClient(context) {
      var factory = groupsClientFactory || window.CRIOS_REMOTE_LIVE_ROOM_GROUPS_CLIENT || null;
      if (!factory || typeof factory.createClient !== 'function' || !endpoint || !fetchImpl) return null;
      try {
        return factory.createClient({
          endpoint: endpoint,
          fetchImpl: fetchImpl,
          credentialStore: credentials,
          roomId: context && context.roomId,
          participantId: context && context.participantId,
          timeoutMs: timeoutMs
        });
      } catch (ignore) {
        return null;
      }
    }

    return Object.freeze({
      version: VERSION,
      available: available,
      createLiveRoom: createLiveRoom,
      joinLiveRoom: joinLiveRoom,
      heartbeatLiveRoom: heartbeatLiveRoom,
      getLiveRoom: getLiveRoom,
      getLiveRoomRoster: getLiveRoomRoster,
      startLiveRoom: startLiveRoom,
      getLiveRoomStart: getLiveRoomStart,
      createGameStateClient: createGameStateClient,
      createGroupsClient: createGroupsClient,
      forgetCapability: forgetCapability
    });
  }

  window.CRIOS_REMOTE_LIVE_ROOM_CLIENT = Object.freeze({version: VERSION, errorCodes: ERROR_CODES, createClient: createClient});
})();
