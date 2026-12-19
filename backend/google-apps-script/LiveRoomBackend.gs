const CRIOS_LIVE_ROOM_PROTOCOL_VERSION = '1.0';
const CRIOS_LIVE_ROOM_IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const CRIOS_LIVE_ROOM_PRESENCE_ACTIVE_TIMEOUT_MS = 5 * 60 * 1000;
const CRIOS_LIVE_ROOM_MAX_PARTICIPANTS = 64;
const CRIOS_LIVE_ROOM_CAPABILITY_MIN_LENGTH = 32;
const CRIOS_LIVE_ROOM_CAPABILITY_MAX_LENGTH = 256;
const CRIOS_LIVE_ROOM_EXPIRED_MESSAGE = 'Esta sesión finalizó por inactividad.';
const CRIOS_LIVE_ROOM_LOCK_WAIT_MS = 10000;
// El latido espera el turno poco tiempo: si no lo consigue, igual marca la presencia del
// alumno (solo escribe la hora en su propia fila) sin tocar la sala. Con 25 alumnos
// mandando el latido a la vez, antes la mitad fallaba con "ocupado" (T2, 2026-12-17).
const CRIOS_LIVE_ROOM_HEARTBEAT_LOCK_WAIT_MS = 1500;
const CRIOS_LIVE_ROOM_BUSY_MESSAGE = 'LiveRoom is busy. Retry shortly.';
// Latido liviano: la sala solo se reescribe si su última actividad guardada tiene más de
// un minuto. Con un latido cada 2 minutos por participante, la sala sigue renovándose
// mientras haya alguien conectado, sin una escritura por cada latido de cada alumno.
const CRIOS_LIVE_ROOM_HEARTBEAT_ROOM_TOUCH_MIN_MS = 60 * 1000;
// Los latidos procesados se recuerdan en caché (para reintentos idempotentes) en lugar de
// agregar una fila por latido a CRIOS_SALA_SOLICITUDES.
const CRIOS_LIVE_ROOM_REPLAY_CACHE_PREFIX = 'CRIOS_LR_REQ_V1_';
const CRIOS_LIVE_ROOM_REPLAY_CACHE_SECONDS = 6 * 60 * 60;

const CRIOS_LIVE_ROOM_OPERATIONS = Object.freeze({
  CREATE: 'createLiveRoom',
  JOIN: 'joinLiveRoom',
  HEARTBEAT: 'heartbeatLiveRoom',
  GET: 'getLiveRoom',
  GET_ROSTER: 'getLiveRoomRoster',
  // Sala de espera: el docente inicia el juego y los alumnos consultan si ya empezó.
  START: 'startLiveRoom',
  GET_START: 'getLiveRoomStart'
});

const CRIOS_LIVE_ROOM_ERROR_CODES = Object.freeze({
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

const CRIOS_LIVE_ROOM_SHEETS = Object.freeze({
  ROOMS: 'CRIOS_SALAS',
  PRESENCES: 'CRIOS_SALA_PRESENCIAS',
  REQUESTS: 'CRIOS_SALA_SOLICITUDES',
  STARTS: 'CRIOS_SALA_INICIOS'
});

const CRIOS_LIVE_ROOM_HEADERS = Object.freeze({
  ROOMS: Object.freeze([
    'ROOM_ID',
    'CAMPAIGN_ID',
    'PUBLICATION_ID',
    'CREATED_AT',
    'LAST_ACTIVITY_AT',
    'EXPIRES_AT',
    'STATUS'
  ]),
  PRESENCES: Object.freeze([
    'ROOM_ID',
    'PARTICIPANT_ID',
    'ROLE',
    'JOINED_AT',
    'LAST_SEEN_AT',
    'CAPABILITY_SHA256'
  ]),
  REQUESTS: Object.freeze([
    'REQUEST_ID',
    'OPERATION',
    'REQUEST_HASH',
    'RESPONSE_JSON',
    'CREATED_AT'
  ]),
  STARTS: Object.freeze([
    'ROOM_ID',
    'STARTED_AT',
    'STARTED_BY'
  ])
});
// Un inicio no cambia nunca: una vez leído se recuerda en caché y las consultas de los
// alumnos en espera ya no tocan la planilla.
const CRIOS_LIVE_ROOM_START_CACHE_PREFIX = 'CRIOS_LR_START_V1_';

function esObjetoPlanoLiveRoomRemota(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return false;
  const prototipo = Object.getPrototypeOf(valor);
  return prototipo === Object.prototype || prototipo === null;
}

function clavesExactasLiveRoomRemota(valor, esperadas) {
  if (!esObjetoPlanoLiveRoomRemota(valor)) return false;
  const actuales = Object.keys(valor).sort();
  const objetivo = esperadas.slice().sort();
  return actuales.length === objetivo.length && actuales.every((clave, indice) => clave === objetivo[indice]);
}

function cadenaNormalizadaLiveRoomRemota(valor, maximo) {
  if (typeof valor !== 'string') return null;
  const limpia = valor.trim();
  if (!limpia || limpia !== valor || limpia.length > maximo || /[\u0000-\u001F\u007F]/.test(limpia)) return null;
  return limpia;
}

function capabilityValidaLiveRoomRemota(valor) {
  return typeof valor === 'string' &&
    valor.length >= CRIOS_LIVE_ROOM_CAPABILITY_MIN_LENGTH &&
    valor.length <= CRIOS_LIVE_ROOM_CAPABILITY_MAX_LENGTH &&
    valor.trim() === valor &&
    !/[\u0000-\u001F\u007F]/.test(valor);
}

function ordenarRecursivamenteLiveRoomRemota(valor) {
  if (valor === null || typeof valor === 'string' || typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) throw new Error('LiveRoom request contains a non-finite number.');
    return valor;
  }
  if (Array.isArray(valor)) return valor.map(ordenarRecursivamenteLiveRoomRemota);
  if (!esObjetoPlanoLiveRoomRemota(valor)) throw new Error('LiveRoom request contains an unsupported value.');
  const salida = {};
  Object.keys(valor).sort().forEach(clave => {
    if (clave === '__proto__' || clave === 'prototype' || clave === 'constructor') {
      throw new Error('LiveRoom request contains a dangerous key.');
    }
    salida[clave] = ordenarRecursivamenteLiveRoomRemota(valor[clave]);
  });
  return salida;
}

function sha256LiveRoomRemota(texto) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    texto,
    Utilities.Charset.UTF_8
  );
  return bytes.map(byte => {
    const normalizado = byte < 0 ? byte + 256 : byte;
    return normalizado.toString(16).padStart(2, '0');
  }).join('');
}

function compararConstanteLiveRoomRemota(a, b) {
  const izquierda = String(a == null ? '' : a);
  const derecha = String(b == null ? '' : b);
  let diferencia = izquierda.length ^ derecha.length;
  const largo = Math.max(izquierda.length, derecha.length);
  for (let indice = 0; indice < largo; indice += 1) {
    diferencia |= (indice < izquierda.length ? izquierda.charCodeAt(indice) : 0) ^
      (indice < derecha.length ? derecha.charCodeAt(indice) : 0);
  }
  return diferencia === 0;
}

function hashSolicitudLiveRoomRemota(solicitud) {
  return sha256LiveRoomRemota(JSON.stringify(ordenarRecursivamenteLiveRoomRemota(solicitud)));
}

// Memoria corta de hashes de capability: el hash se calcula antes de pedir el candado y,
// dentro de la sección crítica, se reutiliza sin volver a calcularlo.
const CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO = new Map();
const CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO_MAX = 16;

function hashCapabilityLiveRoomRemota(capabilityToken) {
  const clave = String(capabilityToken);
  if (CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO.has(clave)) return CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO.get(clave);
  const hash = sha256LiveRoomRemota(clave);
  if (CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO.size >= CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO_MAX) {
    CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO.delete(CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO.keys().next().value);
  }
  CRIOS_LIVE_ROOM_CAPABILITY_HASH_MEMO.set(clave, hash);
  return hash;
}

// Trabajo puro o de solo lectura que no necesita el candado global: se hace antes de
// pedirlo para que la sección crítica dure lo menos posible.
function prepararSolicitudLiveRoomRemota(libro, solicitud) {
  const preparado = {requestHash: hashSolicitudLiveRoomRemota(solicitud), publicacion: undefined};
  if (solicitud.payload && typeof solicitud.payload.capabilityToken === 'string') {
    hashCapabilityLiveRoomRemota(solicitud.payload.capabilityToken);
  }
  buscarReplayPrevioLiveRoomRemota(libro, solicitud);
  if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.CREATE && typeof leerPublicacionVerificadaRemota === 'function') {
    // Las publicaciones son inmutables: verificarlas fuera del candado no cambia el resultado.
    preparado.publicacion = leerPublicacionVerificadaRemota(libro, solicitud.payload.publicationId);
  }
  return preparado;
}

function ahoraIsoLiveRoomRemota() {
  return new Date().toISOString();
}

function expiracionDesdeActividadLiveRoomRemota(activityAt) {
  return new Date(Date.parse(activityAt) + CRIOS_LIVE_ROOM_IDLE_TIMEOUT_MS).toISOString();
}

function crearRespuestaLiveRoomRemota(solicitud, exito, datos, codigo, mensaje, reintentable) {
  const operacion = solicitud && typeof solicitud.operation === 'string' ? solicitud.operation : CRIOS_LIVE_ROOM_OPERATIONS.GET;
  const requestId = solicitud && cadenaNormalizadaLiveRoomRemota(solicitud.requestId, 160)
    ? solicitud.requestId
    : 'invalid-request';
  return {
    protocolVersion: CRIOS_LIVE_ROOM_PROTOCOL_VERSION,
    operation: operacion,
    requestId: requestId,
    success: Boolean(exito),
    data: exito ? datos : null,
    error: exito ? null : {
      code: codigo || CRIOS_LIVE_ROOM_ERROR_CODES.SERVER_ERROR,
      message: String(mensaje || codigo || 'LiveRoom server error.'),
      retryable: Boolean(reintentable)
    }
  };
}

function validarSolicitudLiveRoomRemota(solicitud) {
  if (!clavesExactasLiveRoomRemota(solicitud, ['protocolVersion', 'operation', 'requestId', 'payload'])) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'LiveRoom request envelope shape is invalid.'};
  }
  if (solicitud.protocolVersion !== CRIOS_LIVE_ROOM_PROTOCOL_VERSION) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.UNSUPPORTED_PROTOCOL, message: 'LiveRoom protocolVersion is unsupported.'};
  }
  if (!Object.keys(CRIOS_LIVE_ROOM_OPERATIONS).some(clave => CRIOS_LIVE_ROOM_OPERATIONS[clave] === solicitud.operation)) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.UNSUPPORTED_OPERATION, message: 'LiveRoom operation is unsupported.'};
  }
  if (cadenaNormalizadaLiveRoomRemota(solicitud.requestId, 160) !== solicitud.requestId || !esObjetoPlanoLiveRoomRemota(solicitud.payload)) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'LiveRoom requestId or payload is invalid.'};
  }

  const payload = solicitud.payload;
  if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.CREATE) {
    if (!clavesExactasLiveRoomRemota(payload, ['campaignId', 'publicationId', 'participantId', 'capabilityToken']) ||
        cadenaNormalizadaLiveRoomRemota(payload.campaignId, 160) !== payload.campaignId ||
        cadenaNormalizadaLiveRoomRemota(payload.publicationId, 200) !== payload.publicationId ||
        cadenaNormalizadaLiveRoomRemota(payload.participantId, 160) !== payload.participantId ||
        !capabilityValidaLiveRoomRemota(payload.capabilityToken)) {
      return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'createLiveRoom payload is invalid.'};
    }
  } else if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.JOIN) {
    if (!clavesExactasLiveRoomRemota(payload, ['roomId', 'participantId', 'capabilityToken']) ||
        cadenaNormalizadaLiveRoomRemota(payload.roomId, 160) !== payload.roomId ||
        cadenaNormalizadaLiveRoomRemota(payload.participantId, 160) !== payload.participantId ||
        !capabilityValidaLiveRoomRemota(payload.capabilityToken)) {
      return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'joinLiveRoom payload is invalid.'};
    }
  } else if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.HEARTBEAT) {
    if (!clavesExactasLiveRoomRemota(payload, ['roomId', 'participantId', 'capabilityToken']) ||
        cadenaNormalizadaLiveRoomRemota(payload.roomId, 160) !== payload.roomId ||
        cadenaNormalizadaLiveRoomRemota(payload.participantId, 160) !== payload.participantId ||
        !capabilityValidaLiveRoomRemota(payload.capabilityToken)) {
      return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'heartbeatLiveRoom payload is invalid.'};
    }
  } else if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET ||
             solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET_START) {
    if (!clavesExactasLiveRoomRemota(payload, ['roomId']) ||
        cadenaNormalizadaLiveRoomRemota(payload.roomId, 160) !== payload.roomId) {
      return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: solicitud.operation + ' payload is invalid.'};
    }
  } else if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET_ROSTER ||
             solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.START) {
    if (!clavesExactasLiveRoomRemota(payload, ['roomId', 'participantId', 'capabilityToken']) ||
        cadenaNormalizadaLiveRoomRemota(payload.roomId, 160) !== payload.roomId ||
        cadenaNormalizadaLiveRoomRemota(payload.participantId, 160) !== payload.participantId ||
        !capabilityValidaLiveRoomRemota(payload.capabilityToken)) {
      return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: solicitud.operation + ' payload is invalid.'};
    }
  }
  return {ok: true};
}

// Leer la fila de encabezados costaba cerca de 1 s por hoja y por llamada (medido en la v17
// de prueba). Una vez comprobados se recuerdan 6 h en la caché del script; si alguien cambia
// los encabezados a mano, la comprobación vuelve a hacerse cuando vence.
const CRIOS_LIVE_ROOM_HEADER_CACHE_PREFIX = 'CRIOS_LR_HDR_V1_';
const CRIOS_LIVE_ROOM_HEADER_CACHE_SECONDS = 6 * 60 * 60;
const CRIOS_LIVE_ROOM_HEADER_MEMO = {};

function claveEncabezadosLiveRoomRemota(hoja, encabezados) {
  return CRIOS_LIVE_ROOM_HEADER_CACHE_PREFIX + hoja.getSheetId() + '_' + encabezados.join('|').length + '_' + encabezados[0];
}

function encabezadosValidosLiveRoomRemota(hoja, encabezados) {
  if (!hoja || hoja.getLastRow() < 1) return false;
  let clave = null;
  let cache = null;
  try {
    clave = claveEncabezadosLiveRoomRemota(hoja, encabezados);
    if (CRIOS_LIVE_ROOM_HEADER_MEMO[clave] === true) return true;
    cache = cacheReplayLiveRoomRemota();
    if (cache && cache.get(clave) === '1') {
      CRIOS_LIVE_ROOM_HEADER_MEMO[clave] = true;
      return true;
    }
  } catch (errorCache) {
    clave = null;
  }
  const actuales = hoja.getRange(1, 1, 1, encabezados.length).getDisplayValues()[0];
  const validos = encabezados.every((encabezado, indice) => actuales[indice] === encabezado);
  if (validos && clave) {
    CRIOS_LIVE_ROOM_HEADER_MEMO[clave] = true;
    try { if (cache) cache.put(clave, '1', CRIOS_LIVE_ROOM_HEADER_CACHE_SECONDS); } catch (errorGuardar) {}
  }
  return validos;
}

function obtenerHojaLecturaLiveRoomRemota(libro, nombre, encabezados) {
  const hoja = libro.getSheetByName(nombre);
  if (!hoja || hoja.getLastRow() === 0) return null;
  if (!encabezadosValidosLiveRoomRemota(hoja, encabezados)) throw new Error('LiveRoom sheet header mismatch: ' + nombre + '.');
  return hoja;
}

function obtenerHojaEscrituraLiveRoomRemota(libro, nombre, encabezados) {
  const hoja = libro.getSheetByName(nombre) || libro.insertSheet(nombre);
  if (hoja.getLastRow() === 0) {
    const rango = hoja.getRange(1, 1, 1, encabezados.length);
    rango.setValues([encabezados]);
    rango.setFontWeight('bold');
    hoja.setFrozenRows(1);
  } else if (!encabezadosValidosLiveRoomRemota(hoja, encabezados)) {
    throw new Error('LiveRoom sheet header mismatch: ' + nombre + '.');
  }
  return hoja;
}

function textoCeldaLiveRoomRemota(valor) {
  const texto = String(valor == null ? '' : valor);
  return /^[=+\-@]/.test(texto) ? "'" + texto : texto;
}

function buscarFilaExactaLiveRoomRemota(hoja, columna, valor) {
  if (!hoja || hoja.getLastRow() < 2) return 0;
  const coincidencia = hoja.getRange(2, columna, hoja.getLastRow() - 1, 1)
    .createTextFinder(String(valor)).matchEntireCell(true).findNext();
  return coincidencia ? coincidencia.getRow() : 0;
}

function leerLiveRoomRemota(libro, roomId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.ROOMS, CRIOS_LIVE_ROOM_HEADERS.ROOMS);
  if (!hoja) return null;
  const fila = buscarFilaExactaLiveRoomRemota(hoja, 1, roomId);
  if (!fila) return null;
  const valores = hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_HEADERS.ROOMS.length).getDisplayValues()[0];
  return {
    row: fila,
    room: {
      roomId: valores[0],
      campaignId: valores[1],
      publicationId: valores[2],
      createdAt: valores[3],
      lastActivityAt: valores[4],
      expiresAt: valores[5],
      status: valores[6]
    }
  };
}

function escribirLiveRoomRemota(libro, room, filaConocida) {
  const hoja = obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.ROOMS, CRIOS_LIVE_ROOM_HEADERS.ROOMS);
  const existente = filaConocida || buscarFilaExactaLiveRoomRemota(hoja, 1, room.roomId);
  const fila = existente || hoja.getLastRow() + 1;
  hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_HEADERS.ROOMS.length).setValues([[
    textoCeldaLiveRoomRemota(room.roomId),
    textoCeldaLiveRoomRemota(room.campaignId),
    textoCeldaLiveRoomRemota(room.publicationId),
    textoCeldaLiveRoomRemota(room.createdAt),
    textoCeldaLiveRoomRemota(room.lastActivityAt),
    textoCeldaLiveRoomRemota(room.expiresAt),
    textoCeldaLiveRoomRemota(room.status)
  ]]);
}

function leerPresenciaLiveRoomRemota(libro, roomId, participantId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES);
  if (!hoja || hoja.getLastRow() < 2) return null;
  const filas = hoja.getRange(2, 1, hoja.getLastRow() - 1, CRIOS_LIVE_ROOM_HEADERS.PRESENCES.length).getDisplayValues();
  for (let indice = 0; indice < filas.length; indice += 1) {
    if (filas[indice][0] === roomId && filas[indice][1] === participantId) {
      return {
        row: indice + 2,
        presence: {
          roomId: filas[indice][0],
          participantId: filas[indice][1],
          role: filas[indice][2],
          joinedAt: filas[indice][3],
          lastSeenAt: filas[indice][4]
        },
        capabilityHash: filas[indice][5]
      };
    }
  }
  return null;
}

function contarPresenciasLiveRoomRemota(libro, roomId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES);
  if (!hoja || hoja.getLastRow() < 2) return 0;
  const filas = hoja.getRange(2, 1, hoja.getLastRow() - 1, 1).getDisplayValues();
  return filas.reduce((total, fila) => total + (fila[0] === roomId ? 1 : 0), 0);
}

// Fila nueva al final, sin buscar: solo para registros que se sabe que no existen
// (sala recién creada, o participante cuya ausencia ya se comprobó con el candado tomado).
// appendRow agrega la fila de forma atómica aunque haya otras ejecuciones escribiendo a la
// vez; por eso el ingreso a la sala puede hacerse sin el candado global.
function agregarFilaLiveRoomRemota(libro, nombre, encabezados, valores) {
  const hoja = obtenerHojaEscrituraLiveRoomRemota(libro, nombre, encabezados);
  hoja.appendRow(valores.map(textoCeldaLiveRoomRemota));
}

function agregarLiveRoomRemota(libro, room) {
  agregarFilaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.ROOMS, CRIOS_LIVE_ROOM_HEADERS.ROOMS, [
    room.roomId, room.campaignId, room.publicationId, room.createdAt, room.lastActivityAt, room.expiresAt, room.status
  ]);
}

function agregarPresenciaLiveRoomRemota(libro, presence, capabilityHash) {
  agregarFilaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES, [
    presence.roomId, presence.participantId, presence.role, presence.joinedAt, presence.lastSeenAt, capabilityHash
  ]);
}

// Una sola lectura de la hoja de presencias para el ingreso: cuenta los de la sala y
// detecta si el participante ya estaba (antes eran tres lecturas).
function resumenPresenciasLiveRoomRemota(libro, roomId, participantId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES);
  if (!hoja || hoja.getLastRow() < 2) return {count: 0, exists: false};
  const filas = hoja.getRange(2, 1, hoja.getLastRow() - 1, 2).getDisplayValues();
  let count = 0;
  let exists = false;
  for (let indice = 0; indice < filas.length; indice += 1) {
    if (filas[indice][0] !== roomId) continue;
    count += 1;
    if (filas[indice][1] === participantId) exists = true;
  }
  return {count: count, exists: exists};
}

function escribirPresenciaLiveRoomRemota(libro, presence, capabilityHash) {
  const hoja = obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES);
  const existente = leerPresenciaLiveRoomRemota(libro, presence.roomId, presence.participantId);
  const fila = existente ? existente.row : hoja.getLastRow() + 1;
  hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_HEADERS.PRESENCES.length).setValues([[
    textoCeldaLiveRoomRemota(presence.roomId),
    textoCeldaLiveRoomRemota(presence.participantId),
    textoCeldaLiveRoomRemota(presence.role),
    textoCeldaLiveRoomRemota(presence.joinedAt),
    textoCeldaLiveRoomRemota(presence.lastSeenAt),
    textoCeldaLiveRoomRemota(capabilityHash)
  ]]);
}

// Latido: solo cambia LAST_SEEN_AT de una fila ya leída con candado tomado.
function escribirUltimaPresenciaLiveRoomRemota(libro, fila, lastSeenAt) {
  const hoja = libro.getSheetByName(CRIOS_LIVE_ROOM_SHEETS.PRESENCES);
  hoja.getRange(fila, 5, 1, 1).setValues([[textoCeldaLiveRoomRemota(lastSeenAt)]]);
}

function listarPresenciasLiveRoomRemota(libro, roomId, nowIso) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES);
  if (!hoja || hoja.getLastRow() < 2) return [];
  const filas = hoja.getRange(2, 1, hoja.getLastRow() - 1, CRIOS_LIVE_ROOM_HEADERS.PRESENCES.length).getDisplayValues();
  const nowMs = Date.parse(nowIso);
  const vistos = {};
  return filas
    .filter(fila => {
      if (fila[0] !== roomId || vistos[fila[1]] === true) return false;
      vistos[fila[1]] = true;
      return true;
    })
    .map(fila => {
      const lastSeenMs = Date.parse(fila[4]);
      return {
        participantId: fila[1],
        role: fila[2],
        joinedAt: fila[3],
        lastSeenAt: fila[4],
        connected: Number.isFinite(lastSeenMs) && nowMs <= lastSeenMs + CRIOS_LIVE_ROOM_PRESENCE_ACTIVE_TIMEOUT_MS
      };
    })
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt) || a.participantId.localeCompare(b.participantId));
}

function crearRosterSnapshotLiveRoomRemota(participants, generatedAt) {
  const active = participants.filter(participant => participant.connected === true);
  return {
    generatedAt: generatedAt,
    registeredParticipantCount: participants.length,
    activeParticipantCount: active.length,
    activePlayerCount: active.filter(participant => participant.role === 'player').length,
    hostConnected: active.some(participant => participant.role === 'host'),
    participants: participants
  };
}

function leerSolicitudProcesadaLiveRoomRemota(libro, requestId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.REQUESTS, CRIOS_LIVE_ROOM_HEADERS.REQUESTS);
  if (!hoja) return null;
  const fila = buscarFilaExactaLiveRoomRemota(hoja, 1, requestId);
  if (!fila) return null;
  const valores = hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_HEADERS.REQUESTS.length).getDisplayValues()[0];
  return {
    operation: valores[1],
    requestHash: valores[2],
    data: JSON.parse(valores[3])
  };
}

function guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data) {
  guardarSolicitudCacheadaLiveRoomRemota(solicitud, requestHash, data);
  if (esLatidoLiveRoomRemota(solicitud)) return;
  agregarFilaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.REQUESTS, CRIOS_LIVE_ROOM_HEADERS.REQUESTS, [
    solicitud.requestId, solicitud.operation, requestHash, JSON.stringify(data), ahoraIsoLiveRoomRemota()
  ]);
}

// Antes de soltar el candado, las escrituras pendientes se envían a la planilla para que la
// próxima ejecución vea las filas nuevas y no escriba encima.
function confirmarEscriturasLiveRoomRemota() {
  try {
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp && typeof SpreadsheetApp.flush === 'function') SpreadsheetApp.flush();
  } catch (errorFlush) {}
}

function cacheReplayLiveRoomRemota() {
  try {
    return typeof CacheService !== 'undefined' && CacheService ? CacheService.getScriptCache() : null;
  } catch (error) {
    return null;
  }
}

function leerSolicitudCacheadaLiveRoomRemota(requestId) {
  const cache = cacheReplayLiveRoomRemota();
  if (!cache) return null;
  try {
    const texto = cache.get(CRIOS_LIVE_ROOM_REPLAY_CACHE_PREFIX + requestId);
    return texto ? JSON.parse(texto) : null;
  } catch (error) {
    return null;
  }
}

function guardarSolicitudCacheadaLiveRoomRemota(solicitud, requestHash, data) {
  const cache = cacheReplayLiveRoomRemota();
  if (!cache) return;
  try {
    cache.put(
      CRIOS_LIVE_ROOM_REPLAY_CACHE_PREFIX + solicitud.requestId,
      JSON.stringify({operation: solicitud.operation, requestHash: requestHash, data: data}),
      CRIOS_LIVE_ROOM_REPLAY_CACHE_SECONDS
    );
  } catch (error) {
    // Sin caché el latido igual es seguro de repetir: solo vuelve a marcar presencia.
  }
}

function esLatidoLiveRoomRemota(solicitud) {
  return solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.HEARTBEAT;
}

// Búsqueda en la hoja de solicitudes hecha antes de pedir el candado (unos 2 s). Dentro del
// candado solo se vuelve a mirar la caché, que cubre el caso de dos pedidos iguales simultáneos:
// el primero guarda su respuesta en caché antes de soltar el candado.
let CRIOS_LIVE_ROOM_PRE_REPLAY = null;

function buscarReplayPrevioLiveRoomRemota(libro, solicitud) {
  CRIOS_LIVE_ROOM_PRE_REPLAY = null;
  if (esLatidoLiveRoomRemota(solicitud) || typeof solicitud.requestId !== 'string') return;
  CRIOS_LIVE_ROOM_PRE_REPLAY = {
    requestId: solicitud.requestId,
    previa: leerSolicitudCacheadaLiveRoomRemota(solicitud.requestId) || leerSolicitudProcesadaLiveRoomRemota(libro, solicitud.requestId)
  };
}

function replayLiveRoomRemota(libro, solicitud, requestHash) {
  // Los latidos solo se buscan en caché: no se guardan en la hoja de solicitudes.
  const previo = CRIOS_LIVE_ROOM_PRE_REPLAY && CRIOS_LIVE_ROOM_PRE_REPLAY.requestId === solicitud.requestId
    ? CRIOS_LIVE_ROOM_PRE_REPLAY
    : null;
  CRIOS_LIVE_ROOM_PRE_REPLAY = null;
  const previa = leerSolicitudCacheadaLiveRoomRemota(solicitud.requestId) ||
    (previo ? previo.previa : null) ||
    (esLatidoLiveRoomRemota(solicitud) || previo ? null : leerSolicitudProcesadaLiveRoomRemota(libro, solicitud.requestId));
  if (!previa) return null;
  if (previa.operation !== solicitud.operation || previa.requestHash !== requestHash) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.REQUEST_CONFLICT, 'requestId was already used for a different LiveRoom request.', false);
  }
  return crearRespuestaLiveRoomRemota(solicitud, true, previa.data);
}

function crearRoomSnapshotLiveRoomRemota(roomId, campaignId, publicationId, createdAt) {
  return {
    roomId: roomId,
    campaignId: campaignId,
    publicationId: publicationId,
    createdAt: createdAt,
    lastActivityAt: createdAt,
    expiresAt: expiracionDesdeActividadLiveRoomRemota(createdAt),
    status: 'active'
  };
}

function crearPresenciaSnapshotLiveRoomRemota(roomId, participantId, role, joinedAt) {
  return {
    roomId: roomId,
    participantId: participantId,
    role: role,
    joinedAt: joinedAt,
    lastSeenAt: joinedAt
  };
}

function expirarSiCorrespondeLiveRoomRemota(libro, almacenada, nowIso, soloLectura) {
  if (!almacenada) return {unavailable: true};
  const room = almacenada.room;
  if (room.status === 'expired' || Date.parse(nowIso) > Date.parse(room.expiresAt)) {
    // Las lecturas sin candado informan la expiración pero no la persisten: la próxima
    // escritura con candado (join, heartbeat, create) la registra.
    if (room.status !== 'expired' && soloLectura !== true) {
      room.status = 'expired';
      escribirLiveRoomRemota(libro, room, almacenada.row);
    }
    return {expired: true, room: room};
  }
  if (room.status !== 'active') return {unavailable: true};
  return {active: true, room: room, row: almacenada.row};
}

function tocarRoomLiveRoomRemota(room, nowIso) {
  room.lastActivityAt = nowIso;
  room.expiresAt = expiracionDesdeActividadLiveRoomRemota(nowIso);
  room.status = 'active';
  return room;
}

function procesarCrearLiveRoomRemota(libro, solicitud, requestHash, preparado) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;

  if (typeof leerPublicacionVerificadaRemota !== 'function') {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.SERVER_ERROR, 'Publication resolver is unavailable.', false);
  }
  const almacenada = preparado && preparado.publicacion !== undefined
    ? preparado.publicacion
    : leerPublicacionVerificadaRemota(libro, solicitud.payload.publicationId);
  if (!almacenada || almacenada.publication.campaignId !== solicitud.payload.campaignId) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.PUBLICATION_UNAVAILABLE, 'Publication is unavailable for LiveRoom creation.', false);
  }

  // UUID v4: una colisión es prácticamente imposible, así que no se busca en la hoja.
  const roomId = Utilities.getUuid();
  const nowIso = ahoraIsoLiveRoomRemota();
  const room = crearRoomSnapshotLiveRoomRemota(roomId, solicitud.payload.campaignId, solicitud.payload.publicationId, nowIso);
  const presence = crearPresenciaSnapshotLiveRoomRemota(roomId, solicitud.payload.participantId, 'host', nowIso);
  agregarLiveRoomRemota(libro, room);
  agregarPresenciaLiveRoomRemota(libro, presence, hashCapabilityLiveRoomRemota(solicitud.payload.capabilityToken));
  const data = {room: room, presence: presence};
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

// Ingreso (T2, 2026-12-17). Las lecturas (sala, presencias, pedidos repetidos) se hacen sin
// el candado global; el candado se toma solo para agregar las filas, ~1 s en vez de ~5 s.
// v23 agregaba las filas sin candado y en la simulación de 50 alumnos dos ingresos
// simultáneos escribieron la misma fila: un alumno quedó sin presencia. appendRow no es
// seguro entre ejecuciones simultáneas. Sin candado no se marca la sala como vencida y solo
// se toca si pasó más de un minuto. Un reintento simultáneo del mismo alumno podría dejar dos
// filas suyas: la lista de participantes las une.
function procesarJoinLiveRoomRemota(libro, solicitud, requestHash) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;

  const nowIso = ahoraIsoLiveRoomRemota();
  const estado = expirarSiCorrespondeLiveRoomRemota(libro, leerLiveRoomRemota(libro, solicitud.payload.roomId), nowIso, true);
  if (estado.unavailable) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_UNAVAILABLE, 'LiveRoom is unavailable.', false);
  if (estado.expired) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_EXPIRED, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, false);
  const presencias = resumenPresenciasLiveRoomRemota(libro, estado.room.roomId, solicitud.payload.participantId);
  if (presencias.count >= CRIOS_LIVE_ROOM_MAX_PARTICIPANTS) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_FULL, 'LiveRoom reached its participant limit.', false);
  }
  if (presencias.exists) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.PARTICIPANT_CONFLICT, 'participantId is already registered in this LiveRoom.', false);
  }

  const presence = crearPresenciaSnapshotLiveRoomRemota(estado.room.roomId, solicitud.payload.participantId, 'player', nowIso);
  const data = {room: estado.room, presence: presence};
  // La hoja y los valores se preparan antes del candado: adentro solo queda appendRow y flush.
  const hojaPresencias = obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES);
  const filaPresencia = [
    presence.roomId, presence.participantId, presence.role, presence.joinedAt, presence.lastSeenAt,
    hashCapabilityLiveRoomRemota(solicitud.payload.capabilityToken)
  ].map(textoCeldaLiveRoomRemota);
  const bloqueo = LockService.getScriptLock();
  try {
    bloqueo.waitLock(CRIOS_LIVE_ROOM_LOCK_WAIT_MS);
  } catch (errorTurno) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.SERVER_ERROR, CRIOS_LIVE_ROOM_BUSY_MESSAGE, true);
  }
  try {
    hojaPresencias.appendRow(filaPresencia);
    confirmarEscriturasLiveRoomRemota();
    // La respuesta queda en caché antes de soltar el candado: un reintento la recibe tal cual.
    guardarSolicitudCacheadaLiveRoomRemota(solicitud, requestHash, data);
  } finally {
    bloqueo.releaseLock();
  }
  // Registro durable del pedido, fuera del candado: si dos se pisaran se perdería solo una
  // fila del registro de pedidos; el reintento se responde igual desde la caché.
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  const ultimaActividadMs = Date.parse(estado.room.lastActivityAt);
  if (!Number.isFinite(ultimaActividadMs) || Date.parse(nowIso) - ultimaActividadMs >= CRIOS_LIVE_ROOM_HEARTBEAT_ROOM_TOUCH_MIN_MS) {
    tocarRoomLiveRoomRemota(estado.room, nowIso);
    escribirLiveRoomRemota(libro, estado.room, estado.row);
  }
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

function procesarHeartbeatLiveRoomRemota(libro, solicitud, requestHash, sinCandado) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;

  const nowIso = ahoraIsoLiveRoomRemota();
  // Sin candado no se escribe la sala (ni su vencimiento): lo hará el próximo latido con turno.
  const estado = expirarSiCorrespondeLiveRoomRemota(libro, leerLiveRoomRemota(libro, solicitud.payload.roomId), nowIso, sinCandado === true);
  if (estado.unavailable) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_UNAVAILABLE, 'LiveRoom is unavailable.', false);
  if (estado.expired) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_EXPIRED, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, false);

  const almacenada = leerPresenciaLiveRoomRemota(libro, estado.room.roomId, solicitud.payload.participantId);
  if (!almacenada) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.PARTICIPANT_UNAVAILABLE, 'LiveRoom participant is unavailable.', false);
  const recibido = hashCapabilityLiveRoomRemota(solicitud.payload.capabilityToken);
  if (!compararConstanteLiveRoomRemota(almacenada.capabilityHash, recibido)) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.CAPABILITY_INVALID, 'LiveRoom participant capability is invalid.', false);
  }

  almacenada.presence.lastSeenAt = nowIso;
  escribirUltimaPresenciaLiveRoomRemota(libro, almacenada.row, nowIso);
  const ultimaActividadMs = Date.parse(estado.room.lastActivityAt);
  if (sinCandado !== true && (!Number.isFinite(ultimaActividadMs) ||
      Date.parse(nowIso) - ultimaActividadMs >= CRIOS_LIVE_ROOM_HEARTBEAT_ROOM_TOUCH_MIN_MS)) {
    tocarRoomLiveRoomRemota(estado.room, nowIso);
    escribirLiveRoomRemota(libro, estado.room, estado.row);
  }
  const data = {room: estado.room, presence: almacenada.presence};
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

function crearInicioSnapshotLiveRoomRemota(roomId, startedAt) {
  return {roomId: roomId, started: Boolean(startedAt), startedAt: startedAt || null};
}

function leerInicioCacheadoLiveRoomRemota(roomId) {
  const cache = cacheReplayLiveRoomRemota();
  if (!cache) return '';
  try {
    return String(cache.get(CRIOS_LIVE_ROOM_START_CACHE_PREFIX + roomId) || '');
  } catch (error) {
    return '';
  }
}

function guardarInicioCacheadoLiveRoomRemota(roomId, startedAt) {
  const cache = cacheReplayLiveRoomRemota();
  if (!cache) return;
  try {
    cache.put(CRIOS_LIVE_ROOM_START_CACHE_PREFIX + roomId, startedAt, CRIOS_LIVE_ROOM_REPLAY_CACHE_SECONDS);
  } catch (error) {
    // Sin caché se vuelve a leer la hoja: más lento, mismo resultado.
  }
}

function leerInicioLiveRoomRemota(libro, roomId) {
  const cacheado = leerInicioCacheadoLiveRoomRemota(roomId);
  if (cacheado) return cacheado;
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.STARTS, CRIOS_LIVE_ROOM_HEADERS.STARTS);
  if (!hoja) return '';
  const fila = buscarFilaExactaLiveRoomRemota(hoja, 1, roomId);
  if (!fila) return '';
  const startedAt = hoja.getRange(fila, 2, 1, 1).getDisplayValues()[0][0];
  if (startedAt) guardarInicioCacheadoLiveRoomRemota(roomId, startedAt);
  return startedAt;
}

// Lectura sin candado: los alumnos en espera la consultan de vez en cuando.
function procesarGetInicioLiveRoomRemota(libro, solicitud) {
  const roomId = solicitud.payload.roomId;
  const cacheado = leerInicioCacheadoLiveRoomRemota(roomId);
  // Si ya empezó, alcanza con la caché: no hace falta leer la sala ni la planilla.
  if (cacheado) return crearRespuestaLiveRoomRemota(solicitud, true, {start: crearInicioSnapshotLiveRoomRemota(roomId, cacheado)});
  const nowIso = ahoraIsoLiveRoomRemota();
  const estado = expirarSiCorrespondeLiveRoomRemota(libro, leerLiveRoomRemota(libro, roomId), nowIso, true);
  if (estado.unavailable) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_UNAVAILABLE, 'LiveRoom is unavailable.', false);
  if (estado.expired) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_EXPIRED, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, false);
  return crearRespuestaLiveRoomRemota(solicitud, true, {start: crearInicioSnapshotLiveRoomRemota(roomId, leerInicioLiveRoomRemota(libro, roomId))});
}

function procesarIniciarLiveRoomRemota(libro, solicitud, requestHash) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;

  const nowIso = ahoraIsoLiveRoomRemota();
  const estado = expirarSiCorrespondeLiveRoomRemota(libro, leerLiveRoomRemota(libro, solicitud.payload.roomId), nowIso);
  if (estado.unavailable) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_UNAVAILABLE, 'LiveRoom is unavailable.', false);
  if (estado.expired) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_EXPIRED, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, false);

  const almacenada = leerPresenciaLiveRoomRemota(libro, estado.room.roomId, solicitud.payload.participantId);
  if (!almacenada) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.PARTICIPANT_UNAVAILABLE, 'LiveRoom participant is unavailable.', false);
  const recibido = hashCapabilityLiveRoomRemota(solicitud.payload.capabilityToken);
  if (!compararConstanteLiveRoomRemota(almacenada.capabilityHash, recibido)) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.CAPABILITY_INVALID, 'LiveRoom participant capability is invalid.', false);
  }
  if (almacenada.presence.role !== 'host') {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.HOST_REQUIRED, 'Only the LiveRoom host can start the game.', false);
  }

  // Iniciar dos veces es inofensivo: se conserva la primera hora de inicio.
  let startedAt = leerInicioLiveRoomRemota(libro, estado.room.roomId);
  if (!startedAt) {
    startedAt = nowIso;
    const hoja = obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.STARTS, CRIOS_LIVE_ROOM_HEADERS.STARTS);
    hoja.getRange(hoja.getLastRow() + 1, 1, 1, CRIOS_LIVE_ROOM_HEADERS.STARTS.length).setValues([[
      textoCeldaLiveRoomRemota(estado.room.roomId),
      textoCeldaLiveRoomRemota(startedAt),
      textoCeldaLiveRoomRemota(solicitud.payload.participantId)
    ]]);
    guardarInicioCacheadoLiveRoomRemota(estado.room.roomId, startedAt);
  }
  tocarRoomLiveRoomRemota(estado.room, nowIso);
  escribirLiveRoomRemota(libro, estado.room, estado.row);
  const data = {start: crearInicioSnapshotLiveRoomRemota(estado.room.roomId, startedAt)};
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

function procesarGetLiveRoomRemota(libro, solicitud) {
  const nowIso = ahoraIsoLiveRoomRemota();
  const estado = expirarSiCorrespondeLiveRoomRemota(libro, leerLiveRoomRemota(libro, solicitud.payload.roomId), nowIso, true);
  if (estado.unavailable) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_UNAVAILABLE, 'LiveRoom is unavailable.', false);
  if (estado.expired) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_EXPIRED, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, false);
  return crearRespuestaLiveRoomRemota(solicitud, true, {room: estado.room});
}

function procesarGetRosterLiveRoomRemota(libro, solicitud) {
  const nowIso = ahoraIsoLiveRoomRemota();
  const estado = expirarSiCorrespondeLiveRoomRemota(libro, leerLiveRoomRemota(libro, solicitud.payload.roomId), nowIso, true);
  if (estado.unavailable) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_UNAVAILABLE, 'LiveRoom is unavailable.', false);
  if (estado.expired) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_EXPIRED, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, false);

  const almacenada = leerPresenciaLiveRoomRemota(libro, estado.room.roomId, solicitud.payload.participantId);
  if (!almacenada) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.PARTICIPANT_UNAVAILABLE, 'LiveRoom participant is unavailable.', false);
  const recibido = hashCapabilityLiveRoomRemota(solicitud.payload.capabilityToken);
  if (!compararConstanteLiveRoomRemota(almacenada.capabilityHash, recibido)) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.CAPABILITY_INVALID, 'LiveRoom participant capability is invalid.', false);
  }
  if (almacenada.presence.role !== 'host') {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.HOST_REQUIRED, 'Only the LiveRoom host can read the participant roster.', false);
  }

  const participants = listarPresenciasLiveRoomRemota(libro, estado.room.roomId, nowIso);
  return crearRespuestaLiveRoomRemota(solicitud, true, {
    room: estado.room,
    roster: crearRosterSnapshotLiveRoomRemota(participants, nowIso)
  });
}

const CRIOS_LIVE_ROOM_CLEANUP_RETENTION_MS = 24 * 60 * 60 * 1000;
const CRIOS_LIVE_ROOM_CLEANUP_HANDLER = 'limpiezaDiariaLiveRoom';
const CRIOS_LIVE_ROOM_CLEANUP_LOCK_WAIT_MS = 30000;

// Reescribe las filas de datos de una hoja dejando solo las que cumplen el filtro.
// Las filas sobrantes se vacían en lugar de borrarse una por una.
// Nada se pierde: las filas que salen de una hoja se copian antes a CRIOS_ARCHIVO_<hoja>,
// con las mismas columnas más ARCHIVED_AT. Para deshacer, se copian de vuelta.
const CRIOS_LIVE_ROOM_ARCHIVE_PREFIX = 'CRIOS_ARCHIVO_';

function archivarFilasLiveRoomRemota(libro, nombreHoja, encabezados, filas, nowIso) {
  if (!filas.length) return;
  const columnas = encabezados.concat(['ARCHIVED_AT']);
  const hoja = obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_ARCHIVE_PREFIX + nombreHoja, columnas);
  hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, columnas.length).setValues(
    filas.map(fila => fila.map(textoCeldaLiveRoomRemota).concat([textoCeldaLiveRoomRemota(nowIso)]))
  );
}

function filtrarFilasHojaLiveRoomRemota(hoja, columnas, conservar, archivo) {
  if (!hoja || hoja.getLastRow() < 2) return 0;
  const total = hoja.getLastRow() - 1;
  const rango = hoja.getRange(2, 1, total, columnas);
  const filas = rango.getDisplayValues();
  const conservadas = filas.filter(conservar);
  const eliminadas = filas.length - conservadas.length;
  if (!eliminadas) return 0;
  if (archivo) {
    const quitadas = filas.filter(fila => conservadas.indexOf(fila) === -1);
    // Primero se archiva: si falla, la hoja original queda intacta.
    archivarFilasLiveRoomRemota(archivo.libro, hoja.getName(), archivo.encabezados, quitadas, archivo.nowIso);
  }
  const vacia = new Array(columnas).fill('');
  // Se reescribe con la misma protección contra fórmulas que usan las escrituras normales.
  rango.setValues(conservadas.map(fila => fila.map(textoCeldaLiveRoomRemota))
    .concat(new Array(eliminadas).fill(null).map(() => vacia.slice())));
  return eliminadas;
}

// Saca de las hojas activas las salas vencidas hace más de 24 h (con sus presencias y estado
// de juego) y las solicitudes procesadas de más de 24 h, archivándolas en CRIOS_ARCHIVO_*.
// No toca resultados ni publicaciones.
function limpiarLiveRoomsVencidasRemota(libro, nowIso) {
  const archivo = encabezados => ({libro: libro, encabezados: encabezados, nowIso: nowIso});
  const limite = Date.parse(nowIso) - CRIOS_LIVE_ROOM_CLEANUP_RETENTION_MS;
  const resumen = {rooms: 0, presences: 0, gameStates: 0, requests: 0, starts: 0};
  const hojaSalas = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.ROOMS, CRIOS_LIVE_ROOM_HEADERS.ROOMS);
  const salasBorradas = new Set();
  resumen.rooms = filtrarFilasHojaLiveRoomRemota(hojaSalas, CRIOS_LIVE_ROOM_HEADERS.ROOMS.length, fila => {
    const expiresMs = Date.parse(String(fila[5]));
    const vencida = Number.isFinite(expiresMs) && expiresMs < limite;
    if (vencida) salasBorradas.add(String(fila[0]));
    return !vencida;
  }, archivo(CRIOS_LIVE_ROOM_HEADERS.ROOMS));
  if (salasBorradas.size) {
    const hojaPresencias = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.PRESENCES, CRIOS_LIVE_ROOM_HEADERS.PRESENCES);
    resumen.presences = filtrarFilasHojaLiveRoomRemota(hojaPresencias, CRIOS_LIVE_ROOM_HEADERS.PRESENCES.length,
      fila => !salasBorradas.has(String(fila[0])), archivo(CRIOS_LIVE_ROOM_HEADERS.PRESENCES));
    const hojaInicios = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.STARTS, CRIOS_LIVE_ROOM_HEADERS.STARTS);
    resumen.starts = filtrarFilasHojaLiveRoomRemota(hojaInicios, CRIOS_LIVE_ROOM_HEADERS.STARTS.length,
      fila => !salasBorradas.has(String(fila[0])), archivo(CRIOS_LIVE_ROOM_HEADERS.STARTS));
    if (typeof CRIOS_LIVE_ROOM_GAME_STATE_SHEET === 'string' && typeof CRIOS_LIVE_ROOM_GAME_STATE_HEADERS !== 'undefined') {
      const hojaEstado = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GAME_STATE_SHEET, CRIOS_LIVE_ROOM_GAME_STATE_HEADERS);
      resumen.gameStates = filtrarFilasHojaLiveRoomRemota(hojaEstado, CRIOS_LIVE_ROOM_GAME_STATE_HEADERS.length,
        fila => !salasBorradas.has(String(fila[0])), archivo(CRIOS_LIVE_ROOM_GAME_STATE_HEADERS));
    }
    if (typeof CRIOS_LIVE_ROOM_GROUPS_SHEETS !== 'undefined') {
      ['NAMES', 'GROUPS', 'CLASS', 'PROGRESS'].forEach(clave => {
        const hojaGrupos = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS[clave], CRIOS_LIVE_ROOM_GROUPS_HEADERS[clave]);
        filtrarFilasHojaLiveRoomRemota(hojaGrupos, CRIOS_LIVE_ROOM_GROUPS_HEADERS[clave].length,
          fila => !salasBorradas.has(String(fila[0])), archivo(CRIOS_LIVE_ROOM_GROUPS_HEADERS[clave]));
      });
    }
  }
  const hojaSolicitudes = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_SHEETS.REQUESTS, CRIOS_LIVE_ROOM_HEADERS.REQUESTS);
  resumen.requests = filtrarFilasHojaLiveRoomRemota(hojaSolicitudes, CRIOS_LIVE_ROOM_HEADERS.REQUESTS.length, fila => {
    const creadaMs = Date.parse(String(fila[4]));
    return !(Number.isFinite(creadaMs) && creadaMs < limite);
  }, archivo(CRIOS_LIVE_ROOM_HEADERS.REQUESTS));
  return resumen;
}

// Punto de entrada del disparador diario. Si el candado está ocupado, se saltea ese día.
function limpiezaDiariaLiveRoom() {
  const bloqueo = LockService.getScriptLock();
  if (!bloqueo.tryLock(CRIOS_LIVE_ROOM_CLEANUP_LOCK_WAIT_MS)) return {skipped: true};
  try {
    const resumen = limpiarLiveRoomsVencidasRemota(SpreadsheetApp.getActiveSpreadsheet(), ahoraIsoLiveRoomRemota());
    console.log('CRIOS LiveRoom cleanup: ' + JSON.stringify(resumen));
    return resumen;
  } finally {
    bloqueo.releaseLock();
  }
}

// Ejecutar UNA vez desde el editor de Apps Script para programar la limpieza a las 3 AM.
function instalarLimpiezaDiariaLiveRoom() {
  ScriptApp.getProjectTriggers()
    .filter(disparador => disparador.getHandlerFunction() === CRIOS_LIVE_ROOM_CLEANUP_HANDLER)
    .forEach(disparador => ScriptApp.deleteTrigger(disparador));
  ScriptApp.newTrigger(CRIOS_LIVE_ROOM_CLEANUP_HANDLER).timeBased().everyDays(1).atHour(3).create();
}

function procesarSolicitudLiveRoomRemota(solicitud) {
  if (typeof esOperacionEstadoJuegoLiveRoomRemota === 'function' && esOperacionEstadoJuegoLiveRoomRemota(solicitud)) {
    return procesarSolicitudEstadoJuegoLiveRoomRemota(solicitud);
  }
  if (typeof esOperacionGruposLiveRoomRemota === 'function' && esOperacionGruposLiveRoomRemota(solicitud)) {
    return procesarSolicitudGruposLiveRoomRemota(solicitud);
  }

  const validacion = validarSolicitudLiveRoomRemota(solicitud);
  if (!validacion.ok) return crearRespuestaLiveRoomRemota(solicitud, false, null, validacion.code, validacion.message, false);

  // Las lecturas no modifican la planilla: se atienden sin esperar el candado global para
  // no hacer fila detrás de las escrituras de los demás participantes.
  if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET ||
      solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET_ROSTER ||
      solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET_START) {
    try {
      const libroLectura = SpreadsheetApp.getActiveSpreadsheet();
      if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET) return procesarGetLiveRoomRemota(libroLectura, solicitud);
      if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.GET_START) return procesarGetInicioLiveRoomRemota(libroLectura, solicitud);
      return procesarGetRosterLiveRoomRemota(libroLectura, solicitud);
    } catch (error) {
      return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.SERVER_ERROR, 'LiveRoom server failure.', true);
    }
  }

  let libro;
  let preparado;
  try {
    libro = SpreadsheetApp.getActiveSpreadsheet();
    preparado = prepararSolicitudLiveRoomRemota(libro, solicitud);
  } catch (error) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.SERVER_ERROR, 'LiveRoom server failure.', true);
  }

  const bloqueo = LockService.getScriptLock();
  let bloqueoTomado = false;
  try {
    const requestHash = preparado.requestHash;
    if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.JOIN) return procesarJoinLiveRoomRemota(libro, solicitud, requestHash);
    if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.HEARTBEAT) {
      bloqueoTomado = typeof bloqueo.tryLock === 'function' && bloqueo.tryLock(CRIOS_LIVE_ROOM_HEARTBEAT_LOCK_WAIT_MS) === true;
      return procesarHeartbeatLiveRoomRemota(libro, solicitud, requestHash, !bloqueoTomado);
    }
    // waitLock lanza si no obtiene el candado: dentro del try se responde JSON reintentable
    // en lugar de dejar que Apps Script devuelva una página HTML de error sin CORS.
    bloqueo.waitLock(CRIOS_LIVE_ROOM_LOCK_WAIT_MS);
    bloqueoTomado = true;
    if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.CREATE) return procesarCrearLiveRoomRemota(libro, solicitud, requestHash, preparado);
    if (solicitud.operation === CRIOS_LIVE_ROOM_OPERATIONS.START) return procesarIniciarLiveRoomRemota(libro, solicitud, requestHash);
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.UNSUPPORTED_OPERATION, 'LiveRoom operation is unsupported.', false);
  } catch (error) {
    if (!bloqueoTomado) return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.SERVER_ERROR, CRIOS_LIVE_ROOM_BUSY_MESSAGE, true);
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.SERVER_ERROR, 'LiveRoom server failure.', true);
  } finally {
    if (bloqueoTomado) {
      confirmarEscriturasLiveRoomRemota();
      bloqueo.releaseLock();
    }
  }
}

function esEnvelopePostLiveRoomRemota(datos) {
  return clavesExactasLiveRoomRemota(datos, ['liveRoomRequest']) && esObjetoPlanoLiveRoomRemota(datos.liveRoomRequest);
}
