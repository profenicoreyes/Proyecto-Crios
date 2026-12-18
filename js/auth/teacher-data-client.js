/* CRIOS Teacher Data — client for the teacher's saved campaigns, classes and games */
(function(){
  'use strict';

  // Talks to TeacherBackend.gs through the same Apps Script endpoint as
  // publications and live rooms. Every request carries the teacher's ID token;
  // the server checks it with Google and only returns that teacher's data.

  var VERSION = '1.0.0';
  var PROTOCOL_VERSION = '1.0';
  var KINDS = Object.freeze({CAMPAIGN: 'campaign', CLASS: 'class', GAME: 'game'});
  var RETRY_DELAYS_MS = Object.freeze([1000, 2000, 4000]);

  function clientError(code, message, retryable, data){
    var error = new Error(message);
    error.code = code;
    error.retryable = Boolean(retryable);
    if (data) error.data = data;
    return error;
  }

  function newRequestId(){
    var random = Math.random().toString(36).slice(2, 10);
    return 'teacher-' + Date.now().toString(36) + '-' + random;
  }

  // options: {endpoint, session (createTeacherAuth result), fetchImpl?, sleep?}
  function createTeacherDataClient(options){
    var opts = options && typeof options === 'object' ? options : {};
    var endpoint = typeof opts.endpoint === 'string' ? opts.endpoint.trim() : '';
    var session = opts.session;
    var fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : (typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
    var sleep = typeof opts.sleep === 'function' ? opts.sleep : function(ms){ return new Promise(function(resolve){ setTimeout(resolve, ms); }); };
    if (!endpoint || !session || typeof session.getIdToken !== 'function' || !fetchImpl) throw new Error('endpoint, session and fetch are required.');

    async function send(operation, payload, requestId, forceRefresh){
      var idToken = await session.getIdToken(forceRefresh);
      if (!idToken) throw clientError('AUTH_REQUIRED', 'Iniciá sesión para guardar tus datos.', false);
      var request = {protocolVersion: PROTOCOL_VERSION, operation: operation, requestId: requestId, idToken: idToken, payload: payload || {}};
      var response;
      try {
        response = await fetchImpl(endpoint, {method: 'POST', redirect: 'follow', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({teacherRequest: request})});
      } catch (transport) {
        throw clientError('TRANSPORT_FAILED', 'No se pudo conectar con el servidor.', true);
      }
      var body;
      try { body = JSON.parse(await response.text()); } catch (parse) { throw clientError('INVALID_RESPONSE', 'El servidor respondió algo inesperado.', true); }
      if (!body || body.requestId !== requestId || body.operation !== operation) throw clientError('INVALID_RESPONSE', 'La respuesta no corresponde al pedido.', true);
      if (body.success) return body.data;
      var error = body.error || {};
      throw clientError(error.code || 'SERVER_ERROR', error.message || 'Error del servidor.', error.retryable, error.data);
    }

    // Retries transient failures with the same requestId; refreshes the
    // token once when the server says it expired.
    async function request(operation, payload){
      var requestId = newRequestId();
      var refreshed = false;
      for (var attempt = 0; ; attempt += 1) {
        try {
          return await send(operation, payload, requestId, false);
        } catch (error) {
          if (error.code === 'AUTH_INVALID' && !refreshed) {
            refreshed = true;
            try { return await send(operation, payload, requestId, true); } catch (again) { error = again; }
          }
          if (!error.retryable || attempt >= RETRY_DELAYS_MS.length) throw error;
          await sleep(RETRY_DELAYS_MS[attempt]);
        }
      }
    }

    return Object.freeze({
      whoami: function(){ return request('whoami', {}); },
      list: function(kind){ return request('listItems', {kind: kind}).then(function(data){ return data.items; }); },
      get: function(kind, itemId){ return request('getItem', {kind: kind, itemId: itemId}); },
      save: function(kind, item){
        // The client names new items, so a retried save never creates a duplicate.
        var payload = {kind: kind, itemId: item.itemId || kind + '-' + newRequestId().slice(8), title: item.title, data: item.data};
        if (item.expectedUpdatedAt) payload.expectedUpdatedAt = item.expectedUpdatedAt;
        return request('saveItem', payload);
      },
      remove: function(kind, itemId){ return request('deleteItem', {kind: kind, itemId: itemId}); }
    });
  }

  window.CRIOS_TEACHER_DATA = Object.freeze({VERSION: VERSION, KINDS: KINDS, createTeacherDataClient: createTeacherDataClient});
})();
