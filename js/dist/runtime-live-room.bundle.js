/* CRIOS Live Room — pure lifecycle boundary */
(function(){
  'use strict';

  const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
  const LIVE_ROOM_STATUSES = Object.freeze(['active', 'expired']);
  const PRESENCE_ROLES = Object.freeze(['host', 'player']);
  const EXPIRED_MESSAGE = 'Esta sesión finalizó por inactividad.';

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  }

  function exactKeys(value, expected, label) {
    if (!isPlainObject(value)) throw new Error(label + ' debe ser un objeto plano.');
    const actual = Object.keys(value).sort();
    const wanted = expected.slice().sort();
    if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
      throw new Error(label + ' contiene una forma no permitida.');
    }
  }

  function normalizedId(value, label) {
    if (typeof value !== 'string') throw new Error(label + ' debe ser texto.');
    const clean = value.trim();
    if (!clean || clean.length > 160 || /[\u0000-\u001F\u007F]/.test(clean)) {
      throw new Error(label + ' inválido.');
    }
    return clean;
  }

  function canonicalIso(value, label) {
    if (typeof value !== 'string' || value.trim() !== value || !value) {
      throw new Error(label + ' debe ser una fecha ISO canónica.');
    }
    const time = Date.parse(value);
    if (!Number.isFinite(time) || new Date(time).toISOString() !== value) {
      throw new Error(label + ' debe ser una fecha ISO canónica.');
    }
    return value;
  }

  function milliseconds(value) {
    return Date.parse(value);
  }

  function addIdleTimeout(iso) {
    return new Date(milliseconds(iso) + IDLE_TIMEOUT_MS).toISOString();
  }

  function validateRoom(room) {
    exactKeys(room, [
      'roomId',
      'campaignId',
      'publicationId',
      'createdAt',
      'lastActivityAt',
      'expiresAt',
      'status'
    ], 'LiveRoom');

    normalizedId(room.roomId, 'roomId');
    normalizedId(room.campaignId, 'campaignId');
    normalizedId(room.publicationId, 'publicationId');
    canonicalIso(room.createdAt, 'createdAt');
    canonicalIso(room.lastActivityAt, 'lastActivityAt');
    canonicalIso(room.expiresAt, 'expiresAt');

    if (!LIVE_ROOM_STATUSES.includes(room.status)) {
      throw new Error('LiveRoom.status no permitido.');
    }

    if (milliseconds(room.lastActivityAt) < milliseconds(room.createdAt)) {
      throw new Error('lastActivityAt no puede ser anterior a createdAt.');
    }

    if (room.expiresAt !== addIdleTimeout(room.lastActivityAt)) {
      throw new Error('expiresAt debe derivarse exactamente de lastActivityAt.');
    }

    return room;
  }

  function createRoom(input) {
    exactKeys(input, ['roomId', 'campaignId', 'publicationId', 'createdAt'], 'LiveRoomCreateInput');

    const createdAt = canonicalIso(input.createdAt, 'createdAt');
    const room = {
      roomId: normalizedId(input.roomId, 'roomId'),
      campaignId: normalizedId(input.campaignId, 'campaignId'),
      publicationId: normalizedId(input.publicationId, 'publicationId'),
      createdAt,
      lastActivityAt: createdAt,
      expiresAt: addIdleTimeout(createdAt),
      status: 'active'
    };

    validateRoom(room);
    return Object.freeze(room);
  }

  function validatePresence(presence) {
    exactKeys(presence, [
      'roomId',
      'participantId',
      'role',
      'joinedAt',
      'lastSeenAt'
    ], 'LiveRoomPresence');

    normalizedId(presence.roomId, 'roomId');
    normalizedId(presence.participantId, 'participantId');
    canonicalIso(presence.joinedAt, 'joinedAt');
    canonicalIso(presence.lastSeenAt, 'lastSeenAt');

    if (!PRESENCE_ROLES.includes(presence.role)) {
      throw new Error('role no permitido.');
    }

    if (milliseconds(presence.lastSeenAt) < milliseconds(presence.joinedAt)) {
      throw new Error('lastSeenAt no puede ser anterior a joinedAt.');
    }

    return presence;
  }

  function createPresence(input) {
    exactKeys(input, ['roomId', 'participantId', 'role', 'joinedAt'], 'LiveRoomPresenceCreateInput');

    const joinedAt = canonicalIso(input.joinedAt, 'joinedAt');
    const presence = {
      roomId: normalizedId(input.roomId, 'roomId'),
      participantId: normalizedId(input.participantId, 'participantId'),
      role: input.role,
      joinedAt,
      lastSeenAt: joinedAt
    };

    validatePresence(presence);
    return Object.freeze(presence);
  }

  function touchPresence(presence, seenAt) {
    validatePresence(presence);
    const nextSeenAt = canonicalIso(seenAt, 'seenAt');

    if (milliseconds(nextSeenAt) < milliseconds(presence.lastSeenAt)) {
      throw new Error('seenAt no puede retroceder.');
    }

    return Object.freeze({
      roomId: presence.roomId,
      participantId: presence.participantId,
      role: presence.role,
      joinedAt: presence.joinedAt,
      lastSeenAt: nextSeenAt
    });
  }

  function touchRoom(room, activityAt) {
    validateRoom(room);
    if (room.status !== 'active') throw new Error('No se puede reactivar una LiveRoom expirada.');

    const nextActivityAt = canonicalIso(activityAt, 'activityAt');
    if (milliseconds(nextActivityAt) < milliseconds(room.lastActivityAt)) {
      throw new Error('activityAt no puede retroceder.');
    }

    return Object.freeze({
      roomId: room.roomId,
      campaignId: room.campaignId,
      publicationId: room.publicationId,
      createdAt: room.createdAt,
      lastActivityAt: nextActivityAt,
      expiresAt: addIdleTimeout(nextActivityAt),
      status: 'active'
    });
  }

  function isExpired(room, now) {
    validateRoom(room);
    const current = canonicalIso(now, 'now');
    if (room.status === 'expired') return true;
    return milliseconds(current) > milliseconds(room.expiresAt);
  }

  function expireRoom(room, now) {
    validateRoom(room);
    const current = canonicalIso(now, 'now');

    if (!isExpired(room, current)) {
      throw new Error('La LiveRoom todavía no superó el límite de inactividad.');
    }

    if (room.status === 'expired') return room;

    return Object.freeze({
      roomId: room.roomId,
      campaignId: room.campaignId,
      publicationId: room.publicationId,
      createdAt: room.createdAt,
      lastActivityAt: room.lastActivityAt,
      expiresAt: room.expiresAt,
      status: 'expired'
    });
  }

  window.CRIOS_LIVE_ROOM_MODEL = Object.freeze({
    IDLE_TIMEOUT_MS,
    LIVE_ROOM_STATUSES,
    PRESENCE_ROLES,
    EXPIRED_MESSAGE,
    createRoom,
    validateRoom,
    createPresence,
    validatePresence,
    touchPresence,
    touchRoom,
    isExpired,
    expireRoom
  });
})();

;
/* ---- js/live-room/live-room-game-state-model.js ---- */
/* CRIOS LiveRoom Game State — pure cooperative progress model */
(function(){
  'use strict';

  const VERSION = '1.0.0';
  const SCHEMA_VERSION = '1.0';
  const MAX_ID_LENGTH = 160;
  const MAX_PUBLICATION_ID_LENGTH = 200;
  const STATE_KEYS = Object.freeze([
    'schemaVersion',
    'roomId',
    'campaignId',
    'publicationId',
    'revision',
    'completedMissionIds',
    'updatedAt'
  ]);

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  }

  function exactKeys(value, expected, label) {
    if (!isPlainObject(value)) throw new Error(label + ' debe ser un objeto plano.');
    const actual = Object.keys(value).sort();
    const wanted = expected.slice().sort();
    if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
      throw new Error(label + ' contiene una forma no permitida.');
    }
  }

  function normalizedId(value, label, maxLength) {
    if (typeof value !== 'string') throw new Error(label + ' debe ser texto.');
    const clean = value.trim();
    if (!clean || clean !== value || clean.length > maxLength || /[\u0000-\u001F\u007F]/.test(clean)) {
      throw new Error(label + ' inválido o no normalizado.');
    }
    return clean;
  }

  function canonicalIso(value, label) {
    if (typeof value !== 'string' || !value || value.trim() !== value) {
      throw new Error(label + ' debe ser una fecha ISO canónica.');
    }
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
      throw new Error(label + ' debe ser una fecha ISO canónica.');
    }
    return value;
  }

  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(clone);
    const copy = {};
    Object.keys(value).forEach((key) => { copy[key] = clone(value[key]); });
    return copy;
  }

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach((key) => { freeze(value[key]); });
    return Object.freeze(value);
  }

  function frozenCopy(value) {
    return freeze(clone(value));
  }

  function validateMissionOrder(missionOrder) {
    if (!Array.isArray(missionOrder)) throw new Error('missionOrder debe ser un arreglo.');
    const seen = new Set();
    missionOrder.forEach((missionId, index) => {
      const normalized = normalizedId(missionId, 'missionOrder[' + index + ']', MAX_ID_LENGTH);
      if (seen.has(normalized)) throw new Error('missionOrder no admite IDs duplicados.');
      seen.add(normalized);
    });
    return missionOrder;
  }

  function missionPositions(missionOrder) {
    validateMissionOrder(missionOrder);
    const positions = new Map();
    missionOrder.forEach((missionId, index) => { positions.set(missionId, index); });
    return positions;
  }

  function validateCompletedMissionIds(completedMissionIds, missionOrder) {
    if (!Array.isArray(completedMissionIds)) throw new Error('completedMissionIds debe ser un arreglo.');
    const positions = missionPositions(missionOrder);
    const seen = new Set();
    let previousPosition = -1;
    completedMissionIds.forEach((missionId, index) => {
      const normalized = normalizedId(missionId, 'completedMissionIds[' + index + ']', MAX_ID_LENGTH);
      if (seen.has(normalized)) throw new Error('completedMissionIds no admite IDs duplicados.');
      if (!positions.has(normalized)) throw new Error('completedMissionIds contiene una misión ajena a la publicación.');
      const position = positions.get(normalized);
      if (position <= previousPosition) throw new Error('completedMissionIds no respeta el orden canónico de missionOrder.');
      seen.add(normalized);
      previousPosition = position;
    });
    return completedMissionIds;
  }

  function validateGameState(gameState, missionOrder) {
    exactKeys(gameState, STATE_KEYS, 'LiveRoomGameState');
    if (gameState.schemaVersion !== SCHEMA_VERSION) throw new Error('schemaVersion de LiveRoomGameState no soportada.');
    normalizedId(gameState.roomId, 'roomId', MAX_ID_LENGTH);
    normalizedId(gameState.campaignId, 'campaignId', MAX_ID_LENGTH);
    normalizedId(gameState.publicationId, 'publicationId', MAX_PUBLICATION_ID_LENGTH);
    if (!Number.isInteger(gameState.revision) || gameState.revision < 0) {
      throw new Error('revision debe ser un entero no negativo.');
    }
    validateCompletedMissionIds(gameState.completedMissionIds, missionOrder);
    if (gameState.revision !== gameState.completedMissionIds.length) {
      throw new Error('revision debe coincidir con la cantidad de misiones completadas.');
    }
    canonicalIso(gameState.updatedAt, 'updatedAt');
    return gameState;
  }

  function createGameState(input) {
    exactKeys(input, ['roomId', 'campaignId', 'publicationId', 'missionOrder', 'createdAt'], 'LiveRoomGameStateCreateInput');
    validateMissionOrder(input.missionOrder);
    const gameState = {
      schemaVersion: SCHEMA_VERSION,
      roomId: normalizedId(input.roomId, 'roomId', MAX_ID_LENGTH),
      campaignId: normalizedId(input.campaignId, 'campaignId', MAX_ID_LENGTH),
      publicationId: normalizedId(input.publicationId, 'publicationId', MAX_PUBLICATION_ID_LENGTH),
      revision: 0,
      completedMissionIds: [],
      updatedAt: canonicalIso(input.createdAt, 'createdAt')
    };
    validateGameState(gameState, input.missionOrder);
    return frozenCopy(gameState);
  }

  function completeMission(gameState, input) {
    exactKeys(input, ['missionId', 'missionOrder', 'completedAt'], 'CompleteLiveRoomMissionInput');
    validateGameState(gameState, input.missionOrder);
    const missionId = normalizedId(input.missionId, 'missionId', MAX_ID_LENGTH);
    const positions = missionPositions(input.missionOrder);
    if (!positions.has(missionId)) throw new Error('missionId no pertenece a la publicación de la sala.');
    const completedAt = canonicalIso(input.completedAt, 'completedAt');
    if (Date.parse(completedAt) < Date.parse(gameState.updatedAt)) {
      throw new Error('completedAt no puede retroceder respecto de updatedAt.');
    }

    if (gameState.completedMissionIds.includes(missionId)) {
      return freeze({state: frozenCopy(gameState), changed: false});
    }

    const completedMissionIds = gameState.completedMissionIds.concat(missionId)
      .sort((left, right) => positions.get(left) - positions.get(right));
    const next = {
      schemaVersion: SCHEMA_VERSION,
      roomId: gameState.roomId,
      campaignId: gameState.campaignId,
      publicationId: gameState.publicationId,
      revision: gameState.revision + 1,
      completedMissionIds,
      updatedAt: completedAt
    };
    validateGameState(next, input.missionOrder);
    return freeze({state: frozenCopy(next), changed: true});
  }

  function sameIdentity(left, right) {
    return left.roomId === right.roomId &&
      left.campaignId === right.campaignId &&
      left.publicationId === right.publicationId;
  }

  function sameSnapshot(left, right) {
    return left.schemaVersion === right.schemaVersion &&
      sameIdentity(left, right) &&
      left.revision === right.revision &&
      left.updatedAt === right.updatedAt &&
      left.completedMissionIds.length === right.completedMissionIds.length &&
      left.completedMissionIds.every((missionId, index) => missionId === right.completedMissionIds[index]);
  }

  function reconcileGameState(current, incoming, missionOrder) {
    validateGameState(current, missionOrder);
    validateGameState(incoming, missionOrder);
    if (!sameIdentity(current, incoming)) throw new Error('LiveRoomGameState no puede cruzar sala o publicación.');

    if (incoming.revision < current.revision) {
      return freeze({state: frozenCopy(current), changed: false});
    }
    if (incoming.revision === current.revision) {
      if (!sameSnapshot(current, incoming)) throw new Error('Una misma revision no puede representar snapshots diferentes.');
      return freeze({state: frozenCopy(current), changed: false});
    }
    if (!current.completedMissionIds.every((missionId) => incoming.completedMissionIds.includes(missionId))) {
      throw new Error('Un snapshot posterior no puede perder misiones completadas.');
    }
    if (Date.parse(incoming.updatedAt) < Date.parse(current.updatedAt)) {
      throw new Error('Un snapshot posterior no puede retroceder updatedAt.');
    }
    return freeze({state: frozenCopy(incoming), changed: true});
  }

  window.CRIOS_LIVE_ROOM_GAME_STATE_MODEL = Object.freeze({
    VERSION,
    SCHEMA_VERSION,
    createGameState,
    validateGameState,
    validateMissionOrder,
    completeMission,
    reconcileGameState
  });
})();

;
/* ---- js/live-room/live-room-game-state-outbox.js ---- */
/* CRIOS LiveRoom Game State — strict session outbox for committed mission events */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var RECORD_VERSION = 1;
  var KEY_PREFIX = 'crios-live-room-game-state-outbox-v1:';
  var CONTEXT_KEYS = Object.freeze(['roomId', 'campaignId', 'publicationId', 'participantId', 'missionOrder']);
  var STORED_CONTEXT_KEYS = Object.freeze(['roomId', 'campaignId', 'publicationId', 'participantId']);
  var RECORD_KEYS = Object.freeze(['version', 'context', 'items']);
  var ITEM_KEYS = Object.freeze(['requestId', 'missionId', 'createdAt', 'attemptCount', 'lastAttemptAt']);
  var ERROR_CODES = Object.freeze({
    UNAVAILABLE: 'LIVE_ROOM_GAME_STATE_OUTBOX_UNAVAILABLE',
    CONTEXT_INVALID: 'LIVE_ROOM_GAME_STATE_OUTBOX_CONTEXT_INVALID',
    ITEM_INVALID: 'LIVE_ROOM_GAME_STATE_OUTBOX_ITEM_INVALID',
    ITEM_UNAVAILABLE: 'LIVE_ROOM_GAME_STATE_OUTBOX_ITEM_UNAVAILABLE',
    CORRUPTED: 'LIVE_ROOM_GAME_STATE_OUTBOX_CORRUPTED',
    STORAGE_FAILED: 'LIVE_ROOM_GAME_STATE_OUTBOX_STORAGE_FAILED'
  });

  function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
      Object.prototype.toString.call(value) === '[object Object]');
  }

  function exactKeys(value, expected) {
    if (!isPlainObject(value)) return false;
    var actual = Object.keys(value).sort();
    var wanted = expected.slice().sort();
    return actual.length === wanted.length && actual.every(function(key, index){
      return key === wanted[index];
    });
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

  function outcome(success, data, error) {
    return frozenCopy({success: Boolean(success), data: success ? data : null, error: success ? null : error});
  }


  function internalOutcome(success, data, error) {
    return {success: Boolean(success), data: success ? data : null, error: success ? null : error};
  }
  function errorValue(code, message) {
    return frozenCopy({code: String(code), message: String(message || code)});
  }

  function normalizedId(value, maxLength) {
    return typeof value === 'string' && value && value.trim() === value &&
      value.length <= maxLength && !/[\u0000-\u001F\u007F]/.test(value);
  }

  function canonicalIso(value) {
    if (typeof value !== 'string' || !value || value.trim() !== value) return false;
    var timestamp = Date.parse(value);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
  }

  function validateContext(source) {
    if (!exactKeys(source, CONTEXT_KEYS)) throw new Error('LiveRoom game-state outbox context shape is invalid.');
    if (!normalizedId(source.roomId, 160) || !normalizedId(source.campaignId, 160) ||
        !normalizedId(source.publicationId, 200) || !normalizedId(source.participantId, 160)) {
      throw new Error('LiveRoom game-state outbox identity is invalid or not normalized.');
    }
    if (!Array.isArray(source.missionOrder)) throw new Error('missionOrder must be an array.');
    var seen = Object.create(null);
    source.missionOrder.forEach(function(missionId){
      if (!normalizedId(missionId, 160) || seen[missionId]) throw new Error('missionOrder is invalid.');
      seen[missionId] = true;
    });
    return frozenCopy(source);
  }

  function storedContext(context) {
    return {
      roomId: context.roomId,
      campaignId: context.campaignId,
      publicationId: context.publicationId,
      participantId: context.participantId
    };
  }

  function sameStoredContext(value, context) {
    return exactKeys(value, STORED_CONTEXT_KEYS) &&
      value.roomId === context.roomId &&
      value.campaignId === context.campaignId &&
      value.publicationId === context.publicationId &&
      value.participantId === context.participantId;
  }

  function storageKey(context) {
    return KEY_PREFIX + [context.roomId, context.campaignId, context.publicationId, context.participantId]
      .map(encodeURIComponent).join(':');
  }

  function defaultStorage() {
    try { return window.sessionStorage || null; } catch (ignore) { return null; }
  }

  function createOutbox(options) {
    var opts = isPlainObject(options) ? options : {};
    var storage = opts.storage || defaultStorage();
    var context = null;
    var contextError = null;
    var key = '';
    var missionSet = Object.create(null);

    try {
      context = validateContext(opts.context);
      context.missionOrder.forEach(function(missionId){ missionSet[missionId] = true; });
      key = storageKey(context);
    } catch (error) {
      contextError = errorValue(ERROR_CODES.CONTEXT_INVALID, String(error && error.message || error));
    }

    function available() {
      return Boolean(!contextError && context && storage &&
        typeof storage.getItem === 'function' &&
        typeof storage.setItem === 'function' &&
        typeof storage.removeItem === 'function');
    }

    function emptyRecord() {
      return {version: RECORD_VERSION, context: storedContext(context), items: []};
    }

    function validItem(item) {
      if (!exactKeys(item, ITEM_KEYS) || !normalizedId(item.requestId, 160) ||
          !normalizedId(item.missionId, 160) || !missionSet[item.missionId] ||
          !canonicalIso(item.createdAt) || !Number.isInteger(item.attemptCount) ||
          item.attemptCount < 0 || item.attemptCount > 1000000) return false;
      if (item.attemptCount === 0) return item.lastAttemptAt === null;
      return canonicalIso(item.lastAttemptAt) && Date.parse(item.lastAttemptAt) >= Date.parse(item.createdAt);
    }

    function validRecord(record) {
      if (!exactKeys(record, RECORD_KEYS) || record.version !== RECORD_VERSION ||
          !sameStoredContext(record.context, context) || !Array.isArray(record.items) ||
          record.items.length > context.missionOrder.length) return false;
      var requests = Object.create(null);
      var missions = Object.create(null);
      for (var index = 0; index < record.items.length; index += 1) {
        var item = record.items[index];
        if (!validItem(item) || requests[item.requestId] || missions[item.missionId]) return false;
        requests[item.requestId] = true;
        missions[item.missionId] = true;
      }
      return true;
    }

    function readRecord() {
      if (!available()) {
        return internalOutcome(false, null, contextError || errorValue(ERROR_CODES.UNAVAILABLE, 'LiveRoom game-state outbox is unavailable.'));
      }
      var raw;
      try { raw = storage.getItem(key); }
      catch (errorRead) { return internalOutcome(false, null, errorValue(ERROR_CODES.STORAGE_FAILED, 'LiveRoom game-state outbox could not be read.')); }
      if (raw === null) return internalOutcome(true, emptyRecord(), null);
      var parsed;
      try { parsed = JSON.parse(raw); }
      catch (errorParse) { return internalOutcome(false, null, errorValue(ERROR_CODES.CORRUPTED, 'LiveRoom game-state outbox contains invalid JSON.')); }
      if (!validRecord(parsed)) return internalOutcome(false, null, errorValue(ERROR_CODES.CORRUPTED, 'LiveRoom game-state outbox failed validation.'));
      return internalOutcome(true, parsed, null);
    }

    function writeRecord(record) {
      if (!validRecord(record)) return internalOutcome(false, null, errorValue(ERROR_CODES.CORRUPTED, 'LiveRoom game-state outbox write was rejected.'));
      var serialized = JSON.stringify(record);
      try {
        if (record.items.length === 0) {
          storage.removeItem(key);
          if (storage.getItem(key) !== null) throw new Error('remove verification failed');
        } else {
          storage.setItem(key, serialized);
          if (storage.getItem(key) !== serialized) throw new Error('write verification failed');
        }
      } catch (errorWrite) {
        return internalOutcome(false, null, errorValue(ERROR_CODES.STORAGE_FAILED, 'LiveRoom game-state outbox could not be persisted.'));
      }
      return internalOutcome(true, record, null);
    }

    function list() {
      var loaded = readRecord();
      if (!loaded.success) return outcome(false, null, loaded.error);
      return outcome(true, {
        context: storedContext(context),
        items: loaded.data.items,
        pendingCount: loaded.data.items.length
      }, null);
    }

    function enqueue(input) {
      if (!exactKeys(input, ['requestId', 'missionId', 'createdAt']) ||
          !normalizedId(input.requestId, 160) || !normalizedId(input.missionId, 160) ||
          !missionSet[input.missionId] || !canonicalIso(input.createdAt)) {
        return outcome(false, null, errorValue(ERROR_CODES.ITEM_INVALID, 'LiveRoom game-state outbox item is invalid.'));
      }
      var loaded = readRecord();
      if (!loaded.success) return outcome(false, null, loaded.error);
      var existing = loaded.data.items.find(function(item){ return item.missionId === input.missionId; });
      if (existing) {
        return outcome(true, {item: existing, added: false, pendingCount: loaded.data.items.length}, null);
      }
      if (loaded.data.items.some(function(item){ return item.requestId === input.requestId; })) {
        return outcome(false, null, errorValue(ERROR_CODES.ITEM_INVALID, 'LiveRoom game-state outbox requestId is already in use.'));
      }
      var item = {
        requestId: input.requestId,
        missionId: input.missionId,
        createdAt: input.createdAt,
        attemptCount: 0,
        lastAttemptAt: null
      };
      loaded.data.items.push(item);
      var persisted = writeRecord(loaded.data);
      if (!persisted.success) return outcome(false, null, persisted.error);
      return outcome(true, {item: item, added: true, pendingCount: loaded.data.items.length}, null);
    }

    function markAttempt(requestId, attemptedAt) {
      if (!normalizedId(requestId, 160) || !canonicalIso(attemptedAt)) {
        return outcome(false, null, errorValue(ERROR_CODES.ITEM_INVALID, 'LiveRoom game-state outbox attempt is invalid.'));
      }
      var loaded = readRecord();
      if (!loaded.success) return outcome(false, null, loaded.error);
      var item = loaded.data.items.find(function(candidate){ return candidate.requestId === requestId; });
      if (!item) return outcome(false, null, errorValue(ERROR_CODES.ITEM_UNAVAILABLE, 'LiveRoom game-state outbox item is unavailable.'));
      var previousAttemptAt = item.lastAttemptAt || item.createdAt;
      if (Date.parse(attemptedAt) < Date.parse(previousAttemptAt) || item.attemptCount >= 1000000) {
        return outcome(false, null, errorValue(ERROR_CODES.ITEM_INVALID, 'LiveRoom game-state outbox attempt is not monotonic.'));
      }
      item.attemptCount += 1;
      item.lastAttemptAt = attemptedAt;
      var persisted = writeRecord(loaded.data);
      if (!persisted.success) return outcome(false, null, persisted.error);
      return outcome(true, {item: item, pendingCount: loaded.data.items.length}, null);
    }

    function acknowledge(requestId) {
      if (!normalizedId(requestId, 160)) {
        return outcome(false, null, errorValue(ERROR_CODES.ITEM_INVALID, 'LiveRoom game-state outbox requestId is invalid.'));
      }
      var loaded = readRecord();
      if (!loaded.success) return outcome(false, null, loaded.error);
      var originalLength = loaded.data.items.length;
      loaded.data.items = loaded.data.items.filter(function(item){ return item.requestId !== requestId; });
      var removed = loaded.data.items.length !== originalLength;
      if (!removed) return outcome(true, {removed: false, pendingCount: originalLength}, null);
      var persisted = writeRecord(loaded.data);
      if (!persisted.success) return outcome(false, null, persisted.error);
      return outcome(true, {removed: true, pendingCount: loaded.data.items.length}, null);
    }

    function clear() {
      if (!available()) return outcome(false, null, contextError || errorValue(ERROR_CODES.UNAVAILABLE, 'LiveRoom game-state outbox is unavailable.'));
      try {
        storage.removeItem(key);
        if (storage.getItem(key) !== null) throw new Error('remove verification failed');
        return outcome(true, {cleared: true}, null);
      } catch (errorClear) {
        return outcome(false, null, errorValue(ERROR_CODES.STORAGE_FAILED, 'LiveRoom game-state outbox could not be cleared.'));
      }
    }

    function pruneOtherContexts() {
      if (!available()) return outcome(false, null, contextError || errorValue(ERROR_CODES.UNAVAILABLE, 'LiveRoom game-state outbox is unavailable.'));
      if (!Number.isInteger(storage.length) || typeof storage.key !== 'function') {
        return outcome(true, {prunedCount: 0}, null);
      }
      var keys = [];
      try {
        for (var index = 0; index < storage.length; index += 1) {
          var candidate = storage.key(index);
          if (typeof candidate === 'string' && candidate.indexOf(KEY_PREFIX) === 0 && candidate !== key) keys.push(candidate);
        }
        keys.forEach(function(candidate){ storage.removeItem(candidate); });
      } catch (errorPrune) {
        return outcome(false, null, errorValue(ERROR_CODES.STORAGE_FAILED, 'Old LiveRoom game-state outboxes could not be pruned.'));
      }
      return outcome(true, {prunedCount: keys.length}, null);
    }

    return Object.freeze({
      version: VERSION,
      available: available,
      list: list,
      enqueue: enqueue,
      markAttempt: markAttempt,
      acknowledge: acknowledge,
      clear: clear,
      pruneOtherContexts: pruneOtherContexts
    });
  }

  window.CRIOS_LIVE_ROOM_GAME_STATE_OUTBOX = Object.freeze({
    version: VERSION,
    recordVersion: RECORD_VERSION,
    keyPrefix: KEY_PREFIX,
    errorCodes: ERROR_CODES,
    createOutbox: createOutbox
  });
})();

;
/* ---- js/live-room/live-room-game-state-reconciliation.js ---- */
/* CRIOS LiveRoom Game State — bounded reconciliation scheduler */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var REASONS = Object.freeze({
    SIGNAL: 'signal',
    VISIBILITY: 'visibility',
    MANUAL: 'manual',
    PERIODIC: 'periodic',
    RETRY: 'retry'
  });
  var REASON_SET = Object.freeze({signal:true,visibility:true,manual:true,periodic:true,retry:true});
  var DEFAULT_POLICY = Object.freeze({
    signalDebounceMs: 300,
    signalJitterWindowMs: 29700,
    minRefreshIntervalMs: 30000,
    periodicBaseMs: 90000,
    periodicJitterMs: 30000,
    backoffBaseMs: 30000,
    backoffMaxMs: 300000
  });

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

  function finiteInteger(value, name, minimum) {
    var number = Number(value);
    if (!Number.isFinite(number) || Math.floor(number) !== number || number < minimum) {
      throw new Error('LiveRoom game-state reconciliation ' + name + ' is invalid.');
    }
    return number;
  }

  function normalizePolicy(input) {
    var source = input && typeof input === 'object' ? input : {};
    var policy = {};
    Object.keys(source).forEach(function(key){
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_POLICY, key)) {
        throw new Error('LiveRoom game-state reconciliation policy contains an unsupported field.');
      }
    });
    Object.keys(DEFAULT_POLICY).forEach(function(key){
      policy[key] = finiteInteger(
        Object.prototype.hasOwnProperty.call(source, key) ? source[key] : DEFAULT_POLICY[key],
        key,
        key === 'signalDebounceMs' || key === 'signalJitterWindowMs' || key === 'periodicJitterMs' ? 0 : 1
      );
    });
    if (policy.backoffMaxMs < policy.backoffBaseMs) {
      throw new Error('LiveRoom game-state reconciliation backoff range is invalid.');
    }
    if (policy.periodicJitterMs > policy.periodicBaseMs) {
      throw new Error('LiveRoom game-state reconciliation periodic jitter is invalid.');
    }
    return frozenCopy(policy);
  }

  function boundedRandom(random) {
    var value = 0.5;
    try { value = Number(random()); } catch (ignoreRandom) { value = 0.5; }
    if (!Number.isFinite(value)) value = 0.5;
    return Math.max(0, Math.min(0.999999999, value));
  }

  function signalDelay(policy, randomValue) {
    return policy.signalDebounceMs + Math.floor(randomValue * (policy.signalJitterWindowMs + 1));
  }

  function periodicDelay(policy, randomValue) {
    var offset = Math.floor((randomValue * 2 - 1) * policy.periodicJitterMs);
    return Math.max(1, policy.periodicBaseMs + offset);
  }

  function backoffDelay(policy, failureCount) {
    var exponent = Math.max(0, finiteInteger(failureCount, 'failureCount', 1) - 1);
    return Math.min(policy.backoffMaxMs, policy.backoffBaseMs * Math.pow(2, Math.min(exponent, 30)));
  }

  function normalizedOutcome(value) {
    var source = value && typeof value === 'object' ? value : {};
    return Object.freeze({
      success: source.success === true,
      terminal: source.terminal === true,
      retryable: source.retryable !== false
    });
  }

  function createScheduler(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var refresh = typeof opts.refresh === 'function' ? opts.refresh : null;
    var setTimeoutImpl = typeof opts.setTimeoutImpl === 'function' ? opts.setTimeoutImpl : window.setTimeout.bind(window);
    var clearTimeoutImpl = typeof opts.clearTimeoutImpl === 'function' ? opts.clearTimeoutImpl : window.clearTimeout.bind(window);
    var nowImpl = typeof opts.now === 'function' ? opts.now : function(){ return Date.now(); };
    var random = typeof opts.random === 'function' ? opts.random : Math.random;
    var onStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function(){};
    var policy;
    var configurationError = null;
    try { policy = normalizePolicy(opts.policy); }
    catch (errorPolicy) { configurationError = String(errorPolicy && errorPolicy.message || errorPolicy); policy = DEFAULT_POLICY; }

    var started = false;
    var stopped = false;
    var visible = opts.visible !== false;
    var inFlight = false;
    var timer = null;
    var scheduledFor = null;
    var scheduledReason = '';
    var pendingFor = null;
    var pendingReason = '';
    var lastNow = 0;
    var lastAttemptAt = null;
    var lastSuccessAt = null;
    var backoffUntil = 0;
    var failureCount = 0;
    var attemptCount = 0;
    var lastReason = '';
    var lastOutcome = configurationError ? 'UNAVAILABLE' : 'IDLE';

    function clock() {
      var value;
      try { value = Number(nowImpl()); } catch (ignoreNow) { value = lastNow; }
      if (!Number.isFinite(value)) value = lastNow;
      value = Math.floor(value);
      if (value < lastNow) value = lastNow;
      lastNow = value;
      return value;
    }

    function snapshot() {
      return frozenCopy({
        status: stopped ? 'STOPPED' : (configurationError || !refresh ? 'UNAVAILABLE' : (inFlight ? 'REFRESHING' : lastOutcome)),
        visible: visible,
        inFlight: inFlight,
        scheduled: timer !== null,
        scheduledFor: scheduledFor,
        scheduledReason: scheduledReason || null,
        failureCount: failureCount,
        attemptCount: attemptCount,
        lastAttemptAt: lastAttemptAt,
        lastSuccessAt: lastSuccessAt,
        lastReason: lastReason || null,
        configurationError: configurationError
      });
    }

    function emit() {
      var state = snapshot();
      try { onStateChange(state); } catch (ignoreStateChange) {}
      return state;
    }

    function available() {
      return Boolean(!configurationError && refresh && setTimeoutImpl && clearTimeoutImpl && !stopped);
    }

    function clearTimer() {
      if (timer !== null) {
        try { clearTimeoutImpl(timer); } catch (ignoreClear) {}
      }
      timer = null;
      scheduledFor = null;
      scheduledReason = '';
    }

    function rememberPending(reason, dueAt) {
      if (pendingFor === null || dueAt < pendingFor) {
        pendingFor = dueAt;
        pendingReason = reason;
      }
    }

    function arm(reason, requestedFor) {
      if (!available()) return false;
      var current = clock();
      var minimum = lastAttemptAt === null ? current : lastAttemptAt + policy.minRefreshIntervalMs;
      var dueAt = Math.max(current, Math.floor(requestedFor), minimum, backoffUntil);
      if (!visible || inFlight) {
        rememberPending(reason, dueAt);
        return true;
      }
      if (timer !== null && scheduledFor !== null && scheduledFor <= dueAt) return true;
      clearTimer();
      scheduledFor = dueAt;
      scheduledReason = reason;
      timer = setTimeoutImpl(function(){
        var runReason = scheduledReason;
        timer = null;
        scheduledFor = null;
        scheduledReason = '';
        runRefresh(runReason);
      }, Math.max(0, dueAt - current));
      emit();
      return true;
    }

    function schedulePeriodic() {
      if (!started || !visible || !available()) return false;
      var current = clock();
      return arm(REASONS.PERIODIC, current + periodicDelay(policy, boundedRandom(random)));
    }

    function scheduleAfterRun() {
      if (!available() || !visible) return;
      if (pendingFor !== null) {
        var dueAt = pendingFor;
        var reason = pendingReason || REASONS.MANUAL;
        pendingFor = null;
        pendingReason = '';
        arm(reason, dueAt);
        return;
      }
      schedulePeriodic();
    }

    async function runRefresh(reason) {
      if (!available() || !visible || inFlight) return;
      inFlight = true;
      attemptCount += 1;
      lastAttemptAt = clock();
      lastReason = reason;
      lastOutcome = 'REFRESHING';
      emit();
      var raw;
      try { raw = await refresh(frozenCopy({reason:reason,attempt:attemptCount,requestedAt:lastAttemptAt})); }
      catch (ignoreRefresh) { raw = {success:false,retryable:true,terminal:false}; }
      if (stopped) return;
      var outcome = normalizedOutcome(raw);
      inFlight = false;
      if (outcome.terminal || !outcome.retryable) {
        lastOutcome = 'TERMINAL';
        stopped = true;
        pendingFor = null;
        pendingReason = '';
        clearTimer();
        emit();
        return;
      }
      if (outcome.success) {
        failureCount = 0;
        backoffUntil = 0;
        lastSuccessAt = clock();
        lastOutcome = 'READY';
      } else {
        failureCount += 1;
        backoffUntil = clock() + backoffDelay(policy, failureCount);
        lastOutcome = outcome.retryable ? 'DEGRADED' : 'FAILED';
      }
      emit();
      scheduleAfterRun();
    }

    function request(reason) {
      var normalizedReason = typeof reason === 'string' ? reason : '';
      if (!available() || !REASON_SET[normalizedReason]) return false;
      var current = clock();
      var delay = normalizedReason === REASONS.SIGNAL
        ? signalDelay(policy, boundedRandom(random))
        : 0;
      return arm(normalizedReason, current + delay);
    }

    function start() {
      if (!available()) return emit();
      if (started) return snapshot();
      started = true;
      lastOutcome = 'READY';
      schedulePeriodic();
      return snapshot();
    }

    function setVisible(nextVisible) {
      var next = nextVisible === true;
      if (visible === next) return snapshot();
      visible = next;
      if (!visible) {
        clearTimer();
        pendingFor = null;
        pendingReason = '';
        emit();
        return snapshot();
      }
      request(REASONS.VISIBILITY);
      return snapshot();
    }

    function stop() {
      if (stopped) return snapshot();
      stopped = true;
      pendingFor = null;
      pendingReason = '';
      clearTimer();
      return emit();
    }

    return Object.freeze({
      version: VERSION,
      available: available,
      start: start,
      request: request,
      setVisible: setVisible,
      stop: stop,
      getState: snapshot
    });
  }

  window.CRIOS_LIVE_ROOM_GAME_STATE_RECONCILIATION = Object.freeze({
    version: VERSION,
    reasons: REASONS,
    defaultPolicy: DEFAULT_POLICY,
    normalizePolicy: normalizePolicy,
    signalDelay: signalDelay,
    periodicDelay: periodicDelay,
    backoffDelay: backoffDelay,
    createScheduler: createScheduler
  });
})();

;
/* ---- js/live-room/remote/live-room-contract.js ---- */
/* CRIOS LiveRoom Remote - strict request/response contract */
(function(){
  'use strict';

  var VERSION = '1.1.0';
  var PROTOCOL_VERSION = '1.0';
  var IDLE_TIMEOUT_MS = 10 * 60 * 1000;
  var MAX_PARTICIPANTS = 64;

  var OPERATIONS = Object.freeze({
    CREATE: 'createLiveRoom',
    JOIN: 'joinLiveRoom',
    HEARTBEAT: 'heartbeatLiveRoom',
    GET: 'getLiveRoom',
    GET_ROSTER: 'getLiveRoomRoster',
    START: 'startLiveRoom',
    GET_START: 'getLiveRoomStart'
  });

  var ERROR_CODES = Object.freeze({
    INVALID_REQUEST: 'INVALID_REQUEST',
    UNSUPPORTED_PROTOCOL: 'UNSUPPORTED_PROTOCOL',
    UNSUPPORTED_OPERATION: 'UNSUPPORTED_OPERATION',
    PUBLICATION_UNAVAILABLE: 'PUBLICATION_UNAVAILABLE',
    ROOM_UNAVAILABLE: 'ROOM_UNAVAILABLE',
    ROOM_EXPIRED: 'ROOM_EXPIRED',
    ROOM_FULL: 'ROOM_FULL',
    PARTICIPANT_UNAVAILABLE: 'PARTICIPANT_UNAVAILABLE',
    PARTICIPANT_CONFLICT: 'PARTICIPANT_CONFLICT',
    CAPABILITY_INVALID: 'CAPABILITY_INVALID',
    HOST_REQUIRED: 'HOST_REQUIRED',
    REQUEST_CONFLICT: 'REQUEST_CONFLICT',
    SERVER_ERROR: 'SERVER_ERROR'
  });

  var LIMITS = Object.freeze({
    MAX_CAMPAIGN_ID_LENGTH: 160,
    MAX_PUBLICATION_ID_LENGTH: 200,
    MAX_ROOM_ID_LENGTH: 160,
    MAX_PARTICIPANT_ID_LENGTH: 160,
    MAX_REQUEST_ID_LENGTH: 160,
    MIN_CAPABILITY_LENGTH: 32,
    MAX_CAPABILITY_LENGTH: 256
  });

  var REQUEST_KEYS = Object.freeze(['protocolVersion', 'operation', 'requestId', 'payload']);
  var CREATE_KEYS = Object.freeze(['campaignId', 'publicationId', 'participantId', 'capabilityToken']);
  var PARTICIPANT_KEYS = Object.freeze(['roomId', 'participantId', 'capabilityToken']);
  var GET_KEYS = Object.freeze(['roomId']);
  var RESPONSE_KEYS = Object.freeze(['protocolVersion', 'operation', 'requestId', 'success', 'data', 'error']);
  var ERROR_KEYS = Object.freeze(['code', 'message', 'retryable']);
  var ROOM_KEYS = Object.freeze(['roomId', 'campaignId', 'publicationId', 'createdAt', 'lastActivityAt', 'expiresAt', 'status']);
  var PRESENCE_KEYS = Object.freeze(['roomId', 'participantId', 'role', 'joinedAt', 'lastSeenAt']);
  var ROSTER_KEYS = Object.freeze(['generatedAt', 'registeredParticipantCount', 'activeParticipantCount', 'activePlayerCount', 'hostConnected', 'participants']);
  var START_KEYS = Object.freeze(['roomId', 'started', 'startedAt']);
  var ROSTER_PARTICIPANT_KEYS = Object.freeze(['participantId', 'role', 'joinedAt', 'lastSeenAt', 'connected']);

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    return Object.prototype.toString.call(value) === '[object Object]';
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

  function normalizedString(value, maxLength) {
    if (typeof value !== 'string') return null;
    var clean = value.trim();
    if (!clean || clean !== value || clean.length > maxLength || /[\u0000-\u001F\u007F]/.test(clean)) return null;
    return clean;
  }

  function validCapability(value) {
    return typeof value === 'string' &&
      value.length >= LIMITS.MIN_CAPABILITY_LENGTH &&
      value.length <= LIMITS.MAX_CAPABILITY_LENGTH &&
      value.trim() === value &&
      !/[\u0000-\u001F\u007F]/.test(value);
  }

  function validIsoUtc(value) {
    if (typeof value !== 'string' || !value) return false;
    var timestamp = Date.parse(value);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
  }

  function knownOperation(value) {
    return Object.keys(OPERATIONS).some(function(key){ return OPERATIONS[key] === value; });
  }

  function knownErrorCode(value) {
    return Object.keys(ERROR_CODES).some(function(key){ return ERROR_CODES[key] === value; });
  }

  function issue(code, message, path) { return Object.freeze({code: code, message: message, path: path}); }
  function validation(issues) { return Object.freeze({valid: issues.length === 0, issues: Object.freeze(issues.slice())}); }

  function validateRequest(value) {
    var issues = [];
    if (!exactKeys(value, REQUEST_KEYS)) return validation([issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom request envelope shape is invalid.', '$')]);
    if (value.protocolVersion !== PROTOCOL_VERSION) issues.push(issue(ERROR_CODES.UNSUPPORTED_PROTOCOL, 'LiveRoom protocolVersion is unsupported.', '$.protocolVersion'));
    if (!knownOperation(value.operation)) issues.push(issue(ERROR_CODES.UNSUPPORTED_OPERATION, 'LiveRoom operation is unsupported.', '$.operation'));
    if (normalizedString(value.requestId, LIMITS.MAX_REQUEST_ID_LENGTH) !== value.requestId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'requestId is invalid or not normalized.', '$.requestId'));
    if (!isPlainObject(value.payload)) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'payload must be a plain object.', '$.payload'));
      return validation(issues);
    }

    if (value.operation === OPERATIONS.CREATE) {
      if (!exactKeys(value.payload, CREATE_KEYS)) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'createLiveRoom payload shape is invalid.', '$.payload'));
      else {
        if (normalizedString(value.payload.campaignId, LIMITS.MAX_CAMPAIGN_ID_LENGTH) !== value.payload.campaignId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'campaignId is invalid or not normalized.', '$.payload.campaignId'));
        if (normalizedString(value.payload.publicationId, LIMITS.MAX_PUBLICATION_ID_LENGTH) !== value.payload.publicationId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'publicationId is invalid or not normalized.', '$.payload.publicationId'));
        if (normalizedString(value.payload.participantId, LIMITS.MAX_PARTICIPANT_ID_LENGTH) !== value.payload.participantId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'participantId is invalid or not normalized.', '$.payload.participantId'));
        if (!validCapability(value.payload.capabilityToken)) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'capabilityToken is invalid.', '$.payload.capabilityToken'));
      }
    } else if (value.operation === OPERATIONS.JOIN || value.operation === OPERATIONS.HEARTBEAT || value.operation === OPERATIONS.GET_ROSTER || value.operation === OPERATIONS.START) {
      if (!exactKeys(value.payload, PARTICIPANT_KEYS)) issues.push(issue(ERROR_CODES.INVALID_REQUEST, value.operation + ' payload shape is invalid.', '$.payload'));
      else {
        if (normalizedString(value.payload.roomId, LIMITS.MAX_ROOM_ID_LENGTH) !== value.payload.roomId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'roomId is invalid or not normalized.', '$.payload.roomId'));
        if (normalizedString(value.payload.participantId, LIMITS.MAX_PARTICIPANT_ID_LENGTH) !== value.payload.participantId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'participantId is invalid or not normalized.', '$.payload.participantId'));
        if (!validCapability(value.payload.capabilityToken)) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'capabilityToken is invalid.', '$.payload.capabilityToken'));
      }
    } else if (value.operation === OPERATIONS.GET || value.operation === OPERATIONS.GET_START) {
      if (!exactKeys(value.payload, GET_KEYS)) issues.push(issue(ERROR_CODES.INVALID_REQUEST, value.operation + ' payload shape is invalid.', '$.payload'));
      else if (normalizedString(value.payload.roomId, LIMITS.MAX_ROOM_ID_LENGTH) !== value.payload.roomId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'roomId is invalid or not normalized.', '$.payload.roomId'));
    }
    return validation(issues);
  }

  function invalidBuilderInput(result) {
    var first = result.issues[0] || issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom request is invalid.', '$');
    var error = new Error(first.message); error.code = first.code; error.path = first.path; return error;
  }

  function buildRequest(operation, requestId, payload) {
    var request = {protocolVersion: PROTOCOL_VERSION, operation: operation, requestId: String(requestId == null ? '' : requestId).trim(), payload: payload};
    var result = validateRequest(request);
    if (!result.valid) throw invalidBuilderInput(result);
    return frozenCopy(request);
  }

  function createLiveRoomRequest(input, requestId) {
    var source = isPlainObject(input) ? input : {};
    return buildRequest(OPERATIONS.CREATE, requestId, {
      campaignId: String(source.campaignId == null ? '' : source.campaignId).trim(),
      publicationId: String(source.publicationId == null ? '' : source.publicationId).trim(),
      participantId: String(source.participantId == null ? '' : source.participantId).trim(),
      capabilityToken: String(source.capabilityToken == null ? '' : source.capabilityToken)
    });
  }

  function createJoinLiveRoomRequest(input, requestId) {
    var source = isPlainObject(input) ? input : {};
    return buildRequest(OPERATIONS.JOIN, requestId, {
      roomId: String(source.roomId == null ? '' : source.roomId).trim(),
      participantId: String(source.participantId == null ? '' : source.participantId).trim(),
      capabilityToken: String(source.capabilityToken == null ? '' : source.capabilityToken)
    });
  }

  function createHeartbeatLiveRoomRequest(input, requestId) {
    var source = isPlainObject(input) ? input : {};
    return buildRequest(OPERATIONS.HEARTBEAT, requestId, {
      roomId: String(source.roomId == null ? '' : source.roomId).trim(),
      participantId: String(source.participantId == null ? '' : source.participantId).trim(),
      capabilityToken: String(source.capabilityToken == null ? '' : source.capabilityToken)
    });
  }

  function createGetLiveRoomRequest(roomId, requestId) {
    return buildRequest(OPERATIONS.GET, requestId, {roomId: String(roomId == null ? '' : roomId).trim()});
  }

  function createGetLiveRoomRosterRequest(input, requestId) {
    var source = isPlainObject(input) ? input : {};
    return buildRequest(OPERATIONS.GET_ROSTER, requestId, {
      roomId: String(source.roomId == null ? '' : source.roomId).trim(),
      participantId: String(source.participantId == null ? '' : source.participantId).trim(),
      capabilityToken: String(source.capabilityToken == null ? '' : source.capabilityToken)
    });
  }

  function createStartLiveRoomRequest(input, requestId) {
    var source = isPlainObject(input) ? input : {};
    return buildRequest(OPERATIONS.START, requestId, {
      roomId: String(source.roomId == null ? '' : source.roomId).trim(),
      participantId: String(source.participantId == null ? '' : source.participantId).trim(),
      capabilityToken: String(source.capabilityToken == null ? '' : source.capabilityToken)
    });
  }

  function createGetLiveRoomStartRequest(roomId, requestId) {
    return buildRequest(OPERATIONS.GET_START, requestId, {roomId: String(roomId == null ? '' : roomId).trim()});
  }

  function validStart(value) {
    if (!exactKeys(value, START_KEYS) || normalizedString(value.roomId, LIMITS.MAX_ROOM_ID_LENGTH) !== value.roomId) return false;
    if (value.started === true) return validIsoUtc(value.startedAt);
    return value.started === false && value.startedAt === null;
  }

  function validRoom(value) {
    return exactKeys(value, ROOM_KEYS) &&
      normalizedString(value.roomId, LIMITS.MAX_ROOM_ID_LENGTH) === value.roomId &&
      normalizedString(value.campaignId, LIMITS.MAX_CAMPAIGN_ID_LENGTH) === value.campaignId &&
      normalizedString(value.publicationId, LIMITS.MAX_PUBLICATION_ID_LENGTH) === value.publicationId &&
      validIsoUtc(value.createdAt) && validIsoUtc(value.lastActivityAt) && validIsoUtc(value.expiresAt) &&
      (value.status === 'active' || value.status === 'expired') &&
      Date.parse(value.expiresAt) === Date.parse(value.lastActivityAt) + IDLE_TIMEOUT_MS;
  }

  function validPresence(value) {
    return exactKeys(value, PRESENCE_KEYS) &&
      normalizedString(value.roomId, LIMITS.MAX_ROOM_ID_LENGTH) === value.roomId &&
      normalizedString(value.participantId, LIMITS.MAX_PARTICIPANT_ID_LENGTH) === value.participantId &&
      (value.role === 'host' || value.role === 'player') &&
      validIsoUtc(value.joinedAt) && validIsoUtc(value.lastSeenAt);
  }

  function validRosterParticipant(value) {
    return exactKeys(value, ROSTER_PARTICIPANT_KEYS) &&
      normalizedString(value.participantId, LIMITS.MAX_PARTICIPANT_ID_LENGTH) === value.participantId &&
      (value.role === 'host' || value.role === 'player') &&
      validIsoUtc(value.joinedAt) && validIsoUtc(value.lastSeenAt) &&
      typeof value.connected === 'boolean';
  }

  function validRoster(value) {
    if (!exactKeys(value, ROSTER_KEYS) || !validIsoUtc(value.generatedAt) || !Array.isArray(value.participants)) return false;
    if (!Number.isInteger(value.registeredParticipantCount) || value.registeredParticipantCount < 1 || value.registeredParticipantCount > MAX_PARTICIPANTS) return false;
    if (!Number.isInteger(value.activeParticipantCount) || value.activeParticipantCount < 0 || value.activeParticipantCount > value.registeredParticipantCount) return false;
    if (!Number.isInteger(value.activePlayerCount) || value.activePlayerCount < 0 || value.activePlayerCount > value.activeParticipantCount) return false;
    if (typeof value.hostConnected !== 'boolean' || value.participants.length !== value.registeredParticipantCount) return false;
    if (!value.participants.every(validRosterParticipant)) return false;
    var active = value.participants.filter(function(participant){ return participant.connected === true; });
    var activePlayers = active.filter(function(participant){ return participant.role === 'player'; });
    var connectedHosts = active.filter(function(participant){ return participant.role === 'host'; });
    var allHosts = value.participants.filter(function(participant){ return participant.role === 'host'; });
    if (allHosts.length !== 1) return false;
    return active.length === value.activeParticipantCount &&
      activePlayers.length === value.activePlayerCount &&
      (connectedHosts.length === 1) === value.hostConnected;
  }

  function validError(value) {
    return exactKeys(value, ERROR_KEYS) && knownErrorCode(value.code) && typeof value.message === 'string' && value.message.trim() !== '' && typeof value.retryable === 'boolean';
  }

  function validSuccessData(operation, data) {
    if (operation === OPERATIONS.GET) return exactKeys(data, ['room']) && validRoom(data.room);
    if (operation === OPERATIONS.START || operation === OPERATIONS.GET_START) return exactKeys(data, ['start']) && validStart(data.start);
    if (operation === OPERATIONS.GET_ROSTER) return exactKeys(data, ['room', 'roster']) && validRoom(data.room) && validRoster(data.roster);
    if (operation === OPERATIONS.CREATE || operation === OPERATIONS.JOIN || operation === OPERATIONS.HEARTBEAT) {
      return exactKeys(data, ['room', 'presence']) && validRoom(data.room) && validPresence(data.presence) && data.room.roomId === data.presence.roomId;
    }
    return false;
  }

  function validateResponse(value, request) {
    var issues = [];
    if (!exactKeys(value, RESPONSE_KEYS)) return validation([issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response envelope shape is invalid.', '$')]);
    if (value.protocolVersion !== PROTOCOL_VERSION) issues.push(issue(ERROR_CODES.UNSUPPORTED_PROTOCOL, 'LiveRoom response protocolVersion is unsupported.', '$.protocolVersion'));
    if (!knownOperation(value.operation)) issues.push(issue(ERROR_CODES.UNSUPPORTED_OPERATION, 'LiveRoom response operation is unsupported.', '$.operation'));
    if (normalizedString(value.requestId, LIMITS.MAX_REQUEST_ID_LENGTH) !== value.requestId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response requestId is invalid.', '$.requestId'));
    if (typeof value.success !== 'boolean') issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response success must be boolean.', '$.success'));
    if (request && isPlainObject(request)) {
      if (value.operation !== request.operation) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response operation does not match request.', '$.operation'));
      if (value.requestId !== request.requestId) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response requestId does not match request.', '$.requestId'));
    }
    if (value.success === true) {
      if (value.error !== null || !validSuccessData(value.operation, value.data)) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom success response data is invalid.', '$.data'));
    } else {
      if (value.data !== null || !validError(value.error)) issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom error response is invalid.', '$.error'));
    }
    return validation(issues);
  }

  function parseResponse(value, request) {
    var checked = validateResponse(value, request);
    if (!checked.valid) {
      var first = checked.issues[0];
      return Object.freeze({accepted: false, response: null, error: first});
    }
    return Object.freeze({accepted: true, response: frozenCopy(value), error: null});
  }

  window.CRIOS_REMOTE_LIVE_ROOM_CONTRACT = Object.freeze({
    version: VERSION,
    protocolVersion: PROTOCOL_VERSION,
    idleTimeoutMs: IDLE_TIMEOUT_MS,
    maxParticipants: MAX_PARTICIPANTS,
    operations: OPERATIONS,
    errorCodes: ERROR_CODES,
    limits: LIMITS,
    validateRequest: validateRequest,
    validateResponse: validateResponse,
    createLiveRoomRequest: createLiveRoomRequest,
    createJoinLiveRoomRequest: createJoinLiveRoomRequest,
    createHeartbeatLiveRoomRequest: createHeartbeatLiveRoomRequest,
    createGetLiveRoomRequest: createGetLiveRoomRequest,
    createGetLiveRoomRosterRequest: createGetLiveRoomRosterRequest,
    createStartLiveRoomRequest: createStartLiveRoomRequest,
    createGetLiveRoomStartRequest: createGetLiveRoomStartRequest,
    parseResponse: parseResponse
  });
})();

;
/* ---- js/live-room/remote/live-room-game-state-contract.js ---- */
/* CRIOS LiveRoom Game State Remote — strict request/response contract */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var PROTOCOL_VERSION = '1.0';
  var GAME_STATE_SCHEMA_VERSION = '1.0';

  var OPERATIONS = Object.freeze({
    GET: 'getLiveRoomGameState',
    COMPLETE_MISSION: 'completeLiveRoomMission'
  });

  var ERROR_CODES = Object.freeze({
    INVALID_REQUEST: 'INVALID_REQUEST',
    UNSUPPORTED_PROTOCOL: 'UNSUPPORTED_PROTOCOL',
    UNSUPPORTED_OPERATION: 'UNSUPPORTED_OPERATION',
    PUBLICATION_UNAVAILABLE: 'PUBLICATION_UNAVAILABLE',
    ROOM_UNAVAILABLE: 'ROOM_UNAVAILABLE',
    ROOM_EXPIRED: 'ROOM_EXPIRED',
    PARTICIPANT_UNAVAILABLE: 'PARTICIPANT_UNAVAILABLE',
    CAPABILITY_INVALID: 'CAPABILITY_INVALID',
    PLAYER_REQUIRED: 'PLAYER_REQUIRED',
    MISSION_UNAVAILABLE: 'MISSION_UNAVAILABLE',
    REQUEST_CONFLICT: 'REQUEST_CONFLICT',
    SERVER_ERROR: 'SERVER_ERROR'
  });

  var LIMITS = Object.freeze({
    MAX_CAMPAIGN_ID_LENGTH: 160,
    MAX_PUBLICATION_ID_LENGTH: 200,
    MAX_ROOM_ID_LENGTH: 160,
    MAX_PARTICIPANT_ID_LENGTH: 160,
    MAX_MISSION_ID_LENGTH: 160,
    MAX_REQUEST_ID_LENGTH: 160,
    MIN_CAPABILITY_LENGTH: 32,
    MAX_CAPABILITY_LENGTH: 256
  });

  var REQUEST_KEYS = Object.freeze(['protocolVersion', 'operation', 'requestId', 'payload']);
  var PARTICIPANT_KEYS = Object.freeze(['roomId', 'participantId', 'capabilityToken']);
  var COMPLETE_MISSION_KEYS = Object.freeze(['roomId', 'participantId', 'capabilityToken', 'missionId']);
  var RESPONSE_KEYS = Object.freeze(['protocolVersion', 'operation', 'requestId', 'success', 'data', 'error']);
  var ERROR_KEYS = Object.freeze(['code', 'message', 'retryable']);
  var GAME_STATE_KEYS = Object.freeze(['schemaVersion', 'roomId', 'campaignId', 'publicationId', 'revision', 'completedMissionIds', 'updatedAt']);

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    return Object.prototype.toString.call(value) === '[object Object]';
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

  function normalizedString(value, maxLength) {
    if (typeof value !== 'string') return null;
    var clean = value.trim();
    if (!clean || clean !== value || clean.length > maxLength || /[\u0000-\u001F\u007F]/.test(clean)) return null;
    return clean;
  }

  function validCapability(value) {
    return typeof value === 'string' &&
      value.length >= LIMITS.MIN_CAPABILITY_LENGTH &&
      value.length <= LIMITS.MAX_CAPABILITY_LENGTH &&
      value.trim() === value &&
      !/[\u0000-\u001F\u007F]/.test(value);
  }

  function validIsoUtc(value) {
    if (typeof value !== 'string' || !value) return false;
    var timestamp = Date.parse(value);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
  }

  function knownOperation(value) {
    return Object.keys(OPERATIONS).some(function(key){ return OPERATIONS[key] === value; });
  }

  function knownErrorCode(value) {
    return Object.keys(ERROR_CODES).some(function(key){ return ERROR_CODES[key] === value; });
  }

  function issue(code, message, path) {
    return Object.freeze({code: code, message: message, path: path});
  }

  function validation(issues) {
    return Object.freeze({valid: issues.length === 0, issues: Object.freeze(issues.slice())});
  }

  function validateParticipantPayload(payload, keys, operation, issues) {
    if (!exactKeys(payload, keys)) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, operation + ' payload shape is invalid.', '$.payload'));
      return;
    }
    if (normalizedString(payload.roomId, LIMITS.MAX_ROOM_ID_LENGTH) !== payload.roomId) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'roomId is invalid or not normalized.', '$.payload.roomId'));
    }
    if (normalizedString(payload.participantId, LIMITS.MAX_PARTICIPANT_ID_LENGTH) !== payload.participantId) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'participantId is invalid or not normalized.', '$.payload.participantId'));
    }
    if (!validCapability(payload.capabilityToken)) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'capabilityToken is invalid.', '$.payload.capabilityToken'));
    }
  }

  function validateRequest(value) {
    var issues = [];
    if (!exactKeys(value, REQUEST_KEYS)) {
      return validation([issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom game-state request envelope shape is invalid.', '$')]);
    }
    if (value.protocolVersion !== PROTOCOL_VERSION) {
      issues.push(issue(ERROR_CODES.UNSUPPORTED_PROTOCOL, 'LiveRoom protocolVersion is unsupported.', '$.protocolVersion'));
    }
    if (!knownOperation(value.operation)) {
      issues.push(issue(ERROR_CODES.UNSUPPORTED_OPERATION, 'LiveRoom game-state operation is unsupported.', '$.operation'));
    }
    if (normalizedString(value.requestId, LIMITS.MAX_REQUEST_ID_LENGTH) !== value.requestId) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'requestId is invalid or not normalized.', '$.requestId'));
    }
    if (!isPlainObject(value.payload)) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'payload must be a plain object.', '$.payload'));
      return validation(issues);
    }

    if (value.operation === OPERATIONS.GET) {
      validateParticipantPayload(value.payload, PARTICIPANT_KEYS, value.operation, issues);
    } else if (value.operation === OPERATIONS.COMPLETE_MISSION) {
      validateParticipantPayload(value.payload, COMPLETE_MISSION_KEYS, value.operation, issues);
      if (exactKeys(value.payload, COMPLETE_MISSION_KEYS) &&
          normalizedString(value.payload.missionId, LIMITS.MAX_MISSION_ID_LENGTH) !== value.payload.missionId) {
        issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'missionId is invalid or not normalized.', '$.payload.missionId'));
      }
    }
    return validation(issues);
  }

  function invalidBuilderInput(result) {
    var first = result.issues[0] || issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom game-state request is invalid.', '$');
    var error = new Error(first.message);
    error.code = first.code;
    error.path = first.path;
    return error;
  }

  function buildRequest(operation, input, requestId) {
    var source = isPlainObject(input) ? input : {};
    var payload = {
      roomId: String(source.roomId == null ? '' : source.roomId).trim(),
      participantId: String(source.participantId == null ? '' : source.participantId).trim(),
      capabilityToken: String(source.capabilityToken == null ? '' : source.capabilityToken)
    };
    if (operation === OPERATIONS.COMPLETE_MISSION) {
      payload.missionId = String(source.missionId == null ? '' : source.missionId).trim();
    }
    var request = {
      protocolVersion: PROTOCOL_VERSION,
      operation: operation,
      requestId: String(requestId == null ? '' : requestId).trim(),
      payload: payload
    };
    var result = validateRequest(request);
    if (!result.valid) throw invalidBuilderInput(result);
    return frozenCopy(request);
  }

  function createGetLiveRoomGameStateRequest(input, requestId) {
    return buildRequest(OPERATIONS.GET, input, requestId);
  }

  function createCompleteLiveRoomMissionRequest(input, requestId) {
    return buildRequest(OPERATIONS.COMPLETE_MISSION, input, requestId);
  }

  function validGameState(value) {
    if (!exactKeys(value, GAME_STATE_KEYS) || value.schemaVersion !== GAME_STATE_SCHEMA_VERSION) return false;
    if (normalizedString(value.roomId, LIMITS.MAX_ROOM_ID_LENGTH) !== value.roomId) return false;
    if (normalizedString(value.campaignId, LIMITS.MAX_CAMPAIGN_ID_LENGTH) !== value.campaignId) return false;
    if (normalizedString(value.publicationId, LIMITS.MAX_PUBLICATION_ID_LENGTH) !== value.publicationId) return false;
    if (!Number.isInteger(value.revision) || value.revision < 0 || !Array.isArray(value.completedMissionIds)) return false;
    if (value.revision !== value.completedMissionIds.length || !validIsoUtc(value.updatedAt)) return false;
    var seen = Object.create(null);
    for (var index = 0; index < value.completedMissionIds.length; index += 1) {
      var missionId = value.completedMissionIds[index];
      if (normalizedString(missionId, LIMITS.MAX_MISSION_ID_LENGTH) !== missionId || seen[missionId]) return false;
      seen[missionId] = true;
    }
    return true;
  }

  function validError(value) {
    return exactKeys(value, ERROR_KEYS) &&
      knownErrorCode(value.code) &&
      typeof value.message === 'string' &&
      value.message.trim() !== '' &&
      typeof value.retryable === 'boolean';
  }

  function validSuccessData(operation, data) {
    if (operation === OPERATIONS.GET) {
      return exactKeys(data, ['gameState']) && validGameState(data.gameState);
    }
    if (operation === OPERATIONS.COMPLETE_MISSION) {
      return exactKeys(data, ['gameState', 'changed']) && validGameState(data.gameState) && typeof data.changed === 'boolean';
    }
    return false;
  }

  function responseMatchesRequest(value, request) {
    if (!request || !isPlainObject(request) || value.success !== true) return true;
    if (!isPlainObject(request.payload)) return false;
    var gameState = value.data && value.data.gameState;
    if (!gameState || gameState.roomId !== request.payload.roomId) return false;
    if (request.operation === OPERATIONS.COMPLETE_MISSION &&
        !gameState.completedMissionIds.includes(request.payload.missionId)) return false;
    return true;
  }

  function validateResponse(value, request) {
    var issues = [];
    if (!exactKeys(value, RESPONSE_KEYS)) {
      return validation([issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom game-state response envelope shape is invalid.', '$')]);
    }
    if (value.protocolVersion !== PROTOCOL_VERSION) {
      issues.push(issue(ERROR_CODES.UNSUPPORTED_PROTOCOL, 'LiveRoom response protocolVersion is unsupported.', '$.protocolVersion'));
    }
    if (!knownOperation(value.operation)) {
      issues.push(issue(ERROR_CODES.UNSUPPORTED_OPERATION, 'LiveRoom game-state response operation is unsupported.', '$.operation'));
    }
    if (normalizedString(value.requestId, LIMITS.MAX_REQUEST_ID_LENGTH) !== value.requestId) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response requestId is invalid.', '$.requestId'));
    }
    if (typeof value.success !== 'boolean') {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response success must be boolean.', '$.success'));
    }
    if (request && isPlainObject(request)) {
      if (value.operation !== request.operation) {
        issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response operation does not match request.', '$.operation'));
      }
      if (value.requestId !== request.requestId) {
        issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom response requestId does not match request.', '$.requestId'));
      }
    }
    if (value.success === true) {
      if (value.error !== null || !validSuccessData(value.operation, value.data) || !responseMatchesRequest(value, request)) {
        issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom game-state success response data is invalid.', '$.data'));
      }
    } else if (value.data !== null || !validError(value.error)) {
      issues.push(issue(ERROR_CODES.INVALID_REQUEST, 'LiveRoom game-state error response is invalid.', '$.error'));
    }
    return validation(issues);
  }

  function parseResponse(value, request) {
    var checked = validateResponse(value, request);
    if (!checked.valid) {
      return Object.freeze({accepted: false, response: null, error: checked.issues[0]});
    }
    return Object.freeze({accepted: true, response: frozenCopy(value), error: null});
  }

  window.CRIOS_REMOTE_LIVE_ROOM_GAME_STATE_CONTRACT = Object.freeze({
    version: VERSION,
    protocolVersion: PROTOCOL_VERSION,
    gameStateSchemaVersion: GAME_STATE_SCHEMA_VERSION,
    operations: OPERATIONS,
    errorCodes: ERROR_CODES,
    limits: LIMITS,
    validateRequest: validateRequest,
    validateResponse: validateResponse,
    createGetLiveRoomGameStateRequest: createGetLiveRoomGameStateRequest,
    createCompleteLiveRoomMissionRequest: createCompleteLiveRoomMissionRequest,
    parseResponse: parseResponse
  });
})();

;
/* ---- js/live-room/remote/live-room-client.js ---- */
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

;
/* ---- js/live-room/remote/live-room-game-state-client.js ---- */
/* CRIOS LiveRoom Game State Remote — authenticated transport and monotonic response client */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var CONTEXT_KEYS = Object.freeze([
    'roomId',
    'campaignId',
    'publicationId',
    'participantId',
    'missionOrder'
  ]);
  var ERROR_CODES = Object.freeze({
    CLIENT_UNAVAILABLE: 'LIVE_ROOM_GAME_STATE_CLIENT_UNAVAILABLE',
    CONTEXT_INVALID: 'LIVE_ROOM_GAME_STATE_CONTEXT_INVALID',
    CONTEXT_MISMATCH: 'LIVE_ROOM_GAME_STATE_CONTEXT_MISMATCH',
    TRANSPORT_FAILED: 'LIVE_ROOM_GAME_STATE_TRANSPORT_FAILED',
    HTTP_ERROR: 'LIVE_ROOM_GAME_STATE_HTTP_ERROR',
    RESPONSE_PARSE_FAILED: 'LIVE_ROOM_GAME_STATE_RESPONSE_PARSE_FAILED',
    CAPABILITY_UNAVAILABLE: 'LIVE_ROOM_GAME_STATE_CAPABILITY_UNAVAILABLE',
    REQUEST_ID_UNAVAILABLE: 'LIVE_ROOM_GAME_STATE_REQUEST_ID_UNAVAILABLE',
    SEMANTIC_INVALID: 'LIVE_ROOM_GAME_STATE_SEMANTIC_INVALID',
    RECONCILIATION_REQUIRED: 'LIVE_ROOM_GAME_STATE_RECONCILIATION_REQUIRED'
  });

  function isPlainObject(value) {
    return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
      Object.prototype.toString.call(value) === '[object Object]');
  }

  function exactKeys(value, expected) {
    if (!isPlainObject(value)) return false;
    var actual = Object.keys(value).sort();
    var wanted = expected.slice().sort();
    return actual.length === wanted.length && actual.every(function(key, index){
      return key === wanted[index];
    });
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

  function errorPayload(code, message, retryable, metadata) {
    return frozenCopy({
      code: String(code || ERROR_CODES.CLIENT_UNAVAILABLE),
      message: String(message || code || 'LiveRoom game-state client failed.'),
      retryable: Boolean(retryable),
      metadata: metadata == null ? null : metadata
    });
  }

  function result(success, requestId, data, error) {
    return frozenCopy({
      success: Boolean(success),
      requestId: String(requestId || ''),
      data: success ? data : null,
      error: success ? null : error
    });
  }

  function validEndpoint(value) {
    var endpoint = text(value);
    return endpoint && !/[\u0000-\u001F\u007F]/.test(endpoint) ? endpoint : '';
  }

  function normalizedId(value, maxLength) {
    return typeof value === 'string' && value && value.trim() === value &&
      value.length <= maxLength && !/[\u0000-\u001F\u007F]/.test(value);
  }

  function defaultRequestIdFactory(operation) {
    var suffix = '';
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      suffix = window.crypto.randomUUID();
    } else {
      suffix = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    }
    return 'crios-live-room-game-state-' + String(operation || 'remote') + '-' + suffix;
  }

  function createClient(options) {
    var opts = isPlainObject(options) ? options : {};
    var contract = opts.contract || window.CRIOS_REMOTE_LIVE_ROOM_GAME_STATE_CONTRACT || null;
    var model = opts.model || window.CRIOS_LIVE_ROOM_GAME_STATE_MODEL || null;
    var endpoint = validEndpoint(opts.endpoint);
    var fetchImpl = typeof opts.fetchImpl === 'function'
      ? opts.fetchImpl
      : (typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
    var requestIdFactory = typeof opts.requestIdFactory === 'function'
      ? opts.requestIdFactory
      : defaultRequestIdFactory;
    var credentialStore = isPlainObject(opts.credentialStore) ? opts.credentialStore : null;
    var timeoutMs = Number.isFinite(Number(opts.timeoutMs)) && Number(opts.timeoutMs) > 0
      ? Math.floor(Number(opts.timeoutMs))
      : 30000;
    var context = null;
    var contextError = null;
    var currentState = null;

    function validateContext(source) {
      if (!exactKeys(source, CONTEXT_KEYS)) {
        throw new Error('LiveRoom game-state context shape is invalid.');
      }
      var limits = contract && contract.limits ? contract.limits : {};
      if (!normalizedId(source.roomId, Number(limits.MAX_ROOM_ID_LENGTH || 160)) ||
          !normalizedId(source.campaignId, Number(limits.MAX_CAMPAIGN_ID_LENGTH || 160)) ||
          !normalizedId(source.publicationId, Number(limits.MAX_PUBLICATION_ID_LENGTH || 200)) ||
          !normalizedId(source.participantId, Number(limits.MAX_PARTICIPANT_ID_LENGTH || 160))) {
        throw new Error('LiveRoom game-state context identity is invalid or not normalized.');
      }
      if (!model || typeof model.validateMissionOrder !== 'function') {
        throw new Error('LiveRoom game-state model is unavailable.');
      }
      model.validateMissionOrder(source.missionOrder);
      return frozenCopy(source);
    }

    try {
      context = validateContext(opts.context);
    } catch (error) {
      contextError = errorPayload(
        ERROR_CODES.CONTEXT_INVALID,
        String(error && error.message || 'LiveRoom game-state context is invalid.'),
        false,
        null
      );
    }

    function available() {
      return Boolean(!contextError && context && contract && model && endpoint && fetchImpl &&
        credentialStore && typeof credentialStore.get === 'function' &&
        typeof contract.createGetLiveRoomGameStateRequest === 'function' &&
        typeof contract.createCompleteLiveRoomMissionRequest === 'function' &&
        typeof contract.parseResponse === 'function' &&
        typeof model.validateGameState === 'function' &&
        typeof model.reconcileGameState === 'function');
    }

    function configurationFailure(requestId) {
      if (contextError) return result(false, requestId, null, contextError);
      return result(false, requestId, null, errorPayload(
        ERROR_CODES.CLIENT_UNAVAILABLE,
        'LiveRoom game-state client is not configured.',
        false,
        null
      ));
    }

    function createRequestId(operation, supplied) {
      var explicit = text(supplied);
      if (explicit) return explicit;
      var generated = text(requestIdFactory(operation));
      if (!generated) throw new Error('requestIdFactory returned an empty id.');
      return generated;
    }

    function readCapability() {
      try {
        return credentialStore && typeof credentialStore.get === 'function'
          ? text(credentialStore.get(context.roomId, context.participantId))
          : '';
      } catch (ignore) {
        return '';
      }
    }

    async function fetchText(init) {
      var timer = null;
      var controller = null;
      var requestInit = Object.assign({}, init || {});
      if (typeof AbortController === 'function' && timeoutMs > 0) {
        controller = new AbortController();
        requestInit.signal = controller.signal;
        timer = setTimeout(function(){ controller.abort(); }, timeoutMs);
      }
      try {
        var response = await fetchImpl(endpoint, requestInit);
        if (!response || typeof response.text !== 'function') {
          return {
            ok: false,
            error: errorPayload(
              ERROR_CODES.TRANSPORT_FAILED,
              'LiveRoom game-state fetch returned an invalid response object.',
              true,
              null
            )
          };
        }
        var body = await response.text();
        if (response.ok === false) {
          var status = Number(response.status || 0);
          return {
            ok: false,
            error: errorPayload(
              ERROR_CODES.HTTP_ERROR,
              'LiveRoom game-state endpoint returned HTTP ' + status + '.',
              status === 0 || status === 408 || status === 429 || status >= 500,
              {status: status}
            )
          };
        }
        return {ok: true, text: body, error: null};
      } catch (error) {
        var aborted = Boolean(error && (error.name === 'AbortError' || error.code === 'ABORT_ERR'));
        return {
          ok: false,
          error: errorPayload(
            ERROR_CODES.TRANSPORT_FAILED,
            aborted ? 'LiveRoom game-state request timed out.' : 'LiveRoom game-state transport failed.',
            true,
            {timeout: aborted}
          )
        };
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    }

    function parseBody(body, request, requestId) {
      var raw;
      try {
        raw = JSON.parse(String(body || ''));
      } catch (error) {
        return result(false, requestId, null, errorPayload(
          ERROR_CODES.RESPONSE_PARSE_FAILED,
          'LiveRoom game-state response is not valid JSON.',
          true,
          null
        ));
      }
      var parsed = contract.parseResponse(raw, request);
      if (!parsed || parsed.accepted !== true || !parsed.response) {
        var rejected = parsed && parsed.error ? parsed.error : null;
        return result(false, requestId, null, errorPayload(
          rejected && rejected.code || ERROR_CODES.RESPONSE_PARSE_FAILED,
          rejected && rejected.message || 'LiveRoom game-state response failed contract validation.',
          false,
          null
        ));
      }
      if (!parsed.response.success) {
        return result(false, requestId, null, errorPayload(
          parsed.response.error.code,
          parsed.response.error.message,
          parsed.response.error.retryable,
          null
        ));
      }
      return result(true, requestId, parsed.response.data, null);
    }

    function reconcileIncoming(incoming, requestId) {
      try {
        model.validateGameState(incoming, context.missionOrder);
      } catch (error) {
        return {
          ok: false,
          response: result(false, requestId, null, errorPayload(
            ERROR_CODES.SEMANTIC_INVALID,
            'LiveRoom game-state response failed publication-aware validation.',
            false,
            null
          ))
        };
      }

      if (incoming.roomId !== context.roomId ||
          incoming.campaignId !== context.campaignId ||
          incoming.publicationId !== context.publicationId) {
        return {
          ok: false,
          response: result(false, requestId, null, errorPayload(
            ERROR_CODES.CONTEXT_MISMATCH,
            'LiveRoom game-state response does not match the configured room publication.',
            false,
            null
          ))
        };
      }

      if (!currentState) {
        currentState = frozenCopy(incoming);
        return {ok: true, state: currentState, stateAdvanced: true};
      }

      try {
        var reconciled = model.reconcileGameState(currentState, incoming, context.missionOrder);
        currentState = frozenCopy(reconciled.state);
        return {ok: true, state: currentState, stateAdvanced: Boolean(reconciled.changed)};
      } catch (errorReconcile) {
        return {
          ok: false,
          response: result(false, requestId, null, errorPayload(
            ERROR_CODES.RECONCILIATION_REQUIRED,
            'LiveRoom game-state snapshots are inconsistent; an authoritative read is required.',
            true,
            {requiresAuthoritativeRead: true}
          ))
        };
      }
    }

    async function execute(request, includeChanged) {
      var requestId = request && request.requestId ? request.requestId : '';
      var transport = await fetchText({
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow',
        headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify({liveRoomRequest: request})
      });
      if (!transport.ok) return result(false, requestId, null, transport.error);
      var parsed = parseBody(transport.text, request, requestId);
      if (!parsed.success) return parsed;
      var accepted = reconcileIncoming(parsed.data.gameState, requestId);
      if (!accepted.ok) return accepted.response;
      var data = {
        gameState: accepted.state,
        stateAdvanced: accepted.stateAdvanced
      };
      if (includeChanged) data.changed = parsed.data.changed;
      return result(true, requestId, data, null);
    }

    function prepareRequest(operation, suppliedRequestId) {
      var requestId;
      try {
        requestId = createRequestId(operation, suppliedRequestId);
      } catch (error) {
        return {
          ok: false,
          response: result(false, '', null, errorPayload(
            ERROR_CODES.REQUEST_ID_UNAVAILABLE,
            'LiveRoom game-state requestId generation is unavailable.',
            false,
            null
          ))
        };
      }
      if (!available()) return {ok: false, response: configurationFailure(requestId)};
      var capability = readCapability();
      if (!capability) {
        return {
          ok: false,
          response: result(false, requestId, null, errorPayload(
            ERROR_CODES.CAPABILITY_UNAVAILABLE,
            'LiveRoom capability is unavailable for this browser context.',
            false,
            null
          ))
        };
      }
      return {ok: true, requestId: requestId, capability: capability};
    }

    async function getLiveRoomGameState(callOptions) {
      var call = isPlainObject(callOptions) ? callOptions : {};
      var prepared = prepareRequest('get', call.requestId);
      if (!prepared.ok) return prepared.response;
      var request;
      try {
        request = contract.createGetLiveRoomGameStateRequest({
          roomId: context.roomId,
          participantId: context.participantId,
          capabilityToken: prepared.capability
        }, prepared.requestId);
      } catch (errorRequest) {
        return result(false, prepared.requestId, null, errorPayload(
          'INVALID_REQUEST',
          String(errorRequest && errorRequest.message || errorRequest),
          false,
          null
        ));
      }
      return execute(request, false);
    }

    async function completeLiveRoomMission(missionId, callOptions) {
      var call = isPlainObject(callOptions) ? callOptions : {};
      var prepared = prepareRequest('complete-mission', call.requestId);
      if (!prepared.ok) return prepared.response;
      var request;
      try {
        request = contract.createCompleteLiveRoomMissionRequest({
          roomId: context.roomId,
          participantId: context.participantId,
          capabilityToken: prepared.capability,
          missionId: missionId
        }, prepared.requestId);
      } catch (errorRequest) {
        return result(false, prepared.requestId, null, errorPayload(
          'INVALID_REQUEST',
          String(errorRequest && errorRequest.message || errorRequest),
          false,
          null
        ));
      }
      return execute(request, true);
    }

    return Object.freeze({
      version: VERSION,
      available: available,
      getLiveRoomGameState: getLiveRoomGameState,
      completeLiveRoomMission: completeLiveRoomMission
    });
  }

  window.CRIOS_REMOTE_LIVE_ROOM_GAME_STATE_CLIENT = Object.freeze({
    version: VERSION,
    errorCodes: ERROR_CODES,
    createClient: createClient
  });
})();

;
/* ---- js/live-room/remote/live-room-groups-client.js ---- */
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

;
/* ---- js/live-room/remote/live-room-browser-bootstrap.js ---- */
/* CRIOS LiveRoom Remote - browser composition bootstrap */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var ALLOWED_CONFIG_KEYS = Object.freeze(['endpoint', 'timeoutMs']);

  function text(value) {
    return value == null ? '' : String(value).trim();
  }

  function hasOwn(value, key) {
    return Boolean(value && Object.prototype.hasOwnProperty.call(value, key));
  }

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  function frozenError(code, message, metadata) {
    return freeze({
      code: String(code || 'LIVE_ROOM_BROWSER_BOOTSTRAP_FAILED'),
      message: String(message || code || 'LiveRoom browser bootstrap failed.'),
      metadata: metadata && typeof metadata === 'object' ? Object.assign({}, metadata) : null
    });
  }

  function selection(configured, model, client, error) {
    return Object.freeze({
      configured: Boolean(configured),
      model: model || null,
      client: client || null,
      error: error || null
    });
  }

  function resolveDefaultConfig() {
    if (typeof CRIOS_CONFIG === 'undefined' || !CRIOS_CONFIG || typeof CRIOS_CONFIG !== 'object') {
      return {present: false, value: null};
    }
    return {
      present: true,
      value: {
        endpoint: text(CRIOS_CONFIG.publicationEndpoint),
        timeoutMs: Number(CRIOS_CONFIG.publicationTimeoutMs)
      }
    };
  }

  function resolveConfig(options) {
    if (hasOwn(options, 'config')) return {present: true, value: options.config};
    return resolveDefaultConfig();
  }

  function validateConfig(config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      return frozenError('LIVE_ROOM_REMOTE_CONFIG_INVALID', 'LiveRoom remote configuration must be an object.', null);
    }

    var keys = Object.keys(config);
    var unknown = keys.filter(function(key){ return ALLOWED_CONFIG_KEYS.indexOf(key) < 0; });
    if (unknown.length) {
      return frozenError(
        'LIVE_ROOM_REMOTE_CONFIG_INVALID',
        'LiveRoom remote configuration contains unsupported keys.',
        {keys: unknown.slice().sort().join(',')}
      );
    }

    if (!text(config.endpoint)) {
      return frozenError('LIVE_ROOM_REMOTE_ENDPOINT_REQUIRED', 'LiveRoom remote endpoint is required.', null);
    }

    if (hasOwn(config, 'timeoutMs')) {
      var timeoutMs = Number(config.timeoutMs);
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        return frozenError('LIVE_ROOM_REMOTE_CONFIG_INVALID', 'timeoutMs must be a positive finite number.', null);
      }
    }

    return null;
  }

  function createClientSelection(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var configState = resolveConfig(opts);

    if (!configState.present) return selection(false, null, null, null);

    var configError = validateConfig(configState.value);
    if (configError) return selection(true, null, null, configError);

    var model = hasOwn(opts, 'model') ? opts.model : (window.CRIOS_LIVE_ROOM_MODEL || null);
    var contract = hasOwn(opts, 'contract') ? opts.contract : (window.CRIOS_REMOTE_LIVE_ROOM_CONTRACT || null);
    var clientFactory = hasOwn(opts, 'clientFactory') ? opts.clientFactory : (window.CRIOS_REMOTE_LIVE_ROOM_CLIENT || null);

    if (!model ||
        !contract ||
        !clientFactory || typeof clientFactory.createClient !== 'function') {
      return selection(
        true,
        model,
        null,
        frozenError(
          'LIVE_ROOM_REMOTE_MODULE_UNAVAILABLE',
          'LiveRoom browser modules are not available.',
          null
        )
      );
    }

    var client;
    try {
      client = clientFactory.createClient({
        contract: contract,
        endpoint: text(configState.value.endpoint),
        timeoutMs: hasOwn(configState.value, 'timeoutMs') ? Number(configState.value.timeoutMs) : undefined
      });
    } catch (error) {
      return selection(
        true,
        model,
        null,
        frozenError(
          'LIVE_ROOM_REMOTE_CLIENT_CREATE_FAILED',
          String(error && error.message || error || 'LiveRoom remote client creation failed.'),
          null
        )
      );
    }

    if (!client || typeof client.available !== 'function' || client.available() !== true ||
        typeof client.createLiveRoom !== 'function' ||
        typeof client.joinLiveRoom !== 'function' ||
        typeof client.heartbeatLiveRoom !== 'function' ||
        typeof client.getLiveRoom !== 'function') {
      return selection(
        true,
        model,
        null,
        frozenError(
          'LIVE_ROOM_REMOTE_CLIENT_INVALID',
          'LiveRoom remote client does not expose the required interface.',
          null
        )
      );
    }

    return selection(true, model, client, null);
  }

  var defaultSelection = createClientSelection({});

  window.CRIOS_LIVE_ROOM_BROWSER_BOOTSTRAP = Object.freeze({
    version: VERSION,
    createClientSelection: createClientSelection
  });
  window.CRIOS_LIVE_ROOM_BROWSER = defaultSelection;
})();

;
/* ---- js/live-room/realtime/live-room-realtime-transport.js ---- */
/* CRIOS LiveRoom Realtime - signal-only boundary transport */
(function(){
  'use strict';

  var VERSION = '1.2.0';
  var SIGNAL_TYPE = 'presence-change';
  var SIGNAL_TYPES = Object.freeze(['presence-change', 'game-state-change']);
  var MAX_TEXT_LENGTH = 160;

  function text(value){
    if (typeof value !== 'string') return '';
    var clean = value.trim();
    if (!clean || clean.length > MAX_TEXT_LENGTH || /[\u0000-\u001F\u007F]/.test(clean)) return '';
    return clean;
  }

  function normalizeSignal(roomId, signal){
    var source = signal && typeof signal === 'object' ? signal : {};
    var normalizedRoomId = text(roomId) || text(source.roomId);
    if (!normalizedRoomId) return null;

    var type = text(source.type) || SIGNAL_TYPE;
    if (SIGNAL_TYPES.indexOf(type) < 0) return null;
    var eventId = text(source.eventId || source.revision);
    if (!eventId) return null;
    var emittedAt = text(source.emittedAt);
    if (!emittedAt) emittedAt = new Date().toISOString();

    return Object.freeze({
      roomId: normalizedRoomId,
      type: type,
      eventId: eventId,
      emittedAt: emittedAt
    });
  }

  function createTransport(){
    var listenersByRoom = new Map();
    var destroyed = false;

    function subscribeRoom(roomId, callback){
      if (destroyed) return false;
      var normalizedRoomId = text(roomId);
      if (!normalizedRoomId || typeof callback !== 'function') return false;
      var roomListeners = listenersByRoom.get(normalizedRoomId);
      if (!roomListeners) {
        roomListeners = new Set();
        listenersByRoom.set(normalizedRoomId, roomListeners);
      }
      roomListeners.add(callback);
      return true;
    }

    function unsubscribeRoom(roomId){
      if (destroyed) return false;
      var normalizedRoomId = text(roomId);
      if (!normalizedRoomId) return false;
      return listenersByRoom.delete(normalizedRoomId);
    }

    function publishSignal(roomId, signal){
      if (destroyed) return false;
      var safeSignal = normalizeSignal(roomId, signal);
      if (!safeSignal) return false;
      var roomListeners = listenersByRoom.get(safeSignal.roomId);
      if (!roomListeners || roomListeners.size === 0) return true;
      roomListeners.forEach(function(listener){
        try { listener(safeSignal); } catch (ignoreListenerError) {}
      });
      return true;
    }

    function destroy(){
      if (destroyed) return;
      destroyed = true;
      listenersByRoom.clear();
    }

    return Object.freeze({
      subscribeRoom: subscribeRoom,
      unsubscribeRoom: unsubscribeRoom,
      publishSignal: publishSignal,
      destroy: destroy
    });
  }

  window.CRIOS_LIVE_ROOM_REALTIME_TRANSPORT = Object.freeze({
    version: VERSION,
    signalType: SIGNAL_TYPE,
    signalTypes: SIGNAL_TYPES,
    createTransport: createTransport,
    normalizeSignal: normalizeSignal
  });
})();

;
/* ---- js/live-room/realtime/firebase-live-room-realtime-provider.js ---- */
/* CRIOS LiveRoom Realtime - Firebase RTDB signal-only provider */
(function(){
  'use strict';

  var VERSION = '1.3.0';
  var APP_NAME = 'crios-live-room-realtime';
  var ROOT_PATH = 'liveRoomSignals';
  var SIGNAL_TYPE = 'presence-change';
  var SIGNAL_TYPES = Object.freeze(['presence-change', 'game-state-change']);
  var REQUIRED_FIREBASE_CONFIG = ['apiKey','authDomain','databaseURL','projectId','appId'];
  var MAX_TEXT_LENGTH = 160;
  var MAX_SEEN_EVENT_IDS = 512;
  var ATTACH_RETRY_MS = 2000;
  // El SDK de Firebase se descarga recién cuando una sala en vivo lo necesita, no al abrir
  // el juego. app-compat va primero; auth y database dependen de él.
  var FIREBASE_SDK_URLS = Object.freeze([
    'https://www.gstatic.com/firebasejs/12.16.0/firebase-app-compat.js',
    'https://www.gstatic.com/firebasejs/12.16.0/firebase-auth-compat.js',
    'https://www.gstatic.com/firebasejs/12.16.0/firebase-database-compat.js'
  ]);
  var sdkLoadPromise = null;

  function sdkReady(api){
    return Boolean(api && typeof api.initializeApp === 'function' && typeof api.auth === 'function' && typeof api.database === 'function');
  }

  function loadScript(url){
    return new Promise(function(resolve, reject){
      var doc = window.document;
      if (!doc || typeof doc.createElement !== 'function') { reject(new Error('Document unavailable.')); return; }
      var parent = doc.head || doc.documentElement || doc.body;
      if (!parent || typeof parent.appendChild !== 'function') { reject(new Error('Document unavailable.')); return; }
      var script = doc.createElement('script');
      script.src = url;
      script.async = false;
      script.onload = function(){ resolve(); };
      script.onerror = function(){
        try { if (script.parentNode) script.parentNode.removeChild(script); } catch (ignoreRemoveError) {}
        reject(new Error('Firebase SDK failed to load.'));
      };
      parent.appendChild(script);
    });
  }

  function loadFirebaseSdk(){
    if (sdkReady(window.firebase)) return Promise.resolve(window.firebase);
    if (!sdkLoadPromise) {
      var attempt = loadScript(FIREBASE_SDK_URLS[0]).then(function(){
        return Promise.all([loadScript(FIREBASE_SDK_URLS[1]), loadScript(FIREBASE_SDK_URLS[2])]);
      }).then(function(){
        if (!sdkReady(window.firebase)) throw new Error('Firebase SDK is incomplete.');
        return window.firebase;
      });
      sdkLoadPromise = attempt;
      // Si la descarga falla, el próximo reintento de conexión vuelve a intentarla.
      attempt.catch(function(){ if (sdkLoadPromise === attempt) sdkLoadPromise = null; });
    }
    return sdkLoadPromise;
  }

  function text(value){
    if (typeof value !== 'string') return '';
    var clean = value.trim();
    if (!clean || clean.length > MAX_TEXT_LENGTH || /[\u0000-\u001F\u007F]/.test(clean)) return '';
    return clean;
  }

  function firebaseKey(value){
    var clean = text(value);
    return clean && !/[.#$\[\]\/]/.test(clean) ? clean : '';
  }

  function isCompleteConfig(config){
    if (!config || config.provider !== 'firebase' || !config.firebase || typeof config.firebase !== 'object') return false;
    return REQUIRED_FIREBASE_CONFIG.every(function(name){ return Boolean(text(config.firebase[name])); });
  }

  function signalPayload(signal){
    var source = signal && typeof signal === 'object' ? signal : {};
    var type = text(source.type);
    var eventId = text(source.eventId);
    var emittedAt = text(source.emittedAt);
    if (SIGNAL_TYPES.indexOf(type) < 0 || !eventId || !emittedAt) return null;
    return Object.freeze({type:type,eventId:eventId,emittedAt:emittedAt});
  }

  function createTransport(config, dependencies){
    var deps = dependencies && typeof dependencies === 'object' ? dependencies : {};
    var rooms = new Map();
    var connectionPromise = null;
    var destroyed = false;
    var setTimeoutImpl = typeof deps.setTimeoutImpl === 'function' ? deps.setTimeoutImpl : (typeof window.setTimeout === 'function' ? window.setTimeout.bind(window) : null);
    var clearTimeoutImpl = typeof deps.clearTimeoutImpl === 'function' ? deps.clearTimeoutImpl : (typeof window.clearTimeout === 'function' ? window.clearTimeout.bind(window) : function(){});

    function firebaseApi(){ return deps.firebase || window.firebase || null; }

    function resolveFirebase(){
      var api = firebaseApi();
      if (api) return Promise.resolve(api);
      var loader = typeof deps.loadFirebaseSdk === 'function' ? deps.loadFirebaseSdk : loadFirebaseSdk;
      return Promise.resolve().then(loader).then(function(){ return firebaseApi(); }, function(){ return null; });
    }

    function awaitAnonymous(auth){
      if (!auth || typeof auth.signInAnonymously !== 'function') return Promise.resolve(null);
      try { return Promise.resolve(auth.signInAnonymously()).catch(function(){ return null; }); }
      catch (ignoreAuthError) { return Promise.resolve(null); }
    }

    function connect(){
      if (connectionPromise) return connectionPromise;
      var attempt = resolveFirebase().then(function(firebase){
        if (destroyed || !isCompleteConfig(config) || !firebase || typeof firebase.initializeApp !== 'function') return null;
        var app = null;
        if (typeof firebase.app === 'function') {
          try { app = firebase.app(APP_NAME); } catch (ignoreMissingApp) {}
        }
        if (!app) app = firebase.initializeApp(config.firebase, APP_NAME);
        if (!app || typeof app.auth !== 'function' || typeof app.database !== 'function') return null;
        var auth = app.auth();
        var database = app.database();
        if (!auth || !database || typeof database.ref !== 'function') return null;
        var credential = auth.currentUser ? {user:auth.currentUser} : awaitAnonymous(auth);
        return Promise.resolve(credential).then(function(resolved){
          var user = resolved && resolved.user || auth.currentUser;
          var uid = user && firebaseKey(user.uid);
          return uid ? {database:database,uid:uid} : null;
        });
      }).catch(function(){ return null; });
      connectionPromise = attempt;
      attempt.then(function(result){
        if (!result && connectionPromise === attempt) connectionPromise = null;
      }, function(){
        if (connectionPromise === attempt) connectionPromise = null;
      });
      return attempt;
    }

    function rememberEvent(room, eventId){
      if (room.seenEventIds.has(eventId)) return false;
      room.seenEventIds.add(eventId);
      room.seenEventOrder.push(eventId);
      while (room.seenEventOrder.length > MAX_SEEN_EVENT_IDS) {
        room.seenEventIds.delete(room.seenEventOrder.shift());
      }
      return true;
    }

    function dispatch(roomId, room, snapshot){
      var value = null;
      try { value = snapshot && typeof snapshot.val === 'function' ? snapshot.val() : null; } catch (ignoreSnapshot) {}
      var safeSignal = signalPayload(value);
      if (!safeSignal || !rememberEvent(room, safeSignal.eventId)) return;
      var delivered = Object.freeze({roomId:roomId,type:safeSignal.type,eventId:safeSignal.eventId,emittedAt:safeSignal.emittedAt});
      room.callbacks.forEach(function(callback){
        try { callback(delivered); } catch (ignoreCallbackError) {}
      });
    }

    function scheduleAttachRetry(roomId, room){
      if (destroyed || !setTimeoutImpl || rooms.get(roomId) !== room || room.retryTimer !== null) return;
      room.retryTimer = setTimeoutImpl(function(){
        room.retryTimer = null;
        attach(roomId, room);
      }, ATTACH_RETRY_MS);
    }

    function attach(roomId, room){
      connect().then(function(connection){
        if (destroyed || rooms.get(roomId) !== room) return;
        if (!connection) { scheduleAttachRetry(roomId, room); return; }
        var ref = connection.database.ref(ROOT_PATH + '/' + roomId);
        if (!ref || typeof ref.on !== 'function') { scheduleAttachRetry(roomId, room); return; }
        room.ref = ref;
        room.onAdded = function(snapshot){ dispatch(roomId, room, snapshot); };
        room.onChanged = function(snapshot){ dispatch(roomId, room, snapshot); };
        try {
          ref.on('child_added', room.onAdded);
          ref.on('child_changed', room.onChanged);
        } catch (ignoreListenError) {
          detachRef(room);
          scheduleAttachRetry(roomId, room);
        }
      }).catch(function(){ scheduleAttachRetry(roomId, room); });
    }

    function detachRef(room){
      if (!room || !room.ref || typeof room.ref.off !== 'function') return;
      try { room.ref.off('child_added', room.onAdded); } catch (ignoreAddedOff) {}
      try { room.ref.off('child_changed', room.onChanged); } catch (ignoreChangedOff) {}
      room.ref = null;
      room.onAdded = null;
      room.onChanged = null;
    }

    function detach(room){
      if (!room) return;
      if (room.retryTimer !== null) {
        try { clearTimeoutImpl(room.retryTimer); } catch (ignoreRetryClear) {}
        room.retryTimer = null;
      }
      detachRef(room);
    }

    function subscribeRoom(roomId, callback){
      if (destroyed || !isCompleteConfig(config) || typeof callback !== 'function') return false;
      var safeRoomId = firebaseKey(roomId);
      if (!safeRoomId) return false;
      var room = rooms.get(safeRoomId);
      if (!room) {
        room = {callbacks:new Set(),seenEventIds:new Set(),seenEventOrder:[],ref:null,onAdded:null,onChanged:null,retryTimer:null};
        rooms.set(safeRoomId, room);
        attach(safeRoomId, room);
      }
      room.callbacks.add(callback);
      return true;
    }

    function unsubscribeRoom(roomId){
      if (destroyed) return false;
      var safeRoomId = firebaseKey(roomId);
      var room = safeRoomId && rooms.get(safeRoomId);
      if (!room) return false;
      detach(room);
      rooms.delete(safeRoomId);
      return true;
    }

    function publishSignal(roomId, signal){
      if (destroyed || !isCompleteConfig(config)) return false;
      var safeRoomId = firebaseKey(roomId);
      var safeSignal = signalPayload(signal);
      if (!safeRoomId || !safeSignal) return false;
      connect().then(function(connection){
        if (destroyed || !connection) return;
        var ref = connection.database.ref(ROOT_PATH + '/' + safeRoomId + '/' + connection.uid);
        if (ref && typeof ref.set === 'function') {
          try { Promise.resolve(ref.set(safeSignal)).catch(function(){}); } catch (ignoreWriteError) {}
        }
      }).catch(function(){});
      return true;
    }

    function destroy(){
      if (destroyed) return;
      destroyed = true;
      rooms.forEach(detach);
      rooms.clear();
      connectionPromise = null;
    }

    return Object.freeze({
      subscribeRoom:subscribeRoom,
      unsubscribeRoom:unsubscribeRoom,
      publishSignal:publishSignal,
      destroy:destroy
    });
  }

  window.CRIOS_FIREBASE_LIVE_ROOM_REALTIME_PROVIDER = Object.freeze({
    version:VERSION,
    rootPath:ROOT_PATH,
    signalType:SIGNAL_TYPE,
    signalTypes:SIGNAL_TYPES,
    attachRetryMs:ATTACH_RETRY_MS,
    sdkUrls:FIREBASE_SDK_URLS,
    loadFirebaseSdk:loadFirebaseSdk,
    maxSeenEventIds:MAX_SEEN_EVENT_IDS,
    isCompleteConfig:isCompleteConfig,
    signalPayload:signalPayload,
    createTransport:createTransport
  });
})();

;
/* ---- js/runtime/launch/runtime-launch-contract.js ---- */
/* CRIOS Runtime — pure launch request contract */
(function(){
  'use strict';

  var VERSION = '1.1.0';
  var MODES = Object.freeze({
    LEGACY: 'legacy',
    PUBLISHED: 'published'
  });
  var PARAMETERS = Object.freeze({
    SOURCE: 'source',
    CAMPAIGN_ID: 'campaignId',
    PUBLICATION_ID: 'publicationId'
  });
  var ERROR_CODES = Object.freeze({
    MALFORMED_QUERY: 'MALFORMED_QUERY',
    DUPLICATE_PARAMETER: 'DUPLICATE_PARAMETER',
    SOURCE_REQUIRED: 'SOURCE_REQUIRED',
    INVALID_SOURCE: 'INVALID_SOURCE',
    UNSUPPORTED_SOURCE: 'UNSUPPORTED_SOURCE',
    CAMPAIGN_ID_REQUIRED: 'CAMPAIGN_ID_REQUIRED',
    CAMPAIGN_ID_NOT_ALLOWED: 'CAMPAIGN_ID_NOT_ALLOWED',
    INVALID_CAMPAIGN_ID: 'INVALID_CAMPAIGN_ID',
    PUBLICATION_ID_REQUIRED: 'PUBLICATION_ID_REQUIRED',
    PUBLICATION_ID_NOT_ALLOWED: 'PUBLICATION_ID_NOT_ALLOWED',
    INVALID_PUBLICATION_ID: 'INVALID_PUBLICATION_ID'
  });
  var CONSTANTS = Object.freeze({
    modes: MODES,
    parameters: PARAMETERS,
    errorCodes: ERROR_CODES,
    maxCampaignIdLength: 160,
    maxPublicationIdLength: 200
  });
  var RESOLUTION_KEYS = ['success', 'request', 'error'];
  var REQUEST_KEYS = ['explicit', 'sourceMode', 'campaignId', 'publicationId'];
  var ERROR_KEYS = ['code', 'message', 'parameter'];

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    var prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function exactKeys(value, expected) {
    if (!isPlainObject(value)) return false;
    var actual = Object.keys(value).sort();
    var sorted = expected.slice().sort();
    if (actual.length !== sorted.length) return false;
    for (var index = 0; index < actual.length; index += 1) {
      if (actual[index] !== sorted[index]) return false;
    }
    return true;
  }

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ deepFreeze(value[key]); });
    return Object.freeze(value);
  }

  function createRequest(explicit, sourceMode, campaignId, publicationId) {
    return deepFreeze({
      explicit: Boolean(explicit),
      sourceMode: sourceMode == null ? null : String(sourceMode),
      campaignId: campaignId == null ? null : String(campaignId),
      publicationId: publicationId == null ? null : String(publicationId)
    });
  }

  function createError(code, message, parameter) {
    return deepFreeze({
      code: String(code),
      message: String(message || code),
      parameter: parameter == null ? null : String(parameter)
    });
  }

  function createResolution(success, request, error) {
    return deepFreeze({
      success: Boolean(success),
      request: request == null ? null : request,
      error: error == null ? null : error
    });
  }

  function failure(code, message, parameter) {
    return createResolution(false, null, createError(code, message, parameter));
  }

  function decodeComponent(value) {
    return decodeURIComponent(String(value).replace(/\+/g, ' '));
  }

  function parseKnownParameters(search) {
    var raw = search == null ? '' : String(search).trim();
    if (raw === '' || raw === '?') return { success: true, values: Object.create(null), counts: Object.create(null) };
    if (raw.charAt(0) === '?') raw = raw.slice(1);
    if (raw.indexOf('#') >= 0) {
      return { success: false, error: failure(ERROR_CODES.MALFORMED_QUERY, 'Launch query must not contain a fragment.', null) };
    }

    var values = Object.create(null);
    var counts = Object.create(null);
    var pairs = raw.split('&');

    try {
      for (var index = 0; index < pairs.length; index += 1) {
        if (pairs[index] === '') continue;
        var separator = pairs[index].indexOf('=');
        var rawKey = separator >= 0 ? pairs[index].slice(0, separator) : pairs[index];
        var rawValue = separator >= 0 ? pairs[index].slice(separator + 1) : '';
        var key = decodeComponent(rawKey);
        if (key !== PARAMETERS.SOURCE && key !== PARAMETERS.CAMPAIGN_ID && key !== PARAMETERS.PUBLICATION_ID) continue;
        counts[key] = (counts[key] || 0) + 1;
        if (counts[key] > 1) {
          return { success: false, error: failure(ERROR_CODES.DUPLICATE_PARAMETER, 'Launch parameter must appear only once.', key) };
        }
        values[key] = decodeComponent(rawValue);
      }
    } catch (error) {
      return { success: false, error: failure(ERROR_CODES.MALFORMED_QUERY, 'Launch query contains invalid percent encoding.', null) };
    }

    return { success: true, values: values, counts: counts };
  }

  function normalizeIdentifier(value, maxLength) {
    if (typeof value !== 'string') return null;
    var normalized = value.trim();
    if (!normalized) return null;
    if (normalized.length > maxLength) return null;
    if (/[\u0000-\u001F\u007F]/.test(normalized)) return null;
    return normalized;
  }

  function normalizeCampaignId(value) {
    return normalizeIdentifier(value, CONSTANTS.maxCampaignIdLength);
  }

  function normalizePublicationId(value) {
    return normalizeIdentifier(value, CONSTANTS.maxPublicationIdLength);
  }

  function resolveLaunchRequest(search) {
    var parsed = parseKnownParameters(search);
    if (!parsed.success) return parsed.error;

    var hasSource = Boolean(parsed.counts[PARAMETERS.SOURCE]);
    var hasCampaignId = Boolean(parsed.counts[PARAMETERS.CAMPAIGN_ID]);
    var hasPublicationId = Boolean(parsed.counts[PARAMETERS.PUBLICATION_ID]);

    if (!hasSource && !hasCampaignId && !hasPublicationId) {
      return createResolution(true, createRequest(false, null, null, null), null);
    }
    if (!hasSource && (hasCampaignId || hasPublicationId)) {
      return failure(ERROR_CODES.SOURCE_REQUIRED, 'source is required when a published launch identifier is present.', PARAMETERS.SOURCE);
    }

    var sourceMode = String(parsed.values[PARAMETERS.SOURCE] || '').trim();
    if (!sourceMode) {
      return failure(ERROR_CODES.INVALID_SOURCE, 'source must not be empty.', PARAMETERS.SOURCE);
    }
    if (sourceMode !== MODES.LEGACY && sourceMode !== MODES.PUBLISHED) {
      return failure(ERROR_CODES.UNSUPPORTED_SOURCE, 'source must be legacy or published.', PARAMETERS.SOURCE);
    }

    if (sourceMode === MODES.LEGACY) {
      if (hasCampaignId) {
        return failure(ERROR_CODES.CAMPAIGN_ID_NOT_ALLOWED, 'campaignId is not allowed for legacy launches.', PARAMETERS.CAMPAIGN_ID);
      }
      if (hasPublicationId) {
        return failure(ERROR_CODES.PUBLICATION_ID_NOT_ALLOWED, 'publicationId is not allowed for legacy launches.', PARAMETERS.PUBLICATION_ID);
      }
      return createResolution(true, createRequest(true, MODES.LEGACY, null, null), null);
    }

    if (!hasCampaignId) {
      return failure(ERROR_CODES.CAMPAIGN_ID_REQUIRED, 'campaignId is required for published launches.', PARAMETERS.CAMPAIGN_ID);
    }
    var campaignId = normalizeCampaignId(parsed.values[PARAMETERS.CAMPAIGN_ID]);
    if (!campaignId) {
      return failure(ERROR_CODES.INVALID_CAMPAIGN_ID, 'campaignId is invalid.', PARAMETERS.CAMPAIGN_ID);
    }

    if (!hasPublicationId) {
      return failure(ERROR_CODES.PUBLICATION_ID_REQUIRED, 'publicationId is required for published launches.', PARAMETERS.PUBLICATION_ID);
    }
    var publicationId = normalizePublicationId(parsed.values[PARAMETERS.PUBLICATION_ID]);
    if (!publicationId) {
      return failure(ERROR_CODES.INVALID_PUBLICATION_ID, 'publicationId is invalid.', PARAMETERS.PUBLICATION_ID);
    }

    return createResolution(true, createRequest(true, MODES.PUBLISHED, campaignId, publicationId), null);
  }

  function invalidCampaignIdError() {
    var error = new Error('campaignId is invalid.');
    error.code = ERROR_CODES.INVALID_CAMPAIGN_ID;
    error.parameter = PARAMETERS.CAMPAIGN_ID;
    return error;
  }

  function invalidPublicationIdError() {
    var error = new Error('publicationId is invalid.');
    error.code = ERROR_CODES.INVALID_PUBLICATION_ID;
    error.parameter = PARAMETERS.PUBLICATION_ID;
    return error;
  }

  function buildPublishedLaunchSearch(campaignId, publicationId) {
    var normalizedCampaign = normalizeCampaignId(campaignId);
    if (!normalizedCampaign) throw invalidCampaignIdError();
    var normalizedPublication = normalizePublicationId(publicationId);
    if (!normalizedPublication) throw invalidPublicationIdError();
    return '?' + PARAMETERS.SOURCE + '=' + MODES.PUBLISHED +
      '&' + PARAMETERS.CAMPAIGN_ID + '=' + encodeURIComponent(normalizedCampaign) +
      '&' + PARAMETERS.PUBLICATION_ID + '=' + encodeURIComponent(normalizedPublication);
  }

  function buildLegacyLaunchSearch() {
    return '?' + PARAMETERS.SOURCE + '=' + MODES.LEGACY;
  }

  function isLaunchResolution(value) {
    if (!exactKeys(value, RESOLUTION_KEYS) || typeof value.success !== 'boolean') return false;
    if (!Object.isFrozen(value)) return false;
    if (value.success) {
      if (value.error !== null || !exactKeys(value.request, REQUEST_KEYS) || !Object.isFrozen(value.request)) return false;
      if (typeof value.request.explicit !== 'boolean') return false;
      if (value.request.sourceMode !== null && value.request.sourceMode !== MODES.LEGACY && value.request.sourceMode !== MODES.PUBLISHED) return false;
      if (value.request.sourceMode === MODES.PUBLISHED) {
        if (normalizeCampaignId(value.request.campaignId) !== value.request.campaignId) return false;
        if (normalizePublicationId(value.request.publicationId) !== value.request.publicationId) return false;
      } else if (value.request.campaignId !== null || value.request.publicationId !== null) {
        return false;
      }
      if (!value.request.explicit && (value.request.sourceMode !== null || value.request.campaignId !== null || value.request.publicationId !== null)) return false;
      if (value.request.explicit && value.request.sourceMode === null) return false;
      return true;
    }
    return value.request === null && exactKeys(value.error, ERROR_KEYS) && Object.isFrozen(value.error) &&
      typeof value.error.code === 'string' && typeof value.error.message === 'string' &&
      (value.error.parameter === null || typeof value.error.parameter === 'string');
  }

  window.CRIOS_RUNTIME_LAUNCH = Object.freeze({
    version: VERSION,
    constants: CONSTANTS,
    resolveLaunchRequest: resolveLaunchRequest,
    buildPublishedLaunchSearch: buildPublishedLaunchSearch,
    buildLegacyLaunchSearch: buildLegacyLaunchSearch,
    isLaunchResolution: isLaunchResolution
  });
})();

;
/* ---- js/runtime/launch/runtime-launch-selection.js ---- */
/* CRIOS Runtime — launch selection policy */
(function(){
  'use strict';

  var VERSION='1.1.0';
  var ERROR_CODES=Object.freeze({
    LAUNCH_CONTRACT_UNAVAILABLE:'LAUNCH_CONTRACT_UNAVAILABLE',
    INVALID_RUNTIME_CAMPAIGN_MODE:'INVALID_RUNTIME_CAMPAIGN_MODE'
  });
  var KEYS=['explicit','blocked','sourceMode','campaignId','publicationId','error'];
  var ERROR_KEYS=['code','message','parameter'];

  function isPlainObject(value){
    if(!value||typeof value!=='object'||Array.isArray(value))return false;
    var prototype=Object.getPrototypeOf(value);
    return prototype===Object.prototype||prototype===null;
  }
  function exactKeys(value,expected){
    if(!isPlainObject(value))return false;
    var actual=Object.keys(value).sort();
    var sorted=expected.slice().sort();
    return actual.length===sorted.length&&actual.every(function(key,index){return key===sorted[index];});
  }
  function createError(code,message,parameter){
    return Object.freeze({code:String(code),message:String(message||code),parameter:parameter==null?null:String(parameter)});
  }
  function createSelection(explicit,blocked,sourceMode,campaignId,publicationId,error){
    return Object.freeze({
      explicit:Boolean(explicit),
      blocked:Boolean(blocked),
      sourceMode:sourceMode==null?null:String(sourceMode),
      campaignId:campaignId==null?null:String(campaignId),
      publicationId:publicationId==null?null:String(publicationId),
      error:error==null?null:error
    });
  }
  function knownLaunchParameters(search){
    return /(?:^|[?&])(?:source|campaignId|publicationId)(?:=|&|$)/.test(search==null?'':String(search));
  }
  function validMode(value){return value==='legacy'||value==='published';}
  function blocked(error){return createSelection(false,true,null,null,null,error);}

  function selectRuntimeLaunch(configuredMode,search,launchApi){
    var api=arguments.length>=3?launchApi:(window.CRIOS_RUNTIME_LAUNCH||null);
    var query=search==null?'':String(search);

    if(!api||typeof api.resolveLaunchRequest!=='function'){
      if(knownLaunchParameters(query)){
        return blocked(createError(ERROR_CODES.LAUNCH_CONTRACT_UNAVAILABLE,'Launch contract is unavailable.',null));
      }
      if(!validMode(configuredMode)){
        return blocked(createError(ERROR_CODES.INVALID_RUNTIME_CAMPAIGN_MODE,'Configured runtime campaign mode is invalid.',null));
      }
      return createSelection(false,false,configuredMode,null,null,null);
    }

    var resolution=api.resolveLaunchRequest(query);
    if(!resolution||!resolution.success){
      return blocked(resolution&&resolution.error?resolution.error:createError(ERROR_CODES.LAUNCH_CONTRACT_UNAVAILABLE,'Launch request could not be resolved.',null));
    }

    var request=resolution.request;
    var selectedMode=request.explicit?request.sourceMode:configuredMode;
    if(!validMode(selectedMode)){
      return blocked(createError(ERROR_CODES.INVALID_RUNTIME_CAMPAIGN_MODE,'Configured runtime campaign mode is invalid.',null));
    }

    return createSelection(
      request.explicit,
      false,
      selectedMode,
      request.explicit&&selectedMode==='published'?request.campaignId:null,
      request.explicit&&selectedMode==='published'?request.publicationId:null,
      null
    );
  }

  function isRuntimeLaunchSelection(value){
    if(!exactKeys(value,KEYS)||!Object.isFrozen(value))return false;
    if(typeof value.explicit!=='boolean'||typeof value.blocked!=='boolean')return false;
    if(value.blocked){
      return value.sourceMode===null&&value.campaignId===null&&value.publicationId===null&&value.explicit===false&&
        exactKeys(value.error,ERROR_KEYS)&&Object.isFrozen(value.error)&&typeof value.error.code==='string';
    }
    if(value.error!==null||!validMode(value.sourceMode))return false;
    if(value.sourceMode==='published'&&value.explicit){
      return typeof value.campaignId==='string'&&value.campaignId.length>0&&
        typeof value.publicationId==='string'&&value.publicationId.length>0;
    }
    return value.campaignId===null&&value.publicationId===null;
  }

  window.CRIOS_RUNTIME_LAUNCH_SELECTION=Object.freeze({
    version:VERSION,
    errorCodes:ERROR_CODES,
    selectRuntimeLaunch:selectRuntimeLaunch,
    isRuntimeLaunchSelection:isRuntimeLaunchSelection
  });
})();

/* CRIOS bundle runtime-live-room (sloppy), generado por tools/build-runtime-bundles.js. No editar a mano.
 * Primer archivo: js/live-room/live-room-model.js */
