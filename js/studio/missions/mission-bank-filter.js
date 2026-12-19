/* CRIOS Studio — clasificación y filtros del banco de ejercicios */
(function(root){
  'use strict';

  var FACETS = ['etapa', 'grado', 'espacio', 'materia', 'tema', 'subtema', 'nivel'];
  var EMPTY = { query: '', etapa: '', grado: '', espacio: '', materia: '', tema: '', subtema: '', nivel: '' };

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function difficultyOf(mission) {
    var value = Number(mission && (mission.dificultadNivel != null ? mission.dificultadNivel : mission.clasificacion && mission.clasificacion.dificultad));
    if (!Number.isFinite(value) || value <= 0) return 1;
    return Math.max(1, Math.min(6, Math.round(value)));
  }

  function levelOf(taxonomy, difficulty) {
    var levels = taxonomy && taxonomy.niveles ? taxonomy.niveles : {};
    var ids = Object.keys(levels);
    for (var i = 0; i < ids.length; i += 1) {
      var level = levels[ids[i]];
      if (difficulty >= level.desde && difficulty <= level.hasta) return { id: ids[i], label: level.etiqueta };
    }
    return { id: 'sin-nivel', label: 'Sin nivel' };
  }

  function gradeEntry(code, grade) {
    if (code === 'EMS') return { id: 'EMS-' + grade, label: grade + '.º EMS', stage: 'ems', order: 100 + grade };
    return { id: 'EBI-' + grade, label: grade + '.º grado', stage: grade <= 6 ? 'primaria' : 'ebi', order: grade };
  }

  function describe(mission, taxonomy) {
    var c = (mission && mission.clasificacion) || {};
    var subjects = (taxonomy && taxonomy.materias) || {};
    var subject = subjects[c.materia];
    var topic = subject && subject.temas ? subject.temas[c.tema] : null;
    var subtopic = topic && topic.subtemas ? topic.subtemas[c.subtema] : null;
    var difficulty = difficultyOf(mission);
    var curriculum = (mission && mission.curriculum) || {};
    var code = curriculum.nivelCodigo === 'EMS' ? 'EMS' : 'EBI';
    var grades = Array.isArray(curriculum.gradosSugeridos)
      ? curriculum.gradosSugeridos.map(Number).filter(Number.isFinite).map(function(g){ return gradeEntry(code, g); })
      : [];
    var stages = [];
    grades.forEach(function(g){ if (stages.indexOf(g.stage) === -1) stages.push(g.stage); });
    var spaces = (taxonomy && taxonomy.espacios) || {};
    var spaceId = subject && subject.espacio ? subject.espacio : 'sin-espacio';
    var stageCatalog = (taxonomy && taxonomy.etapas) || {};
    return {
      materia: { id: String(c.materia || 'sin-materia'), label: subject ? subject.etiqueta : String(c.materia || 'Sin asignatura') },
      tema: { id: String(c.tema || 'sin-tema'), label: topic ? topic.etiqueta : String(c.tema || 'Sin tema') },
      subtema: { id: String(c.subtema || 'sin-subtema'), label: subtopic ? subtopic.etiqueta : String(c.subtema || 'Sin contenido') },
      espacio: { id: spaceId, label: spaces[spaceId] ? spaces[spaceId].etiqueta : 'Sin espacio' },
      dificultad: difficulty,
      nivel: levelOf(taxonomy, difficulty),
      grados: grades,
      etapas: stages.map(function(id){ return { id: id, label: stageCatalog[id] ? stageCatalog[id].etiqueta : id }; }),
      etiquetas: Array.isArray(mission && mission.etiquetas) ? mission.etiquetas.slice() : []
    };
  }

  function matchesFacet(info, facet, value) {
    if (!value) return true;
    if (facet === 'grado') return info.grados.some(function(g){ return g.id === value; });
    if (facet === 'etapa') return info.etapas.some(function(e){ return e.id === value; });
    return info[facet].id === value;
  }

  function matchesQuery(mission, info, query) {
    var q = normalizeText(query);
    if (!q) return true;
    var haystack = [
      mission.nombreCorto, mission.titulo, mission.id,
      info.materia.label, info.tema.label, info.subtema.label, info.nivel.label, info.espacio.label
    ].concat(info.etiquetas.map(function(tag){ return String(tag).replace(/-/g, ' '); }));
    return normalizeText(haystack.join(' ')).indexOf(q) !== -1;
  }

  function matches(mission, info, criteria, skipFacet) {
    var c = criteria || {};
    for (var i = 0; i < FACETS.length; i += 1) {
      if (FACETS[i] !== skipFacet && !matchesFacet(info, FACETS[i], c[FACETS[i]])) return false;
    }
    return matchesQuery(mission, info, c.query);
  }

  // Quita filtros que ya no tienen sentido: un tema de otra asignatura, etc.
  function subjectAllowed(subject, c) {
    if (!subject) return true;
    if (c.espacio && subject.espacio !== c.espacio) return false;
    if (c.etapa && Array.isArray(subject.etapas) && subject.etapas.indexOf(c.etapa) === -1) return false;
    return true;
  }

  // Quita filtros que ya no tienen sentido: un tema de otra asignatura, un
  // grado de otro nivel educativo, una asignatura de otro espacio, etc.
  function normalizeCriteria(criteria, missions, taxonomy) {
    var c = Object.assign({}, EMPTY, criteria || {});
    var subjects = (taxonomy && taxonomy.materias) || {};
    if (c.grado && c.etapa) {
      var parts = String(c.grado).split('-');
      if (gradeEntry(parts[0], Number(parts[1])).stage !== c.etapa) c.grado = '';
    }
    var subject = c.materia ? subjects[c.materia] : null;
    if (c.materia && subject && !subjectAllowed(subject, c)) { c.materia = ''; subject = null; }
    if (!c.materia) { c.tema = ''; c.subtema = ''; }
    if (c.materia && subject && c.tema && !(subject.temas && subject.temas[c.tema])) { c.tema = ''; c.subtema = ''; }
    var topic = subject && c.tema && subject.temas ? subject.temas[c.tema] : null;
    if (!c.tema) c.subtema = '';
    if (topic && c.subtema && !(topic.subtemas && topic.subtemas[c.subtema])) c.subtema = '';
    return c;
  }

  function filter(missions, taxonomy, criteria) {
    var list = Array.isArray(missions) ? missions : [];
    var c = normalizeCriteria(criteria, list, taxonomy);
    return list.filter(function(mission){ return matches(mission, describe(mission, taxonomy), c, null); });
  }

  function countBy(missions, taxonomy, criteria, facet) {
    var counts = {};
    var labels = {};
    missions.forEach(function(mission){
      var info = describe(mission, taxonomy);
      if (!matches(mission, info, criteria, facet)) return;
      var entries = facet === 'grado' ? info.grados : facet === 'etapa' ? info.etapas : [info[facet]];
      entries.forEach(function(entry){
        counts[entry.id] = (counts[entry.id] || 0) + 1;
        labels[entry.id] = entry.label;
      });
    });
    return { counts: counts, labels: labels };
  }

  // Opciones de cada filtro con la cantidad de ejercicios que quedarían.
  // Las asignaturas y niveles salen de la taxonomía (aunque tengan 0);
  // temas y contenidos se muestran según la asignatura y el tema elegidos.
  function facets(missions, taxonomy, criteria) {
    var list = Array.isArray(missions) ? missions : [];
    var c = normalizeCriteria(criteria, list, taxonomy);
    var subjects = (taxonomy && taxonomy.materias) || {};
    var levels = (taxonomy && taxonomy.niveles) || {};
    var result = {};

    function build(facet, catalog) {
      var counted = countBy(list, taxonomy, c, facet);
      var ids = Object.keys(catalog || {});
      Object.keys(counted.counts).forEach(function(id){ if (ids.indexOf(id) === -1) ids.push(id); });
      return ids.map(function(id){
        var label = catalog && catalog[id] ? catalog[id].etiqueta : counted.labels[id];
        return { id: id, label: label, count: counted.counts[id] || 0 };
      });
    }

    var allowedSubjects = {};
    Object.keys(subjects).forEach(function(id){ if (subjectAllowed(subjects[id], c)) allowedSubjects[id] = subjects[id]; });
    var stageGrades = {};
    Object.keys((taxonomy && taxonomy.etapas) || {}).forEach(function(stageId){
      var stage = taxonomy.etapas[stageId];
      if (c.etapa && c.etapa !== stageId) return;
      (stage.grados || []).forEach(function(g){
        var entry = gradeEntry(stage.nivelCodigo, g);
        stageGrades[entry.id] = { etiqueta: entry.label, order: entry.order };
      });
    });

    result.etapa = build('etapa', (taxonomy && taxonomy.etapas) || {});
    result.grado = build('grado', stageGrades).sort(function(a, b){
      var oa = stageGrades[a.id] ? stageGrades[a.id].order : 999;
      var ob = stageGrades[b.id] ? stageGrades[b.id].order : 999;
      return oa - ob;
    });
    result.espacio = build('espacio', (taxonomy && taxonomy.espacios) || {});
    result.materia = build('materia', allowedSubjects);
    var subject = c.materia ? subjects[c.materia] : null;
    result.tema = c.materia ? build('tema', subject ? subject.temas : null) : [];
    var topic = subject && c.tema && subject.temas ? subject.temas[c.tema] : null;
    result.subtema = c.tema ? build('subtema', topic ? topic.subtemas : null) : [];
    result.nivel = build('nivel', levels);
    return result;
  }

  function hasActiveCriteria(criteria) {
    var c = criteria || {};
    return Boolean(normalizeText(c.query)) || FACETS.some(function(f){ return Boolean(c[f]); });
  }

  root.CRIOS_MISSION_BANK_FILTER = Object.freeze({
    facets: FACETS.slice(),
    emptyCriteria: function(){ return Object.assign({}, EMPTY); },
    describe: describe,
    filter: filter,
    options: facets,
    normalizeCriteria: normalizeCriteria,
    hasActiveCriteria: hasActiveCriteria
  });
})(typeof window !== 'undefined' ? window : this);
