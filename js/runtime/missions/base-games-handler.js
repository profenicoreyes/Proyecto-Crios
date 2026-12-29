/* CRIOS Runtime Missions - juegos de la base para cualquier asignatura
 *
 * Tres handlers con el mismo armado que "Pingüinos a la colonia":
 *   crios.game.sequence → Ordená y ejecutá   (minijuego-ordenar,  unidad: pasos)
 *   crios.game.sort     → Repartí en la base (minijuego-repartir, unidad: cosas)
 *   crios.game.escoba   → La escoba          (minijuego-escoba,   unidad: rondas)
 *   crios.game.greenhouse → El invernadero    (minijuego-invernadero, unidad: niveles)
 *   crios.game.launcher → Víveres a la cumbre (minijuego-viveres,  unidad: niveles)
 *
 * Las reglas de cada juego (qué datos son válidos, cómo se evalúa una jugada)
 * están en js/runtime/minigames/base-games-logic.js, que tiene que cargarse
 * antes. La respuesta esperada es la cantidad de pasos, cosas o rondas: se
 * entrega sola cuando el estudiante termina el juego.
 */
(function(){
  'use strict';
  var internal = window.__CRIOS_RUNTIME_MISSION_INTERNAL__;
  if (!internal || typeof internal.validatePublishedMissionSpec !== 'function') throw new Error('Published mission spec module must load first.');
  var L = window.CRIOS_BASE_GAMES_LOGIC;
  if (!L) throw new Error('Base games logic must load before its handler.');
  var C = internal.constants;
  var E = C.errorCodes;
  var VERSION = '1.0.0';
  var DEFS = {
    ordenar: {handlerId: 'crios.game.sequence', unidad: 'pasos'},
    repartir: {handlerId: 'crios.game.sort', unidad: 'cosas'},
    escoba: {handlerId: 'crios.game.escoba', unidad: 'rondas'},
    invernadero: {handlerId: 'crios.game.greenhouse', unidad: 'niveles'},
    viveres: {handlerId: 'crios.game.launcher', unidad: 'niveles'}
  };

  function add(issues, code, path, message) { issues.push(internal.issue(code, path, message)); }
  function nonEmpty(value) { return typeof value === 'string' && value.trim() !== ''; }
  function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
  function plainText(value, max) { return nonEmpty(value) && value.length <= (max || C.limits.TEMPLATE_MAX_LENGTH) && !/[<>{}]/.test(value); }
  function escapeText(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

  function createHandler(formato) {
    var def = DEFS[formato];
    var ACTIVITY = L.FORMATOS[formato];
    function validateMetadata(value, issues) {
      if (!internal.exactKeys(value, ['activity', 'classification', 'map', 'narrative', 'number', 'shortTitle', 'title'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload.metadata', 'metadata keys are invalid.'); return; }
      ['number', 'shortTitle', 'title'].forEach(function(key){ if (!nonEmpty(value[key])) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.' + key, key + ' is required.'); });
      if (!internal.exactKeys(value.map, ['styleToken', 'subtitle', 'title']) || !nonEmpty(value.map.title) || !nonEmpty(value.map.subtitle) || !/^[a-z][a-z0-9-]*$/.test(value.map.styleToken || '')) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.map', 'map is invalid.');
      if (!internal.exactKeys(value.classification, ['difficulty', 'level', 'subject', 'subtopic', 'topic']) || !finite(value.classification.difficulty)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.classification', 'classification is invalid.');
      if (!internal.exactKeys(value.narrative, ['location', 'objective']) || !nonEmpty(value.narrative.location) || !nonEmpty(value.narrative.objective)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.narrative', 'narrative is invalid.');
      if (!internal.exactKeys(value.activity, ['durationMinutes', 'tags', 'type']) || value.activity.type !== ACTIVITY || !finite(value.activity.durationMinutes) || value.activity.durationMinutes <= 0 || !Array.isArray(value.activity.tags) || value.activity.tags.some(function(tag){ return !nonEmpty(tag); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.activity', 'activity is invalid.');
    }
    function validatePresentation(value, issues) {
      if (!internal.exactKeys(value, ['ariaMessage', 'hint', 'instructions', 'statement']) || ['ariaMessage', 'hint', 'instructions', 'statement'].some(function(k){ return !plainText(value[k]); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.presentation', 'presentation is invalid.');
    }
    function validateSpec(spec) {
      var base = internal.validatePublishedMissionSpec(spec);
      var issues = base.issues.slice();
      if (!base.valid) return internal.validationResult(issues);
      if (spec.handlerId !== def.handlerId) add(issues, E.MISSION_HANDLER_NOT_FOUND, '$.handlerId', 'Handler identity does not match.');
      if (spec.handlerVersion !== VERSION) add(issues, E.MISSION_HANDLER_VERSION_UNSUPPORTED, '$.handlerVersion', 'Handler version does not match.');
      if (!internal.exactKeys(spec.payload, ['game', 'metadata', 'presentation'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload', 'Payload keys are invalid.'); return internal.validationResult(issues); }
      validateMetadata(spec.payload.metadata, issues);
      L.validar(formato, spec.payload.game).forEach(function(message){ add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.game', message); });
      validatePresentation(spec.payload.presentation, issues);
      return internal.validationResult(issues);
    }
    function materialize(spec) {
      var validation = validateSpec(spec);
      if (!validation.valid) { var invalid = new Error(validation.issues[0].message); invalid.code = validation.issues[0].code; throw invalid; }
      var frozenSpec = internal.deepFreeze(internal.cloneStrict(spec, []));
      var payload = frozenSpec.payload;
      var metadata = payload.metadata;
      function generate(random, variant) {
        if (typeof random !== 'function') { var rngError = new Error('A seeded RNG function is required.'); rngError.code = E.NONDETERMINISTIC_GENERATION_UNDECLARED; throw rngError; }
        var values;
        try { values = L.generar(formato, payload.game, random); }
        catch (error) { var e = new Error(error.message); e.code = E.NONDETERMINISTIC_GENERATION_UNDECLARED; throw e; }
        return internal.deepFreeze({variant: variant, handlerId: frozenSpec.handlerId, handlerVersion: frozenSpec.handlerVersion, values: values, expected: L.esperado(formato, payload.game), required: [], alternatives: [], hint: payload.presentation.hint});
      }
      function content(generated) {
        var values = generated && generated.values;
        if (!values || typeof values !== 'object') { var stateError = new Error('Generated state is invalid.'); stateError.code = E.MISSION_MATERIALIZATION_FAILED; throw stateError; }
        return internal.deepFreeze({text: escapeText(payload.presentation.statement), question: payload.presentation.instructions, svg: '',
          game: L.contenidoJuego(formato, payload.game, payload.presentation, values)});
      }
      return internal.deepFreeze({id: frozenSpec.missionId, numero: metadata.number, titulo: metadata.title, nombreCorto: metadata.shortTitle, mapa: {titulo: metadata.map.title, subtitulo: metadata.map.subtitle, clase: metadata.map.styleToken}, clasificacion: {materia: metadata.classification.subject, tema: metadata.classification.topic, subtema: metadata.classification.subtopic, nivel: metadata.classification.level, dificultad: metadata.classification.difficulty}, narrativa: {ubicacion: metadata.narrative.location, objetivo: metadata.narrative.objective}, tipoActividad: metadata.activity.type, duracionEstimadaMinutos: metadata.activity.durationMinutes, etiquetas: metadata.activity.tags, mensajeAria: payload.presentation.ariaMessage, ejemploProcedimiento: '', unidad: def.unidad, handlerId: frozenSpec.handlerId, handlerVersion: frozenSpec.handlerVersion, generar: generate, contenido: content});
    }
    return internal.deepFreeze({handlerId: def.handlerId, handlerVersion: VERSION, validateSpec: validateSpec, materialize: materialize});
  }

  internal.createBaseGameHandlers = function(){ return ['ordenar', 'repartir', 'escoba', 'invernadero', 'viveres'].map(createHandler); };
})();
