// CRIOS — cuenta docente
//
// El docente inicia sesión con Google en Studio o en la consola (Firebase
// Authentication). Cada pedido trae el ID token de esa sesión; este archivo lo
// comprueba con Google y guarda los datos del docente a su nombre:
//   - campaign: campañas de Studio (borrador y última publicación)
//   - class:    clases con su lista de alumnos y equipos guardados
//   - game:     historial de partidas con sus resultados
//
// Los alumnos no usan nada de esto: siguen entrando sin cuenta.
//
// Configuración opcional (Propiedades del script):
//   CRIOS_FIREBASE_API_KEY  clave web del proyecto Firebase (por defecto la de js/config.js)

const CRIOS_TEACHER_PROTOCOL_VERSION = '1.0';
const CRIOS_TEACHER_SHEET = 'CRIOS_DOCENTE_DATOS';
const CRIOS_TEACHER_HEADERS = Object.freeze([
  'OWNER_ID', 'OWNER_EMAIL', 'KIND', 'ITEM_ID', 'TITLE', 'CREATED_AT', 'UPDATED_AT', 'DELETED', 'BYTES',
  'JSON_1', 'JSON_2', 'JSON_3', 'JSON_4'
]);
const CRIOS_TEACHER_JSON_COLUMNS = 4;
const CRIOS_TEACHER_CELL_CHARS = 45000;
const CRIOS_TEACHER_MAX_JSON_CHARS = CRIOS_TEACHER_JSON_COLUMNS * CRIOS_TEACHER_CELL_CHARS;
const CRIOS_TEACHER_KINDS = Object.freeze(['campaign', 'class', 'game']);
const CRIOS_TEACHER_OPERATIONS = Object.freeze(['whoami', 'listItems', 'getItem', 'saveItem', 'deleteItem']);
const CRIOS_TEACHER_DEFAULT_FIREBASE_API_KEY = 'AIzaSyACPFEnyD8MtG_FFZGcxqYRcs0XJE50zf8';
const CRIOS_TEACHER_TOKEN_CACHE_SECONDS = 600;
const CRIOS_TEACHER_LOCK_WAIT_MS = 10000;
const CRIOS_TEACHER_ERROR_CODES = Object.freeze({
  INVALID_REQUEST: 'INVALID_REQUEST',
  UNSUPPORTED_PROTOCOL: 'UNSUPPORTED_PROTOCOL',
  UNSUPPORTED_OPERATION: 'UNSUPPORTED_OPERATION',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  AUTH_INVALID: 'AUTH_INVALID',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  TOO_LARGE: 'TOO_LARGE',
  SERVER_BUSY: 'SERVER_BUSY',
  SERVER_ERROR: 'SERVER_ERROR'
});

function esEnvelopePostDocente(datos) {
  return Boolean(datos) && typeof datos === 'object' && !Array.isArray(datos) &&
    Object.keys(datos).length === 1 && datos.teacherRequest !== null &&
    typeof datos.teacherRequest === 'object' && !Array.isArray(datos.teacherRequest);
}

function respuestaDocente(solicitud, exito, datos, codigo, mensaje, reintentable) {
  const fuente = solicitud && typeof solicitud === 'object' ? solicitud : {};
  return {
    protocolVersion: CRIOS_TEACHER_PROTOCOL_VERSION,
    operation: typeof fuente.operation === 'string' ? fuente.operation : '',
    requestId: typeof fuente.requestId === 'string' ? fuente.requestId : '',
    success: exito,
    data: exito ? datos : null,
    error: exito ? null : {code: codigo, message: mensaje, retryable: Boolean(reintentable)}
  };
}

function textoDocente(valor, maximo) {
  if (typeof valor !== 'string') return '';
  const limpio = valor.trim();
  if (!limpio || limpio.length > maximo || /[\u0000-\u001F\u007F]/.test(limpio)) return '';
  return limpio;
}

function idDocente(valor) {
  const limpio = textoDocente(valor, 120);
  return limpio && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(limpio) ? limpio : '';
}

function validarSolicitudDocente(solicitud) {
  const claves = Object.keys(solicitud || {}).sort().join(',');
  if (claves !== 'idToken,operation,payload,protocolVersion,requestId') {
    return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'Teacher request envelope shape is invalid.'};
  }
  if (solicitud.protocolVersion !== CRIOS_TEACHER_PROTOCOL_VERSION) {
    return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.UNSUPPORTED_PROTOCOL, message: 'Teacher protocolVersion is unsupported.'};
  }
  if (CRIOS_TEACHER_OPERATIONS.indexOf(solicitud.operation) < 0) {
    return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.UNSUPPORTED_OPERATION, message: 'Teacher operation is unsupported.'};
  }
  if (!idDocente(solicitud.requestId) || !solicitud.payload || typeof solicitud.payload !== 'object' || Array.isArray(solicitud.payload)) {
    return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'Teacher requestId or payload is invalid.'};
  }
  if (typeof solicitud.idToken !== 'string' || !solicitud.idToken || solicitud.idToken.length > 4096) {
    return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.AUTH_REQUIRED, message: 'Sign-in is required.'};
  }
  const p = solicitud.payload;
  const op = solicitud.operation;
  if (op !== 'whoami' && CRIOS_TEACHER_KINDS.indexOf(p.kind) < 0) {
    return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'kind is invalid.'};
  }
  if ((op === 'getItem' || op === 'deleteItem') && !idDocente(p.itemId)) {
    return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'itemId is invalid.'};
  }
  if (op === 'saveItem') {
    if (p.itemId !== undefined && !idDocente(p.itemId)) return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'itemId is invalid.'};
    if (!textoDocente(p.title, 200)) return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'title is required.'};
    if (p.data === undefined || typeof p.data !== 'object' || p.data === null) return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'data must be an object.'};
    if (p.expectedUpdatedAt !== undefined && typeof p.expectedUpdatedAt !== 'string') return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.INVALID_REQUEST, message: 'expectedUpdatedAt is invalid.'};
  }
  return {ok: true};
}

function claveFirebaseDocente() {
  try {
    const propia = PropertiesService.getScriptProperties().getProperty('CRIOS_FIREBASE_API_KEY');
    if (propia) return propia;
  } catch (sinPropiedades) {}
  return CRIOS_TEACHER_DEFAULT_FIREBASE_API_KEY;
}

function hashTokenDocente(token) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8);
  return 'crios-docente-' + bytes.map(function(b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

// Comprueba el ID token con Google. Devuelve {uid, email, name} o null.
function verificarTokenDocente(idToken) {
  const cache = CacheService.getScriptCache();
  const claveCache = hashTokenDocente(idToken);
  const guardado = cache.get(claveCache);
  if (guardado) return JSON.parse(guardado);
  const respuesta = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(claveFirebaseDocente()), {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({idToken: idToken}),
    muteHttpExceptions: true
  });
  if (respuesta.getResponseCode() !== 200) return null;
  const cuerpo = JSON.parse(respuesta.getContentText() || '{}');
  const usuario = cuerpo && Array.isArray(cuerpo.users) ? cuerpo.users[0] : null;
  const uid = usuario ? idDocente(usuario.localId) : '';
  const conGoogle = usuario && Array.isArray(usuario.providerUserInfo) &&
    usuario.providerUserInfo.some(function(p) { return p && p.providerId === 'google.com'; });
  if (!uid || !conGoogle || usuario.disabled === true) return null;
  const docente = {uid: uid, email: textoDocente(usuario.email || '', 320), name: textoDocente(usuario.displayName || '', 200)};
  cache.put(claveCache, JSON.stringify(docente), CRIOS_TEACHER_TOKEN_CACHE_SECONDS);
  return docente;
}

function hojaDocente(libro, crear) {
  let hoja = libro.getSheetByName(CRIOS_TEACHER_SHEET);
  if (!hoja) {
    if (!crear) return null;
    hoja = libro.insertSheet(CRIOS_TEACHER_SHEET);
    hoja.getRange(1, 1, 1, CRIOS_TEACHER_HEADERS.length).setValues([CRIOS_TEACHER_HEADERS.slice()]);
    hoja.setFrozenRows(1);
    return hoja;
  }
  const encabezados = hoja.getRange(1, 1, 1, CRIOS_TEACHER_HEADERS.length).getDisplayValues()[0];
  if (encabezados.join('|') !== CRIOS_TEACHER_HEADERS.join('|')) throw new Error('CRIOS_DOCENTE_DATOS headers are invalid.');
  return hoja;
}

// Filas del docente para un tipo, sin leer el JSON.
function filasDocente(hoja, uid, kind) {
  const ultima = hoja.getLastRow();
  if (ultima < 2) return [];
  const valores = hoja.getRange(2, 1, ultima - 1, 9).getDisplayValues();
  const filas = [];
  for (let i = 0; i < valores.length; i += 1) {
    const v = valores[i];
    if (v[0] === uid && v[2] === kind) {
      filas.push({row: i + 2, itemId: v[3], title: v[4], createdAt: v[5], updatedAt: v[6], deleted: v[7] === 'TRUE', bytes: Number(v[8])});
    }
  }
  return filas;
}

function leerJsonDocente(hoja, fila) {
  const partes = hoja.getRange(fila, 10, 1, CRIOS_TEACHER_JSON_COLUMNS).getDisplayValues()[0];
  return JSON.parse(partes.map(function(parte) { return parte.charAt(0) === '~' ? parte.slice(1) : parte; }).join(''));
}

function partirJsonDocente(json) {
  const partes = [];
  for (let i = 0; i < CRIOS_TEACHER_JSON_COLUMNS; i += 1) {
    // Cada parte empieza con "~" para que Sheets nunca la lea como fórmula,
    // número o fecha (un pedazo de JSON puede empezar con "=" o con dígitos).
    const parte = json.slice(i * CRIOS_TEACHER_CELL_CHARS, (i + 1) * CRIOS_TEACHER_CELL_CHARS);
    partes.push(parte ? '~' + parte : '');
  }
  return partes;
}

function nuevoIdDocente(kind) {
  return kind + '-' + Utilities.getUuid();
}

function ahoraDocente() {
  return new Date().toISOString();
}

function operarDocente(solicitud, docente, libro) {
  const p = solicitud.payload;
  if (solicitud.operation === 'whoami') return {ok: true, data: {uid: docente.uid, email: docente.email, name: docente.name}};

  if (solicitud.operation === 'listItems') {
    const hoja = hojaDocente(libro, false);
    const items = hoja ? filasDocente(hoja, docente.uid, p.kind).filter(function(f) { return !f.deleted; }) : [];
    items.sort(function(a, b) { return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0; });
    return {ok: true, data: {kind: p.kind, items: items.map(function(f) { return {itemId: f.itemId, title: f.title, createdAt: f.createdAt, updatedAt: f.updatedAt}; })}};
  }

  if (solicitud.operation === 'getItem') {
    const hoja = hojaDocente(libro, false);
    const fila = hoja ? filasDocente(hoja, docente.uid, p.kind).filter(function(f) { return f.itemId === p.itemId && !f.deleted; })[0] : null;
    if (!fila) return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.NOT_FOUND, message: 'Item was not found.'};
    return {ok: true, data: {kind: p.kind, itemId: fila.itemId, title: fila.title, createdAt: fila.createdAt, updatedAt: fila.updatedAt, data: leerJsonDocente(hoja, fila.row)}};
  }

  // Escrituras: con turno del documento, distinto del de las salas en vivo.
  const bloqueo = LockService.getDocumentLock();
  if (!bloqueo.tryLock(CRIOS_TEACHER_LOCK_WAIT_MS)) return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.SERVER_BUSY, message: 'Server is busy.', retryable: true};
  try {
    const hoja = hojaDocente(libro, true);
    const filas = filasDocente(hoja, docente.uid, p.kind);
    if (solicitud.operation === 'deleteItem') {
      const fila = filas.filter(function(f) { return f.itemId === p.itemId && !f.deleted; })[0];
      if (!fila) return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.NOT_FOUND, message: 'Item was not found.'};
      // Borrado lógico: el dato queda en la hoja para poder recuperarlo.
      hoja.getRange(fila.row, 7, 1, 2).setValues([[ahoraDocente(), 'TRUE']]);
      return {ok: true, data: {kind: p.kind, itemId: fila.itemId, deleted: true}};
    }

    const json = JSON.stringify(p.data);
    if (json.length > CRIOS_TEACHER_MAX_JSON_CHARS) return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.TOO_LARGE, message: 'data is too large.'};
    const itemId = p.itemId || nuevoIdDocente(p.kind);
    const existente = filas.filter(function(f) { return f.itemId === itemId; })[0];
    if (existente && p.expectedUpdatedAt !== undefined && !existente.deleted && existente.updatedAt !== p.expectedUpdatedAt) {
      return {ok: false, code: CRIOS_TEACHER_ERROR_CODES.CONFLICT, message: 'Item changed elsewhere.', data: {updatedAt: existente.updatedAt}};
    }
    const ahora = ahoraDocente();
    const creado = existente ? existente.createdAt : ahora;
    const fila = [docente.uid, docente.email, p.kind, itemId, textoDocente(p.title, 200), creado, ahora, 'FALSE', String(json.length)].concat(partirJsonDocente(json));
    if (existente) hoja.getRange(existente.row, 1, 1, fila.length).setValues([fila]);
    else hoja.appendRow(fila);
    return {ok: true, data: {kind: p.kind, itemId: itemId, title: fila[4], createdAt: creado, updatedAt: ahora}};
  } finally {
    bloqueo.releaseLock();
  }
}

function procesarSolicitudDocente(solicitud) {
  const validacion = validarSolicitudDocente(solicitud);
  if (!validacion.ok) return respuestaDocente(solicitud, false, null, validacion.code, validacion.message, false);
  let docente;
  try {
    docente = verificarTokenDocente(solicitud.idToken);
  } catch (errorVerificacion) {
    return respuestaDocente(solicitud, false, null, CRIOS_TEACHER_ERROR_CODES.SERVER_ERROR, 'Sign-in could not be checked.', true);
  }
  if (!docente) return respuestaDocente(solicitud, false, null, CRIOS_TEACHER_ERROR_CODES.AUTH_INVALID, 'Sign-in is invalid or expired.', false);
  try {
    const resultado = operarDocente(solicitud, docente, SpreadsheetApp.getActiveSpreadsheet());
    if (resultado.ok) return respuestaDocente(solicitud, true, resultado.data, null, null, false);
    const respuesta = respuestaDocente(solicitud, false, null, resultado.code, resultado.message, resultado.retryable);
    if (resultado.data) respuesta.error.data = resultado.data;
    return respuesta;
  } catch (error) {
    return respuestaDocente(solicitud, false, null, CRIOS_TEACHER_ERROR_CODES.SERVER_ERROR, 'Teacher data server failure.', true);
  }
}
