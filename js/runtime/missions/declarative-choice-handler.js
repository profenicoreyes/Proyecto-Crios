/* CRIOS Runtime Missions - declarative multiple-choice handler
 *
 * Para asignaturas que no son de cálculo: cada ejercicio trae varias preguntas
 * de opción múltiple y cada variante (cada estudiante) recibe una de ellas.
 * La respuesta esperada es el número de la opción correcta (1, 2, 3...).
 */
(function(){
  'use strict';
  var internal = window.__CRIOS_RUNTIME_MISSION_INTERNAL__;
  if (!internal || typeof internal.validatePublishedMissionSpec !== 'function') throw new Error('Published mission spec module must load first.');
  var C = internal.constants;
  var E = C.errorCodes;
  var HANDLER_ID = 'crios.choice.declarative';
  var HANDLER_VERSION = '1.0.0';
  var MAX_ITEMS = 30;
  var MAX_OPTIONS = 6;

  function add(issues, code, path, message) { issues.push(internal.issue(code, path, message)); }
  function nonEmpty(value) { return typeof value === 'string' && value.trim() !== ''; }
  function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
  function plainText(value) { return nonEmpty(value) && value.length <= C.limits.TEMPLATE_MAX_LENGTH && !/[<>{}]/.test(value); }

  function validateMetadata(value, issues) {
    if (!internal.exactKeys(value, ['activity', 'classification', 'map', 'narrative', 'number', 'shortTitle', 'title'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload.metadata', 'metadata keys are invalid.'); return; }
    ['number', 'shortTitle', 'title'].forEach(function(key){ if (!nonEmpty(value[key])) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.' + key, key + ' is required.'); });
    if (!internal.exactKeys(value.map, ['styleToken', 'subtitle', 'title']) || !nonEmpty(value.map.title) || !nonEmpty(value.map.subtitle) || !/^[a-z][a-z0-9-]*$/.test(value.map.styleToken || '')) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.map', 'map is invalid.');
    if (!internal.exactKeys(value.classification, ['difficulty', 'level', 'subject', 'subtopic', 'topic']) || !finite(value.classification.difficulty)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.classification', 'classification is invalid.');
    if (!internal.exactKeys(value.narrative, ['location', 'objective']) || !nonEmpty(value.narrative.location) || !nonEmpty(value.narrative.objective)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.narrative', 'narrative is invalid.');
    if (!internal.exactKeys(value.activity, ['durationMinutes', 'tags', 'type']) || value.activity.type !== 'opcion-multiple' || !finite(value.activity.durationMinutes) || value.activity.durationMinutes <= 0 || !Array.isArray(value.activity.tags) || value.activity.tags.some(function(tag){ return !nonEmpty(tag); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.activity', 'activity is invalid.');
  }
  function validateItems(items, issues) {
    if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS) { add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.items', 'items must hold 1 to ' + MAX_ITEMS + ' questions.'); return; }
    items.forEach(function(item, index){
      var path = '$.payload.items[' + index + ']';
      if (!internal.exactKeys(item, ['correct', 'options', 'question', 'statement'])) { add(issues, E.MISSION_PAYLOAD_INVALID, path, 'item keys are invalid.'); return; }
      if (!plainText(item.statement) || !plainText(item.question)) add(issues, E.MISSION_PAYLOAD_INVALID, path, 'statement and question must be plain text.');
      if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > MAX_OPTIONS || item.options.some(function(o){ return !plainText(o); })) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.options', 'options must be 2 to ' + MAX_OPTIONS + ' plain texts.');
      else if (new Set(item.options.map(function(o){ return o.trim().toLowerCase(); })).size !== item.options.length) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.options', 'options must be different.');
      if (!Number.isInteger(item.correct) || !Array.isArray(item.options) || item.correct < 1 || item.correct > item.options.length) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.correct', 'correct must be the number of one option.');
    });
  }
  function validatePresentation(value, issues) {
    if (!internal.exactKeys(value, ['ariaMessage', 'hint']) || !plainText(value.ariaMessage) || !plainText(value.hint)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.presentation', 'presentation is invalid.');
  }
  function validateSpec(spec) {
    var base = internal.validatePublishedMissionSpec(spec);
    var issues = base.issues.slice();
    if (!base.valid) return internal.validationResult(issues);
    if (spec.handlerId !== HANDLER_ID) add(issues, E.MISSION_HANDLER_NOT_FOUND, '$.handlerId', 'Handler identity does not match.');
    if (spec.handlerVersion !== HANDLER_VERSION) add(issues, E.MISSION_HANDLER_VERSION_UNSUPPORTED, '$.handlerVersion', 'Handler version does not match.');
    if (!internal.exactKeys(spec.payload, ['items', 'metadata', 'presentation'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload', 'Payload keys are invalid.'); return internal.validationResult(issues); }
    validateMetadata(spec.payload.metadata, issues);
    validateItems(spec.payload.items, issues);
    validatePresentation(spec.payload.presentation, issues);
    return internal.validationResult(issues);
  }
  function escapeText(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function scene(count) {
    var parts = ['<svg viewBox="0 0 700 430" role="img" aria-hidden="true">', '<rect x="150" y="70" width="400" height="290" fill="none" stroke="#80e8ff" stroke-width="4"/>', '<text x="350" y="250" fill="#ffb62e" font-size="150" font-family="Arial" text-anchor="middle">?</text>'];
    for (var i = 0; i < count; i += 1) parts.push('<circle cx="' + (350 - (count - 1) * 30 + i * 60) + '" cy="320" r="12" fill="none" stroke="#9cb8c2" stroke-width="3"/>');
    parts.push('</svg>');
    return parts.join('');
  }

  function materialize(spec) {
    var validation = validateSpec(spec);
    if (!validation.valid) { var invalid = new Error(validation.issues[0].message); invalid.code = validation.issues[0].code; throw invalid; }
    var frozenSpec = internal.deepFreeze(internal.cloneStrict(spec, []));
    var payload = frozenSpec.payload;
    var metadata = payload.metadata;
    function generate(random, variant) {
      if (typeof random !== 'function') { var rngError = new Error('A seeded RNG function is required.'); rngError.code = E.NONDETERMINISTIC_GENERATION_UNDECLARED; throw rngError; }
      var sample = random();
      if (!finite(sample) || sample < 0 || sample >= 1) { var sampleError = new Error('RNG must return a finite value in [0, 1).'); sampleError.code = E.NONDETERMINISTIC_GENERATION_UNDECLARED; throw sampleError; }
      var itemIndex = Math.floor(sample * payload.items.length);
      return internal.deepFreeze({variant: variant, handlerId: frozenSpec.handlerId, handlerVersion: frozenSpec.handlerVersion, values: {item: itemIndex}, expected: payload.items[itemIndex].correct, required: [], alternatives: [], hint: payload.presentation.hint});
    }
    function content(generated) {
      var index = generated && generated.values ? generated.values.item : -1;
      var item = payload.items[index];
      if (!item) { var stateError = new Error('Generated state is invalid.'); stateError.code = E.MISSION_MATERIALIZATION_FAILED; throw stateError; }
      return internal.deepFreeze({text: escapeText(item.statement), question: item.question, svg: scene(item.options.length), options: item.options.slice()});
    }
    return internal.deepFreeze({id: frozenSpec.missionId, numero: metadata.number, titulo: metadata.title, nombreCorto: metadata.shortTitle, mapa: {titulo: metadata.map.title, subtitulo: metadata.map.subtitle, clase: metadata.map.styleToken}, clasificacion: {materia: metadata.classification.subject, tema: metadata.classification.topic, subtema: metadata.classification.subtopic, nivel: metadata.classification.level, dificultad: metadata.classification.difficulty}, narrativa: {ubicacion: metadata.narrative.location, objetivo: metadata.narrative.objective}, tipoActividad: metadata.activity.type, duracionEstimadaMinutos: metadata.activity.durationMinutes, etiquetas: metadata.activity.tags, mensajeAria: payload.presentation.ariaMessage, ejemploProcedimiento: '', unidad: 'opción', handlerId: frozenSpec.handlerId, handlerVersion: frozenSpec.handlerVersion, generar: generate, contenido: content});
  }

  internal.createDeclarativeChoiceHandler = function(){ return internal.deepFreeze({handlerId: HANDLER_ID, handlerVersion: HANDLER_VERSION, validateSpec: validateSpec, materialize: materialize}); };
})();
