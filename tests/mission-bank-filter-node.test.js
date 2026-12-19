'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8');

let total = 0;
let failed = 0;
function check(condition, message) {
  total += 1;
  if (!condition) { failed += 1; console.error('FAIL=' + message); }
}
function equal(actual, expected, message) {
  check(JSON.stringify(actual) === JSON.stringify(expected), message + ' actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
}

const window = {};
window.window = window;
window.console = console;
const context = vm.createContext(window);
vm.runInContext(read('js/curriculum/anep-curriculum-catalog.js'), context);
vm.runInContext(read('js/nucleo/registro-misiones.js') + '\n;window.REGISTRO_MISIONES = REGISTRO_MISIONES;', context);
vm.runInContext(read('js/datos/taxonomia.js') + '\n;window.TAXONOMIA_CRIOS = TAXONOMIA_CRIOS; window.obtenerNivelTaxonomia = obtenerNivelTaxonomia; window.obtenerEtiquetaTaxonomia = obtenerEtiquetaTaxonomia;', context);
['js/misiones/matematica/geometria/areas/centro-energia.js',
  'js/misiones/matematica/geometria/areas/invernadero.js',
  'js/misiones/matematica/geometria/areas/banco-hielo.js',
  'js/misiones/matematica/geometria/areas/hangar-perforacion.js',
  'js/base/base-module-missions.js',
  'js/misiones/matematica/geometria/areas/modulos-base.js',
  'js/studio/missions/mission-bank-filter.js'].forEach((rel) => vm.runInContext(read(rel), context, { filename: rel }));

const T = window.TAXONOMIA_CRIOS;
const F = window.CRIOS_MISSION_BANK_FILTER;
const missions = window.REGISTRO_MISIONES.listar();

// Taxonomy
check(Object.isFrozen(T) && Object.isFrozen(T.materias.matematica.temas), 'taxonomy is frozen');
const subjectIds = Object.keys(T.materias);
check(subjectIds.length >= 25, 'every ANEP subject is listed: ' + subjectIds.length);
['matematica', 'fisica', 'quimica', 'fisicoQuimica', 'biologia', 'cienciasTierra', 'astronomia', 'lengua', 'literatura', 'ingles', 'portugues',
  'historia', 'geografia', 'ciudadania', 'filosofia', 'sociologia', 'economia', 'derecho', 'psicologia', 'artesVisuales', 'musica',
  'educacionFisica', 'computacion', 'tecnologia', 'educacionTecnica'].forEach((id) => check(subjectIds.includes(id), 'subject ' + id));
subjectIds.forEach((id) => {
  const s = T.materias[id];
  check(Boolean(T.espacios[s.espacio]), id + ' belongs to a curricular space');
  check(Array.isArray(s.etapas) && s.etapas.length > 0 && s.etapas.every((e) => T.etapas[e]), id + ' declares its stages');
  check(Object.keys(s.temas).length > 0 && Object.values(s.temas).every((t) => Object.keys(t.subtemas).length > 0), id + ' has topics and contents');
});
equal(Object.keys(T.espacios).length, 6, 'six curricular spaces');
equal(Object.keys(T.etapas), ['primaria', 'ebi', 'ems'], 'stages');
equal(Object.keys(T.materias.matematica.temas), ['numeros', 'algebra', 'geometria', 'estadistica'], 'math topics');
equal(T.materias.matematica.temas.geometria.subtemas.calculoAreas.etiqueta, 'Cálculo de áreas', 'existing subtopic kept');
equal(window.obtenerEtiquetaTaxonomia({ materia: 'matematica', tema: 'geometria', subtema: 'calculoAreas' }), { materia: 'Matemática', tema: 'Geometría', subtema: 'Cálculo de áreas' }, 'labels');
equal(window.obtenerEtiquetaTaxonomia({ materia: 'x', tema: 'y', subtema: 'z' }), { materia: 'x', tema: 'y', subtema: 'z' }, 'unknown ids fall back');
equal([1, 2, 3, 4, 5, 6].map((d) => window.obtenerNivelTaxonomia(d).id), ['inicial', 'inicial', 'intermedio', 'intermedio', 'avanzado', 'avanzado'], 'difficulty bands');
equal(window.obtenerNivelTaxonomia(9), null, 'out of range band');

// Every registered exercise is classified with known ids.
equal(missions.length, 12, 'twelve exercises registered');
missions.forEach((m) => {
  const c = m.clasificacion;
  const subject = T.materias[c.materia];
  check(Boolean(subject && subject.temas[c.tema] && subject.temas[c.tema].subtemas[c.subtema]), m.id + ' uses known taxonomy ids');
  check(c.dificultad >= 1 && c.dificultad <= 6, m.id + ' difficulty in range');
});
const bands = new Set(missions.map((m) => F.describe(m, T).nivel.id));
check(bands.has('inicial') && bands.has('intermedio'), 'bank spans more than one difficulty band');

// describe
const infirmary = missions.find((m) => m.id === 'infirmary');
const comms = missions.find((m) => m.id === 'comms');
const d = F.describe(infirmary, T);
equal([d.materia.label, d.tema.label, d.subtema.label, d.nivel.label, d.dificultad], ['Matemática', 'Geometría', 'Cálculo de áreas', 'Inicial', 1], 'describe infirmary');
equal(F.describe(comms, T).nivel.id, 'intermedio', 'comms is intermediate');
equal(d.grados.map((g) => g.id), ['EBI-7'], 'grades from curriculum');
equal(d.etapas.map((e) => e.id), ['ebi'], 'stage from grade');
equal(d.espacio.label, 'Científico-matemático', 'space from subject');
equal(F.describe({ id: 'x', clasificacion: {}, curriculum: { nivelCodigo: 'EMS', gradosSugeridos: [1] } }, T).grados[0], { id: 'EMS-1', label: '1.º EMS', stage: 'ems', order: 101 }, 'EMS grade does not mix with 1st grade');
equal(F.describe({ id: 'x', clasificacion: {}, curriculum: { nivelCodigo: 'EBI', gradosSugeridos: [4] } }, T).etapas[0].id, 'primaria', 'primary stage');
equal(F.describe({ id: 'x', clasificacion: {} }, T).materia.label, 'Sin asignatura', 'unclassified mission');
equal(F.describe({ id: 'x', dificultadNivel: 5, clasificacion: { dificultad: 1 } }, T).nivel.id, 'avanzado', 'view difficulty wins');

// filter
equal(F.filter(missions, T, {}).length, 12, 'no criteria keeps all');
equal(F.filter(missions, T, { materia: 'matematica' }).length, 12, 'math');
equal(F.filter(missions, T, { materia: 'fisica' }).length, 0, 'physics empty');
equal(F.filter(missions, T, { nivel: 'inicial' }).map((m) => m.id).sort(), missions.filter((m) => m.clasificacion.dificultad <= 2).map((m) => m.id).sort(), 'initial band');
equal(F.filter(missions, T, { nivel: 'intermedio' }).every((m) => m.clasificacion.dificultad >= 3), true, 'intermediate band');
equal(F.filter(missions, T, { grado: 'EBI-7' }).length, 12, 'grade 7');
equal(F.filter(missions, T, { grado: 'EBI-9' }).length, 0, 'grade 9');
equal(F.filter(missions, T, { grado: 'EMS-1' }).length, 0, 'EMS 1');
equal(F.filter(missions, T, { etapa: 'ebi' }).length, 12, 'stage ebi');
equal(F.filter(missions, T, { etapa: 'primaria' }).length, 0, 'stage primaria');
equal(F.filter(missions, T, { espacio: 'cientificoMatematico' }).length, 12, 'space');
equal(F.filter(missions, T, { espacio: 'comunicacion' }).length, 0, 'other space');
equal(F.filter(missions, T, { query: 'circulo' }).length > 0, true, 'query matches tags without accent');
equal(F.filter(missions, T, { query: 'Enfermeria' }).map((m) => m.id), ['infirmary'], 'query matches name without accent');
equal(F.filter(missions, T, { query: 'geometría' }).length, 12, 'query matches topic label');
equal(F.filter(missions, T, { query: 'sustraccion de areas' }).length > 0, true, 'query matches hyphenated tags');
equal(F.filter(missions, T, { materia: 'matematica', tema: 'geometria', subtema: 'calculoAreas', nivel: 'inicial' }).length, F.filter(missions, T, { nivel: 'inicial' }).length, 'combined criteria');

// normalizeCriteria drops topics of another subject
equal(F.normalizeCriteria({ materia: 'fisica', tema: 'geometria', subtema: 'calculoAreas' }, missions, T).tema, '', 'topic of other subject dropped');
equal(F.normalizeCriteria({ materia: 'matematica', tema: 'geometria', subtema: 'ecuaciones' }, missions, T).subtema, '', 'subtopic of other topic dropped');
equal(F.normalizeCriteria({ materia: 'matematica', subtema: 'calculoAreas' }, missions, T).subtema, '', 'subtopic without topic dropped');
equal(F.filter(missions, T, { materia: 'fisica', tema: 'geometria' }).length, 0, 'normalized filter');
equal(F.normalizeCriteria({ espacio: 'comunicacion', materia: 'matematica', tema: 'geometria' }, missions, T).materia, '', 'subject of other space dropped');
equal(F.normalizeCriteria({ etapa: 'ems', materia: 'fisicoQuimica' }, missions, T).materia, '', 'subject not taught in that stage dropped');
equal(F.normalizeCriteria({ etapa: 'ems', grado: 'EBI-7' }, missions, T).grado, '', 'grade of other stage dropped');
equal(F.normalizeCriteria({ etapa: 'ebi', grado: 'EBI-7' }, missions, T).grado, 'EBI-7', 'grade of same stage kept');

// options
const o = F.options(missions, T, {});
equal(o.materia.map((x) => x.id), Object.keys(T.materias), 'every subject offered');
equal(o.materia.find((x) => x.id === 'matematica').count, 12, 'math count');
equal(o.materia.find((x) => x.id === 'quimica').count, 0, 'chemistry count');
equal(o.tema, [], 'no topics until a subject is chosen');
equal(o.subtema, [], 'no contents until a topic is chosen');
equal(o.nivel.map((x) => x.id), ['inicial', 'intermedio', 'avanzado'], 'levels offered');
equal(o.nivel.reduce((a, x) => a + x.count, 0), 12, 'levels sum');
equal(o.grado.length, 12, 'grades 1-9 and EMS 1-3 offered');
equal(o.grado[6], { id: 'EBI-7', label: '7.º grado', count: 12 }, 'grade 7 count');
equal(o.grado[9].label, '1.º EMS', 'EMS grades after EBI');
equal(F.options(missions, T, { etapa: 'ebi' }).grado.map((g) => g.id), ['EBI-7', 'EBI-8', 'EBI-9'], 'grades of the chosen stage');
equal(o.etapa.map((e) => [e.id, e.count]), [['primaria', 0], ['ebi', 12], ['ems', 0]], 'stages offered');
equal(o.espacio.length, 6, 'spaces offered');
const oc = F.options(missions, T, { espacio: 'comunicacion' });
check(oc.materia.every((m) => T.materias[m.id].espacio === 'comunicacion') && oc.materia.some((m) => m.id === 'ingles'), 'subjects of the chosen space');
check(F.options(missions, T, { etapa: 'ems' }).materia.some((m) => m.id === 'filosofia') && !F.options(missions, T, { etapa: 'primaria' }).materia.some((m) => m.id === 'filosofia'), 'subjects of the chosen stage');
const om = F.options(missions, T, { materia: 'matematica', nivel: 'inicial' });
equal(om.tema.map((x) => x.id), Object.keys(T.materias.matematica.temas), 'math topics offered');
equal(om.tema.find((x) => x.id === 'geometria').count, o.nivel.find((x) => x.id === 'inicial').count, 'topic counts respect level');
equal(om.nivel.reduce((a, x) => a + x.count, 0), 12, 'level counts ignore own facet');
const ot = F.options(missions, T, { materia: 'matematica', tema: 'geometria' });
equal(ot.subtema[0], { id: 'calculoAreas', label: 'Cálculo de áreas', count: 12 }, 'contents offered');
const unknown = F.options([{ id: 'x', clasificacion: { materia: 'arte', tema: 't', subtema: 's', dificultad: 2 } }], T, {});
equal(unknown.materia.find((x) => x.id === 'arte'), { id: 'arte', label: 'arte', count: 1 }, 'unknown subject still offered');

check(F.hasActiveCriteria({ query: '  ' }) === false, 'blank query inactive');
check(F.hasActiveCriteria({ nivel: 'inicial' }) === true, 'level active');

console.log((failed ? 'FAIL' : 'PASS') + ' mission-bank-filter ' + (total - failed) + '/' + total);
process.exit(failed ? 1 : 0);
