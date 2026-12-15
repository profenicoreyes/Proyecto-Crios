/*
 * CRIOS OS — Registro de misiones
 * Las misiones se registran aquí sin que el motor necesite conocer sus detalles.
 */
'use strict';

const REGISTRO_MISIONES = (() => {
  const catalogo = new Map();

  function validarMision(mision) {
    const camposObligatorios = [
      'id', 'numero', 'titulo', 'nombreCorto', 'mapa', 'clasificacion', 'curriculum',
      'narrativa', 'tipoActividad', 'duracionEstimadaMinutos', 'etiquetas', 'generar', 'contenido'
    ];

    camposObligatorios.forEach((campo) => {
      if (mision[campo] === undefined || mision[campo] === null) {
        throw new Error(`La misión ${mision.id || '(sin id)'} no define el campo obligatorio: ${campo}`);
      }
    });

    if (catalogo.has(mision.id)) {
      throw new Error(`Ya existe una misión registrada con el id: ${mision.id}`);
    }

    const dificultad = Number(mision.clasificacion && mision.clasificacion.dificultad);
    if (!Number.isInteger(dificultad) || dificultad < 1 || dificultad > 6) {
      throw new Error(`La misión ${mision.id} debe definir una dificultad entera entre 1 y 6.`);
    }

    const duracion = Number(mision.duracionEstimadaMinutos);
    if (!Number.isInteger(duracion) || duracion <= 0) {
      throw new Error(`La misión ${mision.id} debe definir una duración estimada positiva en minutos.`);
    }

    if (!window.CRIOS_CURRICULUM || typeof window.CRIOS_CURRICULUM.validateMissionReference !== 'function') {
      throw new Error('El catálogo curricular ANEP debe cargarse antes del registro de misiones.');
    }
    const curriculumValidation = window.CRIOS_CURRICULUM.validateMissionReference(mision.curriculum);
    if (!curriculumValidation.valid) {
      throw new Error(`La misión ${mision.id} tiene una referencia curricular inválida: ${curriculumValidation.issues.join(' ')}`);
    }

    if (typeof mision.generar !== 'function' || typeof mision.contenido !== 'function') {
      throw new Error(`La misión ${mision.id} debe definir generar() y contenido().`);
    }
  }

  function registrar(mision) {
    validarMision(mision);
    catalogo.set(mision.id, Object.freeze(mision));
    return mision;
  }

  function obtener(id) {
    return catalogo.get(id) || null;
  }

  function listar() {
    return Array.from(catalogo.values());
  }

  function filtrar(criterios = {}) {
    return listar().filter((mision) => {
      const clasificacion = mision.clasificacion;
      if (criterios.materia && clasificacion.materia !== criterios.materia) return false;
      if (criterios.tema && clasificacion.tema !== criterios.tema) return false;
      if (criterios.subtema && clasificacion.subtema !== criterios.subtema) return false;
      if (criterios.tipoActividad && mision.tipoActividad !== criterios.tipoActividad) return false;
      if (criterios.etiqueta && !mision.etiquetas.includes(criterios.etiqueta)) return false;
      return true;
    });
  }

  function obtenerPorCampana(campana) {
    if (!campana || !Array.isArray(campana.misiones)) return [];
    return campana.misiones.map(obtener).filter(Boolean);
  }

  return Object.freeze({ registrar, obtener, listar, filtrar, obtenerPorCampana });
})();

function elegirAlAzar(valores, aleatorio) {
  return valores[Math.floor(aleatorio() * valores.length)];
}

;
/* ---- js/misiones/matematica/geometria/areas/centro-energia.js ---- */
'use strict';

REGISTRO_MISIONES.registrar({
  id: 'energy', // Identificador histórico conservado para no romper partidas guardadas.
  numero: '01',
  titulo: 'Centro de Energía',
  nombreCorto: 'Energía',
  mapa: Object.freeze({ titulo: 'Centro de Energía', subtitulo: 'Calefacción', clase: 'm-energy' }),
  clasificacion: Object.freeze({ materia: 'matematica', tema: 'geometria', subtema: 'calculoAreas', nivel: 'educacion-media', dificultad: 2 }),
  curriculum: CRIOS_CURRICULUM.createMissionReference('anep-ebi-matematica-t5-g7-areas'),
  narrativa: Object.freeze({ ubicacion: 'Centro de Energía', objetivo: 'Determinar la superficie activa para distribuir la calefacción.' }),
  tipoActividad: 'respuesta-numerica-con-procedimiento',
  duracionEstimadaMinutos: 12,
  etiquetas: Object.freeze(['areas', 'rectangulo', 'sustraccion-de-areas', 'resolucion-de-problemas']),
  mensajeAria: 'Sin conocer la superficie activa no puedo distribuir correctamente la calefacción.',
  ejemploProcedimiento: 'Ejemplo: 24*8 - 5*3',
  generar(aleatorio, variante) {
    const anchoTotal=elegirAlAzar([20,22,24,26,28], aleatorio), altura=elegirAlAzar([6,7,8,9], aleatorio);
    const oeste=elegirAlAzar([7,8,9,10,11], aleatorio), anchoDano=elegirAlAzar([3,4,5,6], aleatorio), altoDano=elegirAlAzar([2,3,4], aleatorio);
    return {
      variant:variante,totalW:anchoTotal,height:altura,west:oeste,east:anchoTotal-oeste,damageW:anchoDano,damageH:altoDano,
      expected:anchoTotal*altura-anchoDano*altoDano,
      required:[anchoTotal,altura,anchoDano,altoDano],
      hint:'La superficie activa es la del rectángulo completo menos la zona dañada. Si querés reconstruir el sector este: ancho total − sector oeste.'
    };
  },
  contenido(d) {
    return {
      text:`El módulo ocupa un rectángulo de <strong>${d.totalW} m de ancho</strong> y <strong>${d.height} m de altura</strong>. El sector oeste ocupa ${d.west} m del ancho. Una zona dañada de <strong>${d.damageW} m × ${d.damageH} m</strong> ya no debe calefaccionarse.`,
      question:'¿Qué superficie continúa calefaccionándose?',
      svg:`<svg viewBox="0 0 700 430"><g fill="none" stroke="#80e8ff" stroke-width="4"><rect x="120" y="105" width="460" height="210"/><line x1="${120+460*d.west/d.totalW}" y1="105" x2="${120+460*d.west/d.totalW}" y2="315"/><rect x="420" y="210" width="96" height="72" stroke="#ff5b6b"/></g><g fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle"><text x="350" y="60">${d.totalW} m</text><text x="205" y="205">${d.west} m</text><text x="440" y="205">¿ ?</text></g><text x="62" y="215" fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle" transform="rotate(-90 62 215)">${d.height} m</text><g fill="#ff9aa4" font-size="18" font-family="Arial" text-anchor="middle"><text x="468" y="242">ZONA DAÑADA</text><text x="468" y="266">${d.damageW} m × ${d.damageH} m</text></g></svg>`
    };
  }
});

;
/* ---- js/misiones/matematica/geometria/areas/invernadero.js ---- */
'use strict';

REGISTRO_MISIONES.registrar({
  id: 'greenhouse',
  numero: '02',
  titulo: 'Invernadero',
  nombreCorto: 'Invernadero',
  mapa: Object.freeze({ titulo: 'Invernadero', subtitulo: 'Cultivos', clase: 'm-green' }),
  clasificacion: Object.freeze({ materia: 'matematica', tema: 'geometria', subtema: 'calculoAreas', nivel: 'educacion-media', dificultad: 2 }),
  curriculum: CRIOS_CURRICULUM.createMissionReference('anep-ebi-matematica-t5-g7-areas'),
  narrativa: Object.freeze({ ubicacion: 'Invernadero', objetivo: 'Determinar la superficie que todavía puede destinarse a cultivos.' }),
  tipoActividad: 'respuesta-numerica-con-procedimiento',
  duracionEstimadaMinutos: 12,
  etiquetas: Object.freeze(['areas', 'rectangulo', 'triangulo', 'ajustes-de-superficie']),
  mensajeAria: 'Necesito determinar la superficie que todavía puede destinarse a la producción de alimentos.',
  ejemploProcedimiento: 'Ejemplo: 24*8 - 5*3',
  generar(aleatorio, variante) {
    const ancho=elegirAlAzar([16,18,20,22], aleatorio), altura=elegirAlAzar([10,12,14], aleatorio);
    const base=elegirAlAzar([4,6,8], aleatorio), alturaTriangulo=elegirAlAzar([3,4,5,6], aleatorio), perdida=elegirAlAzar([12,15,18,20], aleatorio), recuperada=elegirAlAzar([4,6,7,9], aleatorio);
    return {
      variant:variante,width:ancho,height:altura,base,triH:alturaTriangulo,loss:perdida,recovered:recuperada,
      expected:ancho*altura-(base*alturaTriangulo/2)-perdida+recuperada,
      required:[ancho,altura,base,alturaTriangulo,perdida,recuperada],
      hint:'Primero calculá el área total. El estanque triangular no se cultiva. Después aplicá la pérdida y la recuperación.'
    };
  },
  contenido(d) {
    return {
      text:`El invernadero mide <strong>${d.width} m × ${d.height} m</strong>. El estanque triangular tiene <strong>${d.base} m de base</strong> y <strong>${d.triH} m de altura</strong>. La tormenta inutilizó ${d.loss} m² y luego se recuperaron ${d.recovered} m².`,
      question:'¿Qué superficie puede cultivarse actualmente?',
      svg:`<svg viewBox="0 0 700 430"><g fill="none" stroke="#80e8ff" stroke-width="4"><rect x="120" y="90" width="460" height="260"/><path d="M270 295 L430 295 L350 175 Z" stroke="#ffb62e"/><line x1="350" y1="175" x2="350" y2="295" stroke-dasharray="8 8"/></g><g fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle"><text x="350" y="48">${d.width} m</text></g><text x="63" y="220" fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle" transform="rotate(-90 63 220)">${d.height} m</text><g fill="#ffd179" font-size="18" font-family="Arial" text-anchor="middle"><text x="350" y="340">base: ${d.base} m</text><text x="385" y="235">altura: ${d.triH} m</text></g></svg>`
    };
  }
});

;
/* ---- js/misiones/matematica/geometria/areas/banco-hielo.js ---- */
'use strict';

REGISTRO_MISIONES.registrar({
  id: 'ice',
  numero: '03',
  titulo: 'Banco de Hielo',
  nombreCorto: 'Banco de Hielo',
  mapa: Object.freeze({ titulo: 'Banco de Hielo', subtitulo: 'Muestras', clase: 'm-ice' }),
  clasificacion: Object.freeze({ materia: 'matematica', tema: 'geometria', subtema: 'calculoAreas', nivel: 'educacion-media', dificultad: 2 }),
  curriculum: CRIOS_CURRICULUM.createMissionReference('anep-ebi-matematica-t5-g7-areas'),
  narrativa: Object.freeze({ ubicacion: 'Banco de Hielo', objetivo: 'Calcular la superficie exterior operativa alrededor de la cámara circular.' }),
  tipoActividad: 'respuesta-numerica-con-procedimiento',
  duracionEstimadaMinutos: 12,
  etiquetas: Object.freeze(['areas', 'cuadrado', 'circulo', 'radio-y-diametro', 'sustraccion-de-areas']),
  mensajeAria: 'La cámara circular contiene las muestras. Solo la superficie exterior puede utilizarse para el trabajo técnico.',
  ejemploProcedimiento: 'Ejemplo: 24*8 - 5*3',
  generar(aleatorio, variante) {
    const lado=elegirAlAzar([14,16,18,20], aleatorio), diametro=elegirAlAzar([8,10,12], aleatorio), recuperada=elegirAlAzar([8,10,12,14], aleatorio), sellada=elegirAlAzar([4,6,8,10], aleatorio);
    const radio=diametro/2;
    return {
      variant:variante,side:lado,diam:diametro,rad:radio,pi:3,recovered:recuperada,sealed:sellada,
      expected:lado*lado-(3*radio*radio)+recuperada-sellada,
      required:[lado,diametro,3,recuperada,sellada],
      alternatives:[[lado,lado,3,radio,radio,recuperada,sellada]],
      hint:'La fórmula del círculo necesita el radio. El radio es la mitad del diámetro. La cámara circular no pertenece al espacio operativo.'
    };
  },
  contenido(d) {
    return {
      text:`La sala es cuadrada y mide <strong>${d.side} m de lado</strong>. La cámara circular tiene <strong>${d.diam} m de diámetro</strong>. Usen <strong>π ≈ 3</strong>. Se recuperaron ${d.recovered} m² de corredor y se sellaron ${d.sealed} m².`,
      question:'¿Qué superficie exterior queda operativa?',
      svg:`<svg viewBox="0 0 700 430"><g fill="none" stroke="#80e8ff" stroke-width="4"><rect x="180" y="55" width="340" height="340"/><circle cx="350" cy="225" r="112" stroke="#ffb62e"/><line x1="238" y1="225" x2="462" y2="225" stroke="#ffb62e"/></g><g fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle"><text x="350" y="35">${d.side} m</text></g><text x="145" y="230" fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle" transform="rotate(-90 145 230)">${d.side} m</text><g fill="#ffd179" font-size="18" font-family="Arial" text-anchor="middle"><text x="350" y="214">DIÁMETRO</text><text x="350" y="244">${d.diam} m</text></g><text x="560" y="380" fill="#dff9ff" font-size="20" font-family="Arial">π ≈ 3</text></svg>`
    };
  }
});

;
/* ---- js/misiones/matematica/geometria/areas/hangar-perforacion.js ---- */
'use strict';

REGISTRO_MISIONES.registrar({
  id: 'hangar',
  numero: '04',
  titulo: 'Hangar de Perforación',
  nombreCorto: 'Hangar',
  mapa: Object.freeze({ titulo: 'Hangar', subtitulo: 'Perforación', clase: 'm-hangar' }),
  clasificacion: Object.freeze({ materia: 'matematica', tema: 'geometria', subtema: 'calculoAreas', nivel: 'educacion-media', dificultad: 3 }),
  curriculum: CRIOS_CURRICULUM.createMissionReference('anep-ebi-matematica-t5-g7-areas'),
  narrativa: Object.freeze({ ubicacion: 'Hangar de Perforación', objetivo: 'Determinar la superficie libre segura para maniobrar.' }),
  tipoActividad: 'respuesta-numerica-con-procedimiento',
  duracionEstimadaMinutos: 15,
  etiquetas: Object.freeze(['areas', 'figura-compuesta', 'planta-en-l', 'ajustes-de-superficie']),
  mensajeAria: 'El vehículo perforador necesita una superficie libre segura para maniobrar.',
  ejemploProcedimiento: 'Ejemplo: 24*8 - 5*3',
  generar(aleatorio, variante) {
    const ancho=elegirAlAzar([20,22,24,26], aleatorio), altura=elegirAlAzar([12,14,16], aleatorio), superior=elegirAlAzar([11,12,13,14,15], aleatorio), altoInferior=elegirAlAzar([5,6,7], aleatorio);
    const anchoBloqueo=elegirAlAzar([3,4,5], aleatorio), altoBloqueo=elegirAlAzar([3,4,5], aleatorio), recuperada=elegirAlAzar([4,6,8], aleatorio);
    return {
      variant:variante,width:ancho,height:altura,upper:superior,lowerH:altoInferior,missingW:ancho-superior,missingH:altura-altoInferior,blockW:anchoBloqueo,blockH:altoBloqueo,recovered:recuperada,
      expected:ancho*altura-(superior*altoInferior)-(anchoBloqueo*altoBloqueo)+recuperada,
      required:[ancho,altura,superior,altoInferior,anchoBloqueo,altoBloqueo,recuperada],
      alternatives:[],
      hint:'Calculá el área exterior, restá la superficie indicada por el brazo superior y el inferior, descontá la zona bloqueada y sumá el corredor recuperado.'
    };
  },
  contenido(d) {
    return {
      text:`La planta en L tiene medidas exteriores de <strong>${d.width} m × ${d.height} m</strong>. El brazo horizontal mide <strong>${d.upper} m de largo</strong> y el brazo vertical mide <strong>${d.lowerH} m de ancho</strong>. Una zona de ${d.blockW} m × ${d.blockH} m está bloqueada y se recuperaron ${d.recovered} m² de corredor.`,
      question:'¿Qué superficie queda disponible para maniobrar?',
      svg:`<svg viewBox="0 0 700 430"><path d="M130 80 H570 V190 H390 V350 H130 Z" fill="none" stroke="#80e8ff" stroke-width="5"/><rect x="185" y="245" width="100" height="72" fill="none" stroke="#ff5b6b" stroke-width="4"/><g fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle"><text x="350" y="35">${d.width} m</text><text x="480" y="235">${d.upper} m</text><text x="435" y="280" transform="rotate(-90 435 280)">${d.lowerH} m</text><text x="480" y="178">¿ ?</text></g><text x="72" y="220" fill="#dff9ff" font-size="20" font-family="Arial" text-anchor="middle" transform="rotate(-90 72 220)">${d.height} m</text><g fill="#ff9aa4" font-size="17" font-family="Arial" text-anchor="middle"><text x="235" y="274">ZONA BLOQUEADA</text><text x="235" y="298">${d.blockW} m × ${d.blockH} m</text></g></svg>`
    };
  }
});

/* CRIOS bundle runtime-missions (strict), generado por tools/build-runtime-bundles.js. No editar a mano.
 * Primer archivo: js/nucleo/registro-misiones.js */
