const NOMBRE_HOJA_GENERAL = 'Hoja 1';
const NOMBRE_HOJA_CONFIG = 'CONFIG';
const FILA_INICIAL_GRUPOS = 2;

const ENCABEZADOS = [
  'ID SESIÓN',
  'FECHA',
  'NOMBRE',
  'VARIANTE',
  'HORA INICIO',
  'HORA FIN',
  'TIEMPO (SEGUNDOS)',
  'RESPUESTAS',
  'ACIERTOS',
  'INTENTOS',
  'PISTAS',
  'PUNTAJE',
  'NOTA SUGERIDA',
  'DEVOLUCIÓN',
  'VERSIÓN',
  'PERSONAJE',
  'GRUPO'
];

function doPost(e) {
  let datos;
  try {
    datos = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (errorParseo) {
    return responder({ok: false, error: String(errorParseo)});
  }

  if (typeof esEnvelopePostLiveRoomRemota === 'function' && esEnvelopePostLiveRoomRemota(datos)) {
    return responder(procesarSolicitudLiveRoomRemota(datos.liveRoomRequest));
  }

  if (typeof esEnvelopePostDocente === 'function' && esEnvelopePostDocente(datos)) {
    return responder(procesarSolicitudDocente(datos.teacherRequest));
  }

  if (typeof esEnvelopePostPublicacionRemota === 'function' && esEnvelopePostPublicacionRemota(datos)) {
    return responder(procesarSolicitudPublicacionRemota(datos.request, {}));
  }

  return responder(guardarResultadoSesion(datos));
}

// Guardado de resultados de alumnos.
// El navegador envía estos datos con fetch no-cors: nunca ve la respuesta ni puede
// reintentar. Por eso el servidor no debe perder un envío aunque haya mucho tráfico:
// 1. valida antes de pedir turno;
// 2. usa el bloqueo del documento, distinto del bloqueo que usan las salas en vivo,
//    así los resultados no hacen fila detrás de las llamadas de las salas;
// 3. si igual no consigue turno a tiempo, deja el envío en la hoja de pendientes
//    (appendRow no necesita turno) y lo escribe el próximo guardado que lo consiga.
const NOMBRE_HOJA_PENDIENTES = 'CRIOS_RESULTADOS_PENDIENTES';
const ESPERA_TURNO_RESULTADOS_MS = 25000;
const MAX_PENDIENTES_POR_LLAMADA = 50;

function guardarResultadoSesion(datos) {
  const idSesion = textoSeguro(datos && datos.idSesion);
  const grupo = textoSeguro(datos && datos.grupo);

  try {
    if (!idSesion) {
      throw new Error('Falta el ID de sesión.');
    }

    if (!grupo) {
      throw new Error('Falta el grupo.');
    }

    nombreSeguroDeHoja(grupo);
  } catch (errorValidacion) {
    return {ok: false, error: String(errorValidacion)};
  }

  let bloqueo = null;
  let tieneTurno = false;

  try {
    bloqueo = obtenerBloqueoResultados();
    tieneTurno = bloqueo.tryLock(ESPERA_TURNO_RESULTADOS_MS);
    const libro = SpreadsheetApp.getActiveSpreadsheet();

    if (!tieneTurno) {
      encolarResultadoPendiente(libro, datos);
      return {ok: true, accion: 'en_cola', idSesion: idSesion};
    }

    procesarResultadosPendientesConTurno(libro);
    const resultado = escribirResultadoSesion(libro, datos);

    return {
      ok: true,
      accion: resultado.accion,
      fila: resultado.fila,
      hoja: resultado.hoja,
      hojaGeneral: resultado.hojaGeneral,
      idSesion: idSesion
    };
  } catch (error) {
    return {ok: false, error: String(error)};
  } finally {
    if (tieneTurno) {
      bloqueo.releaseLock();
    }
  }
}

function obtenerBloqueoResultados() {
  const bloqueoDocumento = typeof LockService.getDocumentLock === 'function'
    ? LockService.getDocumentLock()
    : null;
  return bloqueoDocumento || LockService.getScriptLock();
}

function escribirResultadoSesion(libro, datos) {
  const grupo = textoSeguro(datos.grupo);
  const hojaGeneral = obtenerOCrearHoja(libro, NOMBRE_HOJA_GENERAL);
  const hojaGrupo = obtenerOCrearHoja(libro, nombreSeguroDeHoja(grupo));

  prepararEncabezados(hojaGeneral);
  prepararEncabezados(hojaGrupo);

  guardarOActualizar(hojaGeneral, datos);
  const resultadoGrupo = guardarOActualizar(hojaGrupo, datos);

  return {
    accion: resultadoGrupo.accion,
    fila: resultadoGrupo.fila,
    hoja: hojaGrupo.getName(),
    hojaGeneral: hojaGeneral.getName()
  };
}

function encolarResultadoPendiente(libro, datos) {
  const hoja = obtenerOCrearHoja(libro, NOMBRE_HOJA_PENDIENTES);
  // El JSON empieza siempre con "{", así que la hoja nunca lo toma como fórmula.
  hoja.appendRow([
    new Date().toISOString(),
    textoSeguro(datos.idSesion),
    JSON.stringify(datos)
  ]);
}

// Debe llamarse con el turno de resultados tomado.
function procesarResultadosPendientesConTurno(libro) {
  const hoja = libro.getSheetByName(NOMBRE_HOJA_PENDIENTES);
  if (!hoja) return 0;

  const ultimaFila = hoja.getLastRow();
  if (ultimaFila < 1) return 0;

  const cantidad = Math.min(ultimaFila, MAX_PENDIENTES_POR_LLAMADA);
  const filas = hoja.getRange(1, 1, cantidad, 3).getDisplayValues();

  filas.forEach(fila => {
    let pendiente = null;
    try {
      pendiente = JSON.parse(String(fila[2] || ''));
    } catch (errorParseo) {
      pendiente = null;
    }
    if (!pendiente || !textoSeguro(pendiente.idSesion) || !textoSeguro(pendiente.grupo)) {
      return;
    }
    try {
      escribirResultadoSesion(libro, pendiente);
    } catch (errorPendiente) {
      // Un pendiente roto no frena a los demás ni al envío actual.
      console.warn('No se pudo escribir un resultado pendiente: ' + String(errorPendiente));
    }
  });

  // Los envíos nuevos se agregan siempre al final, así que borrar las primeras
  // filas solo quita las que ya se procesaron. Una hoja no puede quedar sin filas.
  if (cantidad >= hoja.getMaxRows()) {
    hoja.insertRowsAfter(hoja.getMaxRows(), 1);
  }
  hoja.deleteRows(1, cantidad);
  return cantidad;
}

// Para correr a mano desde el editor de Apps Script si quedaron pendientes.
function procesarResultadosPendientes() {
  const bloqueo = obtenerBloqueoResultados();
  if (!bloqueo.tryLock(ESPERA_TURNO_RESULTADOS_MS)) {
    return {ok: false, ocupado: true};
  }
  try {
    const procesados = procesarResultadosPendientesConTurno(SpreadsheetApp.getActiveSpreadsheet());
    return {ok: true, procesados: procesados};
  } finally {
    bloqueo.releaseLock();
  }
}

function doGet(e) {
  try {
    const accion = e && e.parameter ? String(e.parameter.accion || '') : '';

    if (accion === 'grupos') {
      const grupos = leerGruposConfigurados();
      return responder({
        ok: true,
        sistema: 'CRIOS',
        grupos: grupos
      });
    }

    if (accion === 'getPublication' && typeof construirSolicitudGetPublicacionRemota === 'function') {
      return responder(procesarSolicitudPublicacionRemota(
        construirSolicitudGetPublicacionRemota(e.parameter),
        {writeToken: ''}
      ));
    }

    return responder({
      ok: true,
      sistema: 'CRIOS',
      estado: 'Servidor activo'
    });
  } catch (error) {
    return responder({ok: false, error: String(error), grupos: []});
  }
}

function leerGruposConfigurados() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = libro.getSheetByName(NOMBRE_HOJA_CONFIG);

  if (!hoja) {
    throw new Error(
      'No existe la hoja CONFIG. Creala y escribí los grupos en la columna A desde la fila 2.'
    );
  }

  const ultimaFila = hoja.getLastRow();
  if (ultimaFila < FILA_INICIAL_GRUPOS) return [];

  const valores = hoja
    .getRange(FILA_INICIAL_GRUPOS, 1, ultimaFila - FILA_INICIAL_GRUPOS + 1, 1)
    .getDisplayValues()
    .flat()
    .map(valor => String(valor || '').trim())
    .filter(Boolean);

  return [...new Set(valores)];
}

function obtenerOCrearHoja(libro, nombre) {
  return libro.getSheetByName(nombre) || libro.insertSheet(nombre);
}

function prepararEncabezados(hoja) {
  const rango = hoja.getRange(1, 1, 1, ENCABEZADOS.length);
  const actuales = rango.getDisplayValues()[0];
  const necesitaActualizar = ENCABEZADOS.some(
    (encabezado, indice) => actuales[indice] !== encabezado
  );

  if (necesitaActualizar) {
    rango.setValues([ENCABEZADOS]);
    rango.setFontWeight('bold');
    hoja.setFrozenRows(1);
  }
}

function guardarOActualizar(hoja, datos) {
  const idSesion = textoSeguro(datos.idSesion);
  const filaExistente = buscarFilaPorId(hoja, idSesion);
  const fila = filaExistente || hoja.getLastRow() + 1;
  const fechaOriginal = filaExistente
    ? hoja.getRange(fila, 2).getValue()
    : new Date();

  const valores = [[
    idSesion,
    fechaOriginal || new Date(),
    textoSeguro(datos.nombre),
    textoSeguro(datos.variante),
    textoSeguro(datos.horaInicio),
    textoSeguro(datos.horaFin),
    numeroOBlanco(datos.tiempoSegundos),
    JSON.stringify(datos.respuestas || {}),
    numeroOBlanco(datos.aciertos),
    numeroOBlanco(datos.intentos),
    numeroOBlanco(datos.pistas),
    numeroOBlanco(datos.puntaje),
    numeroOBlanco(datos.notaSugerida),
    textoSeguro(datos.devolucion),
    textoSeguro(datos.version),
    textoSeguro(datos.personaje),
    textoSeguro(datos.grupo)
  ]];

  hoja.getRange(fila, 1, 1, valores[0].length).setValues(valores);

  return {
    accion: filaExistente ? 'actualizada' : 'creada',
    fila: fila
  };
}

function buscarFilaPorId(hoja, idSesion) {
  const ultimaFila = hoja.getLastRow();
  if (ultimaFila < 2) return 0;

  const coincidencia = hoja
    .getRange(2, 1, ultimaFila - 1, 1)
    .createTextFinder(idSesion)
    .matchEntireCell(true)
    .findNext();

  return coincidencia ? coincidencia.getRow() : 0;
}

function nombreSeguroDeHoja(grupo) {
  const limpio = String(grupo || '')
    .trim()
    .replace(/[\\\/\?\*\[\]\:]/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 90);

  if (!limpio) {
    throw new Error('El nombre del grupo no es válido.');
  }

  return 'GRUPO - ' + limpio;
}

function textoSeguro(valor) {
  if (valor === undefined || valor === null) return '';
  const texto = String(valor).trim();
  return /^[=+\-@]/.test(texto) ? "'" + texto : texto;
}

function numeroOBlanco(valor) {
  if (valor === '' || valor === undefined || valor === null) return '';
  const resultado = Number(valor);
  return Number.isFinite(resultado) ? resultado : '';
}

function responder(contenido) {
  return ContentService
    .createTextOutput(JSON.stringify(contenido))
    .setMimeType(ContentService.MimeType.JSON);
}
