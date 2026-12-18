/* CRIOS LiveRoom — groups client (names, groups and modules inside a room) */
(function(){
  'use strict';

  // Uses the same endpoint, transport and stored capability as the LiveRoom
  // client. Operations live in LiveRoomGroupsBackend.gs.

  var VERSION = '1.0.0';
  var PROTOCOL_VERSION = '1.0';
  var OPERATIONS = Object.freeze({SET_NAME: 'setLiveRoomPlayerName', SET_GROUPS: 'setLiveRoomGroups', GET_GROUPS: 'getLiveRoomGroups', SET_CLASS: 'setLiveRoomClassList', REPORT_PROGRESS: 'reportLiveRoomGroupProgress'});
  var RETRY_DELAYS_MS = Object.freeze([1000, 2000, 4000]);

  function text(value){ return typeof value === 'string' ? value.trim() : ''; }
  function failure(code, message, retryable){ return Object.freeze({success: false, data: null, error: Object.freeze({code: code, message: message, retryable: Boolean(retryable)})}); }
  function defaultRequestId(operation){
    var random = Math.random().toString(36).slice(2, 12);
    return 'lr-groups-' + operation + '-' + Date.now().toString(36) + '-' + random;
  }

  // options: {endpoint, fetchImpl, credentialStore, roomId, participantId, sleep?, requestIdFactory?, timeoutMs?}
  function createClient(options){
    var opts = options && typeof options === 'object' ? options : {};
    var endpoint = text(opts.endpoint);
    var fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : null;
    var credentials = opts.credentialStore;
    var roomId = text(opts.roomId);
    var participantId = text(opts.participantId);
    var sleep = typeof opts.sleep === 'function' ? opts.sleep : function(ms){ return new Promise(function(resolve){ setTimeout(resolve, ms); }); };
    var requestIdFactory = typeof opts.requestIdFactory === 'function' ? opts.requestIdFactory : defaultRequestId;
    var timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 30000;
    if (!endpoint || !fetchImpl || !credentials || typeof credentials.get !== 'function' || !roomId || !participantId) {
      throw new Error('endpoint, fetchImpl, credentialStore, roomId and participantId are required.');
    }

    function capability(){ return text(credentials.get(roomId, participantId)); }

    async function once(request){
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = controller ? setTimeout(function(){ controller.abort(); }, timeoutMs) : null;
      try {
        var response = await fetchImpl(endpoint, {method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: controller ? controller.signal : undefined, headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({liveRoomRequest: request})});
        var body = JSON.parse(await response.text());
        if (!body || body.requestId !== request.requestId || body.operation !== request.operation || typeof body.success !== 'boolean') return failure('RESPONSE_INVALID', 'La respuesta no corresponde al pedido.', true);
        if (body.success) return Object.freeze({success: true, data: body.data, error: null});
        var error = body.error || {};
        return failure(error.code || 'SERVER_ERROR', error.message || 'Error del servidor.', error.retryable);
      } catch (error) {
        return failure('TRANSPORT_FAILED', 'No se pudo conectar con el servidor.', true);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    // Retrying is safe: writes reuse the requestId and the server replays its answer.
    async function send(operation, extra, retry){
      var token = capability();
      if (!token) return failure('CAPABILITY_STORAGE_UNAVAILABLE', 'Este navegador no tiene la credencial de la sala.', false);
      var payload = Object.assign({roomId: roomId, participantId: participantId, capabilityToken: token}, extra || {});
      var request = {protocolVersion: PROTOCOL_VERSION, operation: operation, requestId: requestIdFactory(operation), payload: payload};
      var result = await once(request);
      for (var attempt = 0; retry && attempt < RETRY_DELAYS_MS.length && !result.success && result.error.retryable; attempt += 1) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        result = await once(request);
      }
      return result;
    }

    return Object.freeze({
      version: VERSION,
      setPlayerName: function(displayName){ return send(OPERATIONS.SET_NAME, {displayName: String(displayName || '').replace(/\s+/g, ' ').trim().slice(0, 60)}, true); },
      setGroups: function(groups, expectedRevision){ return send(OPERATIONS.SET_GROUPS, {groups: groups, expectedRevision: expectedRevision}, true); },
      setClassList: function(names){ return send(OPERATIONS.SET_CLASS, {names: Array.isArray(names) ? names : []}, true); },
      reportProgress: function(itemId){ return send(OPERATIONS.REPORT_PROGRESS, {itemId: text(itemId)}, true); },
      getGroups: function(){ return send(OPERATIONS.GET_GROUPS, {}, false); }
    });
  }

  window.CRIOS_REMOTE_LIVE_ROOM_GROUPS_CLIENT = Object.freeze({version: VERSION, operations: OPERATIONS, createClient: createClient});
})();
