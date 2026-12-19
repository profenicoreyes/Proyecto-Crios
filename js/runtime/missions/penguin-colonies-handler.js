/* CRIOS Runtime Missions - minijuego "Pingüinos a la colonia"
 *
 * Los pingüinos llegan deslizándose por el hielo, cada uno con una palabra o un
 * dato, y el estudiante los manda a la colonia que corresponde antes de que se
 * pasen. Cada variante recibe una tanda distinta de pingüinos (sorteada con la
 * semilla). La respuesta esperada es la cantidad de pingüinos de la tanda: se
 * entrega sola cuando el estudiante los ubica a todos sin pasarse de errores.
 */
(function(){
  'use strict';
  var internal = window.__CRIOS_RUNTIME_MISSION_INTERNAL__;
  if (!internal || typeof internal.validatePublishedMissionSpec !== 'function') throw new Error('Published mission spec module must load first.');
  var C = internal.constants;
  var E = C.errorCodes;
  var HANDLER_ID = 'crios.game.penguin-colonies';
  var HANDLER_VERSION = '1.0.0';
  var ACTIVITY = 'minijuego-clasificar';

  function add(issues, code, path, message) { issues.push(internal.issue(code, path, message)); }
  function nonEmpty(value) { return typeof value === 'string' && value.trim() !== ''; }
  function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
  function plainText(value, max) { return nonEmpty(value) && value.length <= (max || C.limits.TEMPLATE_MAX_LENGTH) && !/[<>{}]/.test(value); }

  function validateMetadata(value, issues) {
    if (!internal.exactKeys(value, ['activity', 'classification', 'map', 'narrative', 'number', 'shortTitle', 'title'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload.metadata', 'metadata keys are invalid.'); return; }
    ['number', 'shortTitle', 'title'].forEach(function(key){ if (!nonEmpty(value[key])) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.' + key, key + ' is required.'); });
    if (!internal.exactKeys(value.map, ['styleToken', 'subtitle', 'title']) || !nonEmpty(value.map.title) || !nonEmpty(value.map.subtitle) || !/^[a-z][a-z0-9-]*$/.test(value.map.styleToken || '')) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.map', 'map is invalid.');
    if (!internal.exactKeys(value.classification, ['difficulty', 'level', 'subject', 'subtopic', 'topic']) || !finite(value.classification.difficulty)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.classification', 'classification is invalid.');
    if (!internal.exactKeys(value.narrative, ['location', 'objective']) || !nonEmpty(value.narrative.location) || !nonEmpty(value.narrative.objective)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.narrative', 'narrative is invalid.');
    if (!internal.exactKeys(value.activity, ['durationMinutes', 'tags', 'type']) || value.activity.type !== ACTIVITY || !finite(value.activity.durationMinutes) || value.activity.durationMinutes <= 0 || !Array.isArray(value.activity.tags) || value.activity.tags.some(function(tag){ return !nonEmpty(tag); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.activity', 'activity is invalid.');
  }
  function validateGame(game, issues) {
    var path = '$.payload.game';
    if (!internal.exactKeys(game, ['colonies', 'laneSeconds', 'mistakesAllowed', 'penguins', 'roundSize'])) { add(issues, E.MISSION_PAYLOAD_INVALID, path, 'game keys are invalid.'); return; }
    var keys = [];
    if (!Array.isArray(game.colonies) || game.colonies.length < 2 || game.colonies.length > 4) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.colonies', 'There must be 2 to 4 colonies.');
    else game.colonies.forEach(function(colony, index){
      if (!internal.exactKeys(colony, ['key', 'label']) || !/^[a-z][a-z0-9-]*$/.test(colony.key || '') || !plainText(colony.label, 40) || keys.indexOf(colony.key) !== -1) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.colonies[' + index + ']', 'Colony is invalid.');
      else keys.push(colony.key);
    });
    if (!Array.isArray(game.penguins) || game.penguins.length < 4 || game.penguins.length > 60) { add(issues, E.MISSION_PAYLOAD_INVALID, path + '.penguins', 'There must be 4 to 60 penguins.'); return; }
    var texts = {};
    game.penguins.forEach(function(penguin, index){
      var p = path + '.penguins[' + index + ']';
      if (!internal.exactKeys(penguin, ['colony', 'text']) || !plainText(penguin.text, 60) || keys.indexOf(penguin.colony) === -1) add(issues, E.MISSION_PAYLOAD_INVALID, p, 'Penguin is invalid.');
      else { var t = penguin.text.trim().toLowerCase(); if (texts[t]) add(issues, E.MISSION_PAYLOAD_INVALID, p, 'Penguin text is repeated.'); texts[t] = true; }
    });
    keys.forEach(function(key){ if (!game.penguins.some(function(p){ return p.colony === key; })) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.penguins', 'Every colony needs penguins.'); });
    if (!Number.isInteger(game.roundSize) || game.roundSize < 4 || game.roundSize > game.penguins.length) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.roundSize', 'roundSize must be between 4 and the number of penguins.');
    if (!Number.isInteger(game.mistakesAllowed) || game.mistakesAllowed < 0 || game.mistakesAllowed > 10) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.mistakesAllowed', 'mistakesAllowed must be 0 to 10.');
    if (!finite(game.laneSeconds) || game.laneSeconds < 3 || game.laneSeconds > 30) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.laneSeconds', 'laneSeconds must be 3 to 30.');
  }
  function validatePresentation(value, issues) {
    if (!internal.exactKeys(value, ['ariaMessage', 'hint', 'instructions', 'statement']) || ['ariaMessage', 'hint', 'instructions', 'statement'].some(function(k){ return !plainText(value[k]); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.presentation', 'presentation is invalid.');
  }
  function validateSpec(spec) {
    var base = internal.validatePublishedMissionSpec(spec);
    var issues = base.issues.slice();
    if (!base.valid) return internal.validationResult(issues);
    if (spec.handlerId !== HANDLER_ID) add(issues, E.MISSION_HANDLER_NOT_FOUND, '$.handlerId', 'Handler identity does not match.');
    if (spec.handlerVersion !== HANDLER_VERSION) add(issues, E.MISSION_HANDLER_VERSION_UNSUPPORTED, '$.handlerVersion', 'Handler version does not match.');
    if (!internal.exactKeys(spec.payload, ['game', 'metadata', 'presentation'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload', 'Payload keys are invalid.'); return internal.validationResult(issues); }
    validateMetadata(spec.payload.metadata, issues);
    validateGame(spec.payload.game, issues);
    validatePresentation(spec.payload.presentation, issues);
    return internal.validationResult(issues);
  }
  function escapeText(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }

  // Sorteo de la tanda: barajado de Fisher-Yates con la semilla, asegurando
  // al menos un pingüino de cada colonia.
  function drawRound(game, random) {
    var order = game.penguins.map(function(_, i){ return i; });
    for (var i = order.length - 1; i > 0; i -= 1) {
      var sample = random();
      if (!finite(sample) || sample < 0 || sample >= 1) { var e = new Error('RNG must return a finite value in [0, 1).'); e.code = E.NONDETERMINISTIC_GENERATION_UNDECLARED; throw e; }
      var j = Math.floor(sample * (i + 1)); var t = order[i]; order[i] = order[j]; order[j] = t;
    }
    var round = order.slice(0, game.roundSize);
    game.colonies.forEach(function(colony){
      if (round.some(function(index){ return game.penguins[index].colony === colony.key; })) return;
      var spare = order.slice(game.roundSize).filter(function(index){ return game.penguins[index].colony === colony.key; })[0];
      var counts = {}; round.forEach(function(index){ var k = game.penguins[index].colony; counts[k] = (counts[k] || 0) + 1; });
      for (var r = round.length - 1; r >= 0; r -= 1) { if (counts[game.penguins[round[r]].colony] > 1) { round[r] = spare; break; } }
    });
    return round;
  }
  function roundContent(game, presentation, indices) {
    return {
      text: escapeText(presentation.statement),
      question: presentation.instructions,
      svg: '',
      game: {
        kind: 'penguin-colonies',
        colonies: game.colonies.map(function(c){ return {key: c.key, label: c.label}; }),
        penguins: indices.map(function(index){ return {text: game.penguins[index].text, colony: game.penguins[index].colony}; }),
        mistakesAllowed: game.mistakesAllowed,
        laneSeconds: game.laneSeconds
      }
    };
  }

  function materialize(spec) {
    var validation = validateSpec(spec);
    if (!validation.valid) { var invalid = new Error(validation.issues[0].message); invalid.code = validation.issues[0].code; throw invalid; }
    var frozenSpec = internal.deepFreeze(internal.cloneStrict(spec, []));
    var payload = frozenSpec.payload;
    var metadata = payload.metadata;
    function generate(random, variant) {
      if (typeof random !== 'function') { var rngError = new Error('A seeded RNG function is required.'); rngError.code = E.NONDETERMINISTIC_GENERATION_UNDECLARED; throw rngError; }
      var round = drawRound(payload.game, random);
      return internal.deepFreeze({variant: variant, handlerId: frozenSpec.handlerId, handlerVersion: frozenSpec.handlerVersion, values: {round: round}, expected: round.length, required: [], alternatives: [], hint: payload.presentation.hint});
    }
    function content(generated) {
      var round = generated && generated.values && Array.isArray(generated.values.round) ? generated.values.round : null;
      if (!round || round.some(function(i){ return !payload.game.penguins[i]; })) { var stateError = new Error('Generated state is invalid.'); stateError.code = E.MISSION_MATERIALIZATION_FAILED; throw stateError; }
      return internal.deepFreeze(roundContent(payload.game, payload.presentation, round));
    }
    return internal.deepFreeze({id: frozenSpec.missionId, numero: metadata.number, titulo: metadata.title, nombreCorto: metadata.shortTitle, mapa: {titulo: metadata.map.title, subtitulo: metadata.map.subtitle, clase: metadata.map.styleToken}, clasificacion: {materia: metadata.classification.subject, tema: metadata.classification.topic, subtema: metadata.classification.subtopic, nivel: metadata.classification.level, dificultad: metadata.classification.difficulty}, narrativa: {ubicacion: metadata.narrative.location, objetivo: metadata.narrative.objective}, tipoActividad: metadata.activity.type, duracionEstimadaMinutos: metadata.activity.durationMinutes, etiquetas: metadata.activity.tags, mensajeAria: payload.presentation.ariaMessage, ejemploProcedimiento: '', unidad: 'pingüinos', handlerId: frozenSpec.handlerId, handlerVersion: frozenSpec.handlerVersion, generar: generate, contenido: content});
  }

  internal.createPenguinColoniesHandler = function(){ return internal.deepFreeze({handlerId: HANDLER_ID, handlerVersion: HANDLER_VERSION, validateSpec: validateSpec, materialize: materialize}); };
  internal.penguinColoniesRound = function(game, random){ return drawRound(game, random); };
  internal.penguinColoniesContent = function(game, presentation, indices){ return roundContent(game, presentation, indices); };
})();
