/* CRIOS — Oferta educativa de ANEP según el Marco Curricular Nacional.
 *
 * Educación Básica Integrada (EBI): tres ciclos y seis tramos.
 *   Primer ciclo: tramo 1 (inicial 3, 4 y 5 años) y tramo 2 (1.º y 2.º), en la escuela.
 *   Segundo ciclo: tramo 3 (3.º y 4.º) y tramo 4 (5.º y 6.º), en la escuela.
 *   Tercer ciclo: tramo 5 (7.º y 8.º) y tramo 6 (9.º), en liceos (DGES) y UTU (DGETP).
 * Educación Media Superior (EMS): tramo 7 (1.º) y tramo 8 (2.º y 3.º), en bachillerato y UTU.
 *
 * Unidades curriculares por tramo según el Plan de EBI 2023 (resolución de
 * CODICEN de julio de 2022), la circular de programas del segundo ciclo de EBI
 * (DGETP, enero de 2024) y la circular de programas de primer grado de EMS 2023.
 * Cada unidad indica qué asignaturas de la taxonomía de CRIOS le corresponden,
 * para contar las misiones que tiene.
 * Fuentes:
 *   https://www.anep.edu.uy/sites/default/files/images/2022/Resoluciones/202207/AAA0220382597.pdf
 *   https://www.utu.edu.uy/wp-content/themes/balpadraUTU/data/archivodigital/circulares/2024/01/Circular%20N%C2%B0%203%20Programas%20del%20Segundo%20Ciclo%20del%20Plan%20de%20Educaci%C3%B3n%20B%C3%A1sica%20Integrada%20%28EBI%29.pdf
 *   https://www.utu.edu.uy/wp-content/themes/balpadraUTU/data/archivodigital/circulares/2024/01/Circular%20N%C2%B01%20Programas%20de%20primer%20grado%20de%20educaci%C3%B3n%20Media%20Superior%202023.pdf
 */
(function(){
  'use strict';

  function deepFreeze(value){
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ deepFreeze(value[key]); });
    return Object.freeze(value);
  }

  var ESPACIOS = {
    cientificoMatematico: 'Científico-matemático',
    comunicacion: 'Comunicación',
    cienciasSociales: 'Ciencias sociales y humanidades',
    creativoArtistico: 'Creativo-artístico',
    desarrolloPersonal: 'Desarrollo personal y conciencia corporal',
    tecnicoTecnologico: 'Técnico-tecnológico'
  };
  var ESPACIO_ORDEN = ['cientificoMatematico', 'comunicacion', 'cienciasSociales', 'creativoArtistico', 'desarrolloPersonal', 'tecnicoTecnologico'];

  function u(id, nombre, espacio, materias){ return {id: id, nombre: nombre, espacio: espacio, materias: materias}; }

  // Escuela: tramos 2 a 4 (1.º a 6.º).
  var ESCUELA = [
    u('matematica', 'Matemática', 'cientificoMatematico', ['matematica']),
    u('fisicaQuimica', 'Física y Química', 'cientificoMatematico', ['fisicoQuimica', 'fisica', 'quimica']),
    u('cienciasAmbiente', 'Ciencias del ambiente (Biología)', 'cientificoMatematico', ['biologia']),
    u('cienciasTierra', 'Ciencias de la Tierra y el Espacio: Astronomía y Geología', 'cientificoMatematico', ['cienciasTierra', 'astronomia']),
    u('lengua', 'Lengua española', 'comunicacion', ['lengua']),
    u('lenguasExtranjeras', 'Segundas lenguas y lenguas extranjeras', 'comunicacion', ['ingles', 'portugues']),
    u('historia', 'Historia', 'cienciasSociales', ['historia']),
    u('geografia', 'Geografía', 'cienciasSociales', ['geografia']),
    u('ciudadania', 'Formación para la ciudadanía', 'cienciasSociales', ['ciudadania']),
    u('artesVisuales', 'Artes visuales y plásticas', 'creativoArtistico', ['artesVisuales']),
    u('musica', 'Música', 'creativoArtistico', ['musica']),
    u('literatura', 'Literatura', 'creativoArtistico', ['literatura']),
    u('teatroDanza', 'Teatro y danza', 'creativoArtistico', ['teatroDanza']),
    u('educacionFisica', 'Educación física', 'desarrolloPersonal', ['educacionFisica']),
    u('computacion', 'Ciencias de la computación y tecnología educativa', 'tecnicoTecnologico', ['computacion', 'tecnologia'])
  ];

  var TRAMO_5 = [
    u('matematica', 'Matemática', 'cientificoMatematico', ['matematica']),
    u('fisicoQuimicas', 'Ciencias Físico-Químicas', 'cientificoMatematico', ['fisicoQuimica', 'fisica', 'quimica']),
    u('biologia', 'Biología (Ciencias del ambiente)', 'cientificoMatematico', ['biologia', 'cienciasTierra']),
    u('lengua', 'Lengua española', 'comunicacion', ['lengua']),
    u('ingles', 'Inglés', 'comunicacion', ['ingles']),
    u('historia', 'Historia', 'cienciasSociales', ['historia']),
    u('geografia', 'Geografía', 'cienciasSociales', ['geografia']),
    u('arte', 'Arte (artes visuales, música, imagen y diseño)', 'creativoArtistico', ['artesVisuales', 'musica', 'literatura', 'teatroDanza']),
    u('educacionFisica', 'Educación física', 'desarrolloPersonal', ['educacionFisica']),
    u('computacion', 'Ciencias de la Computación (liceo) / Tecnología (UTU)', 'tecnicoTecnologico', ['computacion', 'tecnologia'])
  ];

  var TRAMO_6 = [
    u('matematica', 'Matemática', 'cientificoMatematico', ['matematica']),
    u('fisica', 'Física', 'cientificoMatematico', ['fisica', 'fisicoQuimica']),
    u('quimica', 'Química', 'cientificoMatematico', ['quimica']),
    u('biologia', 'Biología', 'cientificoMatematico', ['biologia', 'cienciasTierra']),
    u('comunicacionSociedad', 'Comunicación y sociedad', 'comunicacion', ['comunicacionSociedad', 'lengua']),
    u('ingles', 'Inglés', 'comunicacion', ['ingles']),
    u('historia', 'Historia', 'cienciasSociales', ['historia']),
    u('ciudadania', 'Formación para la ciudadanía', 'cienciasSociales', ['ciudadania', 'geografia']),
    u('arte', 'Arte con énfasis en literatura', 'creativoArtistico', ['literatura', 'artesVisuales', 'musica', 'teatroDanza']),
    u('educacionFisica', 'Educación física', 'desarrolloPersonal', ['educacionFisica']),
    u('computacion', 'Ciencias de la Computación (liceo) / Tecnología (UTU)', 'tecnicoTecnologico', ['computacion', 'tecnologia'])
  ];

  var EMS = [
    u('matematica', 'Matemática', 'cientificoMatematico', ['matematica']),
    u('fisica', 'Física', 'cientificoMatematico', ['fisica', 'fisicoQuimica']),
    u('quimica', 'Química', 'cientificoMatematico', ['quimica']),
    u('biologia', 'Biología', 'cientificoMatematico', ['biologia']),
    u('cienciasEspacio', 'Ciencias del espacio y tecnologías aplicadas', 'cientificoMatematico', ['astronomia', 'cienciasTierra']),
    u('lenguaLiteratura', 'Lengua y literatura', 'comunicacion', ['lengua', 'literatura']),
    u('ingles', 'Inglés', 'comunicacion', ['ingles']),
    u('otrasLenguas', 'Otras lenguas (portugués, italiano, francés)', 'comunicacion', ['portugues', 'italianoFrances']),
    u('filosofia', 'Filosofía', 'cienciasSociales', ['filosofia']),
    u('historia', 'Historia', 'cienciasSociales', ['historia']),
    u('ciudadania', 'Ciudadanía y sociedad del conocimiento', 'cienciasSociales', ['ciudadania', 'sociologia', 'derecho', 'psicologia']),
    u('territorio', 'Territorio y ambiente (Geografía)', 'cienciasSociales', ['geografia']),
    u('economia', 'Economía, gestión y administración', 'cienciasSociales', ['economia']),
    u('arte', 'Arte, comunicación visual y diseño', 'creativoArtistico', ['artesVisuales', 'musica', 'teatroDanza']),
    u('educacionFisica', 'Educación física y técnicas del deporte', 'desarrolloPersonal', ['educacionFisica']),
    u('cienciaDatos', 'Introducción a la ciencia de datos y tecnologías digitales', 'tecnicoTecnologico', ['computacion', 'tecnologia']),
    u('tecnicoTecnologico', 'Espacio técnico-tecnológico (orientaciones de UTU)', 'tecnicoTecnologico', ['educacionTecnica'])
  ];

  function g(nivelCodigo, grado, tramo, nombre){ return {nivelCodigo: nivelCodigo, grado: grado, tramo: tramo, nombre: nombre}; }

  var CICLOS = [
    {id: 'ebi1', nombre: 'Primer ciclo de EBI', detalle: 'Educación inicial, 1.º y 2.º · Escuela', nivelCodigo: 'EBI',
      grados: [g('EBI', 1, 2, '1.º grado'), g('EBI', 2, 2, '2.º grado')]},
    {id: 'ebi2', nombre: 'Segundo ciclo de EBI', detalle: '3.º a 6.º grado · Escuela', nivelCodigo: 'EBI',
      grados: [g('EBI', 3, 3, '3.º grado'), g('EBI', 4, 3, '4.º grado'), g('EBI', 5, 4, '5.º grado'), g('EBI', 6, 4, '6.º grado')]},
    {id: 'ebi3', nombre: 'Tercer ciclo de EBI', detalle: '7.º a 9.º grado · Liceo y UTU', nivelCodigo: 'EBI',
      grados: [g('EBI', 7, 5, '7.º grado'), g('EBI', 8, 5, '8.º grado'), g('EBI', 9, 6, '9.º grado')]},
    {id: 'ems', nombre: 'Educación Media Superior', detalle: '1.º a 3.º · Bachillerato y UTU', nivelCodigo: 'EMS',
      grados: [g('EMS', 1, 7, '1.º de EMS'), g('EMS', 2, 8, '2.º de EMS'), g('EMS', 3, 8, '3.º de EMS')]}
  ];

  var UNIDADES_POR_TRAMO = {2: ESCUELA, 3: ESCUELA, 4: ESCUELA, 5: TRAMO_5, 6: TRAMO_6, 7: EMS, 8: EMS};

  function cicloDe(nivelCodigo, grado){
    return CICLOS.filter(function(ciclo){
      return ciclo.grados.some(function(item){ return item.nivelCodigo === nivelCodigo && item.grado === grado; });
    })[0] || null;
  }

  function gradoDe(nivelCodigo, grado){
    var ciclo = cicloDe(nivelCodigo, grado);
    return ciclo ? ciclo.grados.filter(function(item){ return item.grado === grado; })[0] : null;
  }

  function unidadesDe(tramo){ return UNIDADES_POR_TRAMO[tramo] || []; }

  window.CRIOS_ANEP_OFERTA = deepFreeze({
    version: '2026.12.20',
    espacios: ESPACIOS,
    espacioOrden: ESPACIO_ORDEN,
    ciclos: CICLOS,
    unidadesPorTramo: UNIDADES_POR_TRAMO,
    cicloDe: cicloDe,
    gradoDe: gradoDe,
    unidadesDe: unidadesDe
  });
})();
