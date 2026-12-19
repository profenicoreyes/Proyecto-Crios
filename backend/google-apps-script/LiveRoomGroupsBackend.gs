// CRIOS — grupos dentro de una sala en vivo
//
// Cada alumno juega desde su celular y el docente lo ubica en un grupo, al azar o a
// mano, desde la consola. A cada grupo le toca un módulo distinto de la base.
//
// Operaciones (mismo sobre liveRoomRequest que el resto de la sala):
//   setLiveRoomPlayerName  el alumno informa el nombre con que se ve en la consola
//   setLiveRoomGroups      el docente guarda el armado de grupos y el módulo de cada uno
//   setLiveRoomClassList   el docente carga la lista de la clase para que cada alumno elija su nombre
//   reportLiveRoomGroupProgress  un alumno avisa que su grupo resolvió un ejercicio
//   getLiveRoomGroups      cualquier participante lee el armado, los nombres, la lista de la clase
//                          y el avance de cada grupo
//
// Datos en dos hojas propias, así no cambian los encabezados de las hojas existentes:
//   CRIOS_SALA_NOMBRES  ROOM_ID | PARTICIPANT_ID | DISPLAY_NAME | UPDATED_AT
//   CRIOS_SALA_GRUPOS   ROOM_ID | REVISION | GROUPS_JSON | UPDATED_AT | UPDATED_BY
//   CRIOS_SALA_CLASE    ROOM_ID | NAMES_JSON | UPDATED_AT
//   CRIOS_SALA_AVANCE   ROOM_ID | GROUP_ID | MODULE_ID | COMPLETED_JSON | UPDATED_AT
//
// El avance es por grupo y por módulo: si el docente vuelve a sortear, el grupo
// empieza el módulo nuevo desde cero y el anterior queda guardado.

const CRIOS_LIVE_ROOM_GROUPS_OPERATIONS = Object.freeze({
  SET_NAME: 'setLiveRoomPlayerName',
  SET_GROUPS: 'setLiveRoomGroups',
  GET_GROUPS: 'getLiveRoomGroups',
  SET_CLASS: 'setLiveRoomClassList',
  REPORT_PROGRESS: 'reportLiveRoomGroupProgress'
});
const CRIOS_LIVE_ROOM_GROUPS_SHEETS = Object.freeze({NAMES: 'CRIOS_SALA_NOMBRES', GROUPS: 'CRIOS_SALA_GRUPOS', CLASS: 'CRIOS_SALA_CLASE', PROGRESS: 'CRIOS_SALA_AVANCE'});
const CRIOS_LIVE_ROOM_GROUPS_HEADERS = Object.freeze({
  NAMES: Object.freeze(['ROOM_ID', 'PARTICIPANT_ID', 'DISPLAY_NAME', 'UPDATED_AT']),
  GROUPS: Object.freeze(['ROOM_ID', 'REVISION', 'GROUPS_JSON', 'UPDATED_AT', 'UPDATED_BY']),
  CLASS: Object.freeze(['ROOM_ID', 'NAMES_JSON', 'UPDATED_AT']),
  PROGRESS: Object.freeze(['ROOM_ID', 'GROUP_ID', 'MODULE_ID', 'COMPLETED_JSON', 'UPDATED_AT'])
});
const CRIOS_LIVE_ROOM_GROUPS_MAX_COMPLETED = 500;
const CRIOS_LIVE_ROOM_GROUPS_MAX_CLASS_NAMES = 200;
const CRIOS_LIVE_ROOM_GROUPS_MAX_NAME_LENGTH = 60;
const CRIOS_LIVE_ROOM_GROUPS_MAX_GROUPS = 64;
const CRIOS_LIVE_ROOM_GROUPS_ERROR_CODES = Object.freeze({
  GROUPS_REVISION_CONFLICT: 'GROUPS_REVISION_CONFLICT',
  GROUPS_INVALID: 'GROUPS_INVALID'
});

function esOperacionGruposLiveRoomRemota(solicitud) {
  if (!solicitud || typeof solicitud !== 'object') return false;
  return Object.keys(CRIOS_LIVE_ROOM_GROUPS_OPERATIONS).some(function(clave) {
    return CRIOS_LIVE_ROOM_GROUPS_OPERATIONS[clave] === solicitud.operation;
  });
}

function nombreVisibleGruposLiveRoomRemota(valor) {
  if (typeof valor !== 'string') return '';
  const limpio = valor.replace(/\s+/g, ' ').trim();
  if (!limpio || limpio.length > CRIOS_LIVE_ROOM_GROUPS_MAX_NAME_LENGTH || /[\u0000-\u001F\u007F<>]/.test(limpio)) return '';
  return limpio;
}

function idGruposLiveRoomRemota(valor) {
  return cadenaNormalizadaLiveRoomRemota(valor, 160) === valor && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(valor);
}

function validarSolicitudGruposLiveRoomRemota(solicitud) {
  if (!clavesExactasLiveRoomRemota(solicitud, ['protocolVersion', 'operation', 'requestId', 'payload'])) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'LiveRoom request envelope shape is invalid.'};
  }
  if (solicitud.protocolVersion !== CRIOS_LIVE_ROOM_PROTOCOL_VERSION) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.UNSUPPORTED_PROTOCOL, message: 'LiveRoom protocolVersion is unsupported.'};
  }
  if (cadenaNormalizadaLiveRoomRemota(solicitud.requestId, 160) !== solicitud.requestId || !esObjetoPlanoLiveRoomRemota(solicitud.payload)) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'LiveRoom requestId or payload is invalid.'};
  }
  const p = solicitud.payload;
  const base = ['roomId', 'participantId', 'capabilityToken'];
  const claves = solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_NAME ? base.concat(['displayName']) :
    solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_GROUPS ? base.concat(['groups', 'expectedRevision']) :
    solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_CLASS ? base.concat(['names']) :
    solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.REPORT_PROGRESS ? base.concat(['itemId']) : base;
  if (!clavesExactasLiveRoomRemota(p, claves) ||
      cadenaNormalizadaLiveRoomRemota(p.roomId, 160) !== p.roomId ||
      cadenaNormalizadaLiveRoomRemota(p.participantId, 160) !== p.participantId ||
      !capabilityValidaLiveRoomRemota(p.capabilityToken)) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: solicitud.operation + ' payload is invalid.'};
  }
  if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_NAME && !nombreVisibleGruposLiveRoomRemota(p.displayName)) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'displayName is invalid.'};
  }
  if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_GROUPS) {
    if (!Number.isInteger(p.expectedRevision) || p.expectedRevision < 0) {
      return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'expectedRevision is invalid.'};
    }
    const forma = validarFormaGruposLiveRoomRemota(p.groups);
    if (!forma.ok) return forma;
  }
  if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_CLASS && !listaClaseValidaGruposLiveRoomRemota(p.names)) {
    return {ok: false, code: CRIOS_LIVE_ROOM_GROUPS_ERROR_CODES.GROUPS_INVALID, message: 'names must be up to ' + CRIOS_LIVE_ROOM_GROUPS_MAX_CLASS_NAMES + ' different valid names.'};
  }
  if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.REPORT_PROGRESS && !idGruposLiveRoomRemota(p.itemId)) {
    return {ok: false, code: CRIOS_LIVE_ROOM_ERROR_CODES.INVALID_REQUEST, message: 'itemId is invalid.'};
  }
  return {ok: true};
}

function listaClaseValidaGruposLiveRoomRemota(names) {
  if (!Array.isArray(names) || names.length > CRIOS_LIVE_ROOM_GROUPS_MAX_CLASS_NAMES) return false;
  const vistos = {};
  for (let i = 0; i < names.length; i += 1) {
    if (nombreVisibleGruposLiveRoomRemota(names[i]) !== names[i]) return false;
    const clave = names[i].toLowerCase();
    if (vistos[clave]) return false;
    vistos[clave] = true;
  }
  return true;
}

// Forma del armado: [{groupId, moduleId, participantIds}], sin repetir grupos,
// alumnos ni módulos. moduleId vacío = todavía sin sortear.
function validarFormaGruposLiveRoomRemota(groups) {
  const invalido = function(mensaje) { return {ok: false, code: CRIOS_LIVE_ROOM_GROUPS_ERROR_CODES.GROUPS_INVALID, message: mensaje}; };
  if (!Array.isArray(groups) || groups.length > CRIOS_LIVE_ROOM_GROUPS_MAX_GROUPS) return invalido('groups must be an array of up to ' + CRIOS_LIVE_ROOM_GROUPS_MAX_GROUPS + '.');
  const grupos = {};
  const alumnos = {};
  const modulos = {};
  for (let i = 0; i < groups.length; i += 1) {
    const g = groups[i];
    if (!clavesExactasLiveRoomRemota(g, ['groupId', 'moduleId', 'participantIds'])) return invalido('groups[' + i + '] shape is invalid.');
    if (!idGruposLiveRoomRemota(g.groupId) || grupos[g.groupId]) return invalido('groups[' + i + '].groupId is invalid or repeated.');
    grupos[g.groupId] = true;
    if (g.moduleId !== '') {
      if (!idGruposLiveRoomRemota(g.moduleId) || modulos[g.moduleId]) return invalido('groups[' + i + '].moduleId is invalid or repeated.');
      modulos[g.moduleId] = true;
    }
    if (!Array.isArray(g.participantIds) || g.participantIds.length > CRIOS_LIVE_ROOM_MAX_PARTICIPANTS) return invalido('groups[' + i + '].participantIds is invalid.');
    for (let j = 0; j < g.participantIds.length; j += 1) {
      const id = g.participantIds[j];
      if (cadenaNormalizadaLiveRoomRemota(id, 160) !== id || alumnos[id]) return invalido('participant ' + id + ' is invalid or in more than one group.');
      alumnos[id] = true;
    }
  }
  return {ok: true};
}

function autorizarGruposLiveRoomRemota(libro, solicitud, nowIso, soloLectura) {
  const estado = expirarSiCorrespondeLiveRoomRemota(libro, leerLiveRoomRemota(libro, solicitud.payload.roomId), nowIso, soloLectura);
  if (estado.unavailable) return {ok: false, response: crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_UNAVAILABLE, 'LiveRoom is unavailable.', false)};
  if (estado.expired) return {ok: false, response: crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.ROOM_EXPIRED, CRIOS_LIVE_ROOM_EXPIRED_MESSAGE, false)};
  const almacenada = leerPresenciaLiveRoomRemota(libro, estado.room.roomId, solicitud.payload.participantId);
  if (!almacenada) return {ok: false, response: crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.PARTICIPANT_UNAVAILABLE, 'LiveRoom participant is unavailable.', false)};
  if (!compararConstanteLiveRoomRemota(almacenada.capabilityHash, hashCapabilityLiveRoomRemota(solicitud.payload.capabilityToken))) {
    return {ok: false, response: crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.CAPABILITY_INVALID, 'LiveRoom participant capability is invalid.', false)};
  }
  return {ok: true, room: estado.room, row: estado.row, presence: almacenada.presence};
}

function leerNombresGruposLiveRoomRemota(libro, roomId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.NAMES, CRIOS_LIVE_ROOM_GROUPS_HEADERS.NAMES);
  const nombres = {};
  if (!hoja || hoja.getLastRow() < 2) return {hoja: hoja, nombres: nombres, filas: {}};
  const valores = hoja.getRange(2, 1, hoja.getLastRow() - 1, 3).getDisplayValues();
  const filas = {};
  for (let i = 0; i < valores.length; i += 1) {
    if (valores[i][0] !== roomId) continue;
    nombres[valores[i][1]] = valores[i][2];
    filas[valores[i][1]] = i + 2;
  }
  return {hoja: hoja, nombres: nombres, filas: filas};
}

function leerGruposLiveRoomRemota(libro, roomId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.GROUPS, CRIOS_LIVE_ROOM_GROUPS_HEADERS.GROUPS);
  const vacio = {row: 0, snapshot: {revision: 0, groups: [], updatedAt: ''}};
  if (!hoja) return vacio;
  const fila = buscarFilaExactaLiveRoomRemota(hoja, 1, roomId);
  if (!fila) return vacio;
  const v = hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_GROUPS_HEADERS.GROUPS.length).getDisplayValues()[0];
  const groups = JSON.parse(v[2].charAt(0) === '~' ? v[2].slice(1) : v[2]);
  return {row: fila, snapshot: {revision: Number(v[1]), groups: groups, updatedAt: v[3]}};
}

function leerClaseGruposLiveRoomRemota(libro, roomId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.CLASS, CRIOS_LIVE_ROOM_GROUPS_HEADERS.CLASS);
  if (!hoja) return {row: 0, names: []};
  const fila = buscarFilaExactaLiveRoomRemota(hoja, 1, roomId);
  if (!fila) return {row: 0, names: []};
  const v = hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_GROUPS_HEADERS.CLASS.length).getDisplayValues()[0];
  return {row: fila, names: JSON.parse(v[1].charAt(0) === '~' ? v[1].slice(1) : v[1])};
}

function leerAvanceGruposLiveRoomRemota(libro, roomId) {
  const hoja = obtenerHojaLecturaLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.PROGRESS, CRIOS_LIVE_ROOM_GROUPS_HEADERS.PROGRESS);
  const filas = {};
  if (!hoja || hoja.getLastRow() < 2) return {hoja: hoja, filas: filas};
  const valores = hoja.getRange(2, 1, hoja.getLastRow() - 1, CRIOS_LIVE_ROOM_GROUPS_HEADERS.PROGRESS.length).getDisplayValues();
  for (let i = 0; i < valores.length; i += 1) {
    if (valores[i][0] !== roomId) continue;
    const json = valores[i][3].charAt(0) === '~' ? valores[i][3].slice(1) : valores[i][3];
    filas[valores[i][1] + '|' + valores[i][2]] = {row: i + 2, groupId: valores[i][1], moduleId: valores[i][2], completedIds: JSON.parse(json || '[]'), updatedAt: valores[i][4]};
  }
  return {hoja: hoja, filas: filas};
}

// Avance actual de cada grupo, con el módulo que tiene asignado ahora.
function avancePorGrupoLiveRoomRemota(libro, roomId, groups) {
  const filas = leerAvanceGruposLiveRoomRemota(libro, roomId).filas;
  const avance = {};
  groups.forEach(function(g) {
    const fila = filas[g.groupId + '|' + g.moduleId];
    avance[g.groupId] = {moduleId: g.moduleId, completedIds: fila ? fila.completedIds : [], updatedAt: fila ? fila.updatedAt : ''};
  });
  return avance;
}

function procesarAvanceGruposLiveRoomRemota(libro, solicitud, requestHash) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;
  const nowIso = ahoraIsoLiveRoomRemota();
  const auth = autorizarGruposLiveRoomRemota(libro, solicitud, nowIso, false);
  if (!auth.ok) return auth.response;
  const grupos = leerGruposLiveRoomRemota(libro, auth.room.roomId).snapshot.groups;
  const grupo = grupos.filter(function(g) { return g.participantIds.indexOf(solicitud.payload.participantId) >= 0; })[0];
  if (!grupo) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, 'GROUP_REQUIRED', 'The participant has no group yet.', false);
  }
  const leido = leerAvanceGruposLiveRoomRemota(libro, auth.room.roomId);
  const actual = leido.filas[grupo.groupId + '|' + grupo.moduleId];
  const completados = actual ? actual.completedIds.slice() : [];
  if (completados.indexOf(solicitud.payload.itemId) < 0) {
    if (completados.length >= CRIOS_LIVE_ROOM_GROUPS_MAX_COMPLETED) {
      return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_GROUPS_ERROR_CODES.GROUPS_INVALID, 'Too many completed items.', false);
    }
    completados.push(solicitud.payload.itemId);
    const hoja = leido.hoja || obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.PROGRESS, CRIOS_LIVE_ROOM_GROUPS_HEADERS.PROGRESS);
    const fila = actual ? actual.row : hoja.getLastRow() + 1;
    hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_GROUPS_HEADERS.PROGRESS.length).setValues([[
      textoCeldaLiveRoomRemota(auth.room.roomId),
      textoCeldaLiveRoomRemota(grupo.groupId),
      textoCeldaLiveRoomRemota(grupo.moduleId),
      '~' + JSON.stringify(completados),
      textoCeldaLiveRoomRemota(nowIso)
    ]]);
  }
  const data = {groupId: grupo.groupId, moduleId: grupo.moduleId, completedIds: completados};
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

function procesarSetClaseGruposLiveRoomRemota(libro, solicitud, requestHash) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;
  const nowIso = ahoraIsoLiveRoomRemota();
  const auth = autorizarGruposLiveRoomRemota(libro, solicitud, nowIso, false);
  if (!auth.ok) return auth.response;
  if (auth.presence.role !== 'host') {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.HOST_REQUIRED, 'Only the LiveRoom host can set the class list.', false);
  }
  const actual = leerClaseGruposLiveRoomRemota(libro, auth.room.roomId);
  const hoja = obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.CLASS, CRIOS_LIVE_ROOM_GROUPS_HEADERS.CLASS);
  const fila = actual.row || hoja.getLastRow() + 1;
  hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_GROUPS_HEADERS.CLASS.length).setValues([[
    textoCeldaLiveRoomRemota(auth.room.roomId),
    '~' + JSON.stringify(solicitud.payload.names),
    textoCeldaLiveRoomRemota(nowIso)
  ]]);
  const data = {classNames: solicitud.payload.names.slice()};
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

function procesarSetNombreGruposLiveRoomRemota(libro, solicitud, requestHash) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;
  const nowIso = ahoraIsoLiveRoomRemota();
  const auth = autorizarGruposLiveRoomRemota(libro, solicitud, nowIso, false);
  if (!auth.ok) return auth.response;
  const nombre = nombreVisibleGruposLiveRoomRemota(solicitud.payload.displayName);
  const leido = leerNombresGruposLiveRoomRemota(libro, auth.room.roomId);
  const hoja = leido.hoja || obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.NAMES, CRIOS_LIVE_ROOM_GROUPS_HEADERS.NAMES);
  const fila = leido.filas[solicitud.payload.participantId] || hoja.getLastRow() + 1;
  hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_GROUPS_HEADERS.NAMES.length).setValues([[
    textoCeldaLiveRoomRemota(auth.room.roomId),
    textoCeldaLiveRoomRemota(solicitud.payload.participantId),
    textoCeldaLiveRoomRemota(nombre),
    textoCeldaLiveRoomRemota(nowIso)
  ]]);
  const data = {participantId: solicitud.payload.participantId, displayName: nombre};
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

function procesarSetGruposLiveRoomRemota(libro, solicitud, requestHash) {
  const replay = replayLiveRoomRemota(libro, solicitud, requestHash);
  if (replay) return replay;
  const nowIso = ahoraIsoLiveRoomRemota();
  const auth = autorizarGruposLiveRoomRemota(libro, solicitud, nowIso, false);
  if (!auth.ok) return auth.response;
  if (auth.presence.role !== 'host') {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_ERROR_CODES.HOST_REQUIRED, 'Only the LiveRoom host can set groups.', false);
  }
  const jugadores = {};
  listarPresenciasLiveRoomRemota(libro, auth.room.roomId, nowIso).forEach(function(p) { if (p.role === 'player') jugadores[p.participantId] = true; });
  const desconocido = [].concat.apply([], solicitud.payload.groups.map(function(g) { return g.participantIds; })).filter(function(id) { return !jugadores[id]; })[0];
  if (desconocido) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_GROUPS_ERROR_CODES.GROUPS_INVALID, 'Participant ' + desconocido + ' is not a player of this room.', false);
  }
  const actual = leerGruposLiveRoomRemota(libro, auth.room.roomId);
  if (actual.snapshot.revision !== solicitud.payload.expectedRevision) {
    return crearRespuestaLiveRoomRemota(solicitud, false, null, CRIOS_LIVE_ROOM_GROUPS_ERROR_CODES.GROUPS_REVISION_CONFLICT, 'Groups changed since they were read.', false);
  }
  const snapshot = {revision: actual.snapshot.revision + 1, groups: solicitud.payload.groups, updatedAt: nowIso};
  const hoja = obtenerHojaEscrituraLiveRoomRemota(libro, CRIOS_LIVE_ROOM_GROUPS_SHEETS.GROUPS, CRIOS_LIVE_ROOM_GROUPS_HEADERS.GROUPS);
  const fila = actual.row || hoja.getLastRow() + 1;
  hoja.getRange(fila, 1, 1, CRIOS_LIVE_ROOM_GROUPS_HEADERS.GROUPS.length).setValues([[
    textoCeldaLiveRoomRemota(auth.room.roomId),
    snapshot.revision,
    '~' + JSON.stringify(snapshot.groups),
    textoCeldaLiveRoomRemota(nowIso),
    textoCeldaLiveRoomRemota(solicitud.payload.participantId)
  ]]);
  tocarRoomLiveRoomRemota(auth.room, nowIso);
  escribirLiveRoomRemota(libro, auth.room, auth.row);
  const data = {groups: snapshot};
  guardarSolicitudProcesadaLiveRoomRemota(libro, solicitud, requestHash, data);
  return crearRespuestaLiveRoomRemota(solicitud, true, data);
}

// Lectura sin candado: alumnos y consola la consultan seguido.
function procesarGetGruposLiveRoomRemota(libro, solicitud) {
  const nowIso = ahoraIsoLiveRoomRemota();
  const auth = autorizarGruposLiveRoomRemota(libro, solicitud, nowIso, true);
  if (!auth.ok) return auth.response;
  const snapshot = leerGruposLiveRoomRemota(libro, auth.room.roomId).snapshot;
  return crearRespuestaLiveRoomRemota(solicitud, true, {
    groups: snapshot,
    progress: avancePorGrupoLiveRoomRemota(libro, auth.room.roomId, snapshot.groups),
    names: leerNombresGruposLiveRoomRemota(libro, auth.room.roomId).nombres,
    classNames: leerClaseGruposLiveRoomRemota(libro, auth.room.roomId).names
  });
}

function procesarSolicitudGruposLiveRoomRemota(solicitud) {
  const validacion = validarSolicitudGruposLiveRoomRemota(solicitud);
  if (!validacion.ok) return crearRespuestaLiveRoomRemota(solicitud, false, null, validacion.code, validacion.message, false);
  if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.GET_GROUPS) {
    try {
      return procesarGetGruposLiveRoomRemota(SpreadsheetApp.getActiveSpreadsheet(), solicitud);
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
    bloqueo.waitLock(CRIOS_LIVE_ROOM_LOCK_WAIT_MS);
    bloqueoTomado = true;
    if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_NAME) return procesarSetNombreGruposLiveRoomRemota(libro, solicitud, preparado.requestHash);
    if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.REPORT_PROGRESS) return procesarAvanceGruposLiveRoomRemota(libro, solicitud, preparado.requestHash);
    if (solicitud.operation === CRIOS_LIVE_ROOM_GROUPS_OPERATIONS.SET_CLASS) return procesarSetClaseGruposLiveRoomRemota(libro, solicitud, preparado.requestHash);
    return procesarSetGruposLiveRoomRemota(libro, solicitud, preparado.requestHash);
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
