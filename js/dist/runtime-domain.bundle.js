(function bootstrapCriosTrace() {
'use strict';

var VERSION = '1.0.0';
var CAPACITY = 2000;
var TRACE_COUNTER = 0;
var CORRELATION_COUNTER = 0;
var VALID_EXPERIMENT_IDS = {
  'RT-001': true,
  'RT-002': true,
  'RT-003': true,
  'RT-004': true,
  'RT-005': true,
  'RT-006': true,
  'RT-007': true,
  'RT-008': true
};

var REQUIRED_EVENT_FIELDS = [
  'sourceFile',
  'sourceFunction',
  'phase',
  'sessionId',
  'missionId',
  'screenBefore',
  'screenAfter',
  'currentMissionIndexBefore',
  'currentMissionIndexAfter',
  'currentMissionIdBefore',
  'currentMissionIdAfter',
  'evaluationBefore',
  'evaluationAfter',
  'finalizedBefore',
  'finalizedAfter',
  'transmissionQueuedBefore',
  'transmissionQueuedAfter',
  'gameOverBefore',
  'gameOverAfter',
  'persisted',
  'transmitted',
  'visibleEffect',
  'error',
  'metadata'
];

var state = {
  available: true,
  armed: false,
  recording: false,
  experimentId: null,
  traceId: null,
  sequence: 0,
  events: []
};

function safeNowIso() {
  try {
    return new Date().toISOString();
  } catch (error) {
    return null;
  }
}

function safePerformanceNow() {
  try {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return Number(performance.now());
    }
  } catch (error) {
  }
  return null;
}

function sanitizePrefix(prefix) {
  var text = String(prefix || '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return text || 'corr';
}

function createTraceIdInternal() {
  TRACE_COUNTER += 1;
  try {
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.randomUUID === 'function') {
      return 'trace-' + crypto.randomUUID();
    }
  } catch (error) {
  }

  var ts = Date.now().toString(36);
  var seq = TRACE_COUNTER.toString(36);
  var rnd = Math.random().toString(36).slice(2, 10);
  return 'trace-' + ts + '-' + seq + '-' + rnd;
}

function createCorrelationId(prefix) {
  CORRELATION_COUNTER += 1;
  var clean = sanitizePrefix(prefix);
  return clean + '-' + Date.now().toString(36) + '-' + CORRELATION_COUNTER.toString(36);
}

function isDomNode(value) {
  return value && typeof value === 'object' && typeof value.nodeType === 'number' && typeof value.nodeName === 'string';
}

function summarizeDomNode(node) {
  var id = null;
  var className = null;
  try {
    id = node.id ? String(node.id) : null;
  } catch (error) {
  }
  try {
    className = node.className ? String(node.className) : null;
  } catch (error) {
  }
  return {
    nodeType: Number(node.nodeType),
    nodeName: String(node.nodeName || ''),
    id: id,
    className: className
  };
}

function truncateString(value) {
  var str = String(value);
  return str.length > 1000 ? str.slice(0, 1000) : str;
}

function safeClone(value, depth, seen) {
  if (depth > 5) {
    return '[MaxDepth]';
  }

  if (value === null) return null;

  var valueType = typeof value;
  if (valueType === 'string') return truncateString(value);
  if (valueType === 'number' || valueType === 'boolean') return value;
  if (valueType === 'undefined') return '[Undefined]';
  if (valueType === 'function') return '[Function]';
  if (valueType === 'symbol') return '[Symbol]';
  if (valueType === 'bigint') return String(value);

  if (value instanceof Date) {
    var ms = value.getTime();
    return Number.isFinite(ms) ? value.toISOString() : '[InvalidDate]';
  }

  if (value instanceof Error) {
    return {
      name: truncateString(value.name || 'Error'),
      message: truncateString(value.message || ''),
      stack: value.stack ? truncateString(value.stack) : null
    };
  }

  if (isDomNode(value)) {
    return summarizeDomNode(value);
  }

  if (!value || valueType !== 'object') {
    return '[Unserializable]';
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.set(value, true);

  if (Array.isArray(value)) {
    var outArray = [];
    var maxItems = Math.min(value.length, 100);
    for (var i = 0; i < maxItems; i += 1) {
      outArray.push(safeClone(value[i], depth + 1, seen));
    }
    seen.delete(value);
    return outArray;
  }

  var outObject = {};
  var keys = Object.keys(value);
  var maxKeys = Math.min(keys.length, 100);
  for (var j = 0; j < maxKeys; j += 1) {
    var key = keys[j];
    outObject[key] = safeClone(value[key], depth + 1, seen);
  }

  seen.delete(value);
  return outObject;
}

function cloneEventRecord(eventRecord) {
  return safeClone(eventRecord, 0, new Map());
}

function normalizePayload(payload) {
  var source = payload && typeof payload === 'object' ? payload : {};
  var normalized = {};

  for (var i = 0; i < REQUIRED_EVENT_FIELDS.length; i += 1) {
    normalized[REQUIRED_EVENT_FIELDS[i]] = null;
  }

  for (var k = 0; k < REQUIRED_EVENT_FIELDS.length; k += 1) {
    var field = REQUIRED_EVENT_FIELDS[k];
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      normalized[field] = source[field];
    }
  }

  normalized.evaluationBefore = safeClone(normalized.evaluationBefore, 0, new Map());
  normalized.evaluationAfter = safeClone(normalized.evaluationAfter, 0, new Map());
  normalized.visibleEffect = safeClone(normalized.visibleEffect, 0, new Map());
  normalized.error = safeClone(normalized.error, 0, new Map());
  normalized.metadata = safeClone(normalized.metadata, 0, new Map());

  if (normalized.sourceFile !== null) normalized.sourceFile = String(normalized.sourceFile);
  if (normalized.sourceFunction !== null) normalized.sourceFunction = String(normalized.sourceFunction);
  if (normalized.phase !== null) normalized.phase = String(normalized.phase);

  return normalized;
}

function pushEvent(eventRecord) {
  state.events.push(eventRecord);
  if (state.events.length > CAPACITY) {
    state.events.shift();
  }
}

function isAvailable() {
  return state.available === true;
}

function isArmed() {
  return state.armed === true;
}

function isRecording() {
  return state.recording === true;
}

function enable() {
  state.armed = true;
  if (!VALID_EXPERIMENT_IDS[state.experimentId || '']) {
    state.recording = false;
  }
  return true;
}

function disable() {
  state.armed = false;
  state.recording = false;
  return true;
}

function startExperiment(experimentId) {
  var nextId = String(experimentId || '');
  if (!VALID_EXPERIMENT_IDS[nextId]) {
    return false;
  }

  state.armed = true;
  state.recording = true;
  state.experimentId = nextId;
  state.traceId = createTraceIdInternal();
  state.sequence = 0;
  state.events.length = 0;
  return true;
}

function stopExperiment() {
  state.recording = false;
  state.armed = true;
  return true;
}

function clear() {
  state.events.length = 0;
  state.sequence = 0;
  if (state.recording) {
    state.traceId = createTraceIdInternal();
  }
  return true;
}

function getEvents() {
  var out = [];
  for (var i = 0; i < state.events.length; i += 1) {
    out.push(cloneEventRecord(state.events[i]));
  }
  return out;
}

function exportEvents() {
  return JSON.stringify(getEvents());
}

function status() {
  return {
    available: isAvailable(),
    armed: isArmed(),
    recording: isRecording(),
    experimentId: state.experimentId,
    traceId: state.traceId,
    sequence: state.sequence,
    eventCount: state.events.length,
    capacity: CAPACITY,
    version: VERSION
  };
}

function emit(eventType, payload) {
  try {
    if (!state.recording) return false;

    if (typeof eventType !== 'string') return false;
    var typeText = eventType.trim();
    if (!typeText) return false;

    var normalized = normalizePayload(payload);

    state.sequence += 1;

    var eventRecord = {
      sequence: state.sequence,
      traceId: state.traceId,
      experimentId: state.experimentId,
      timestamp: safeNowIso(),
      performanceTime: safePerformanceNow(),
      eventType: typeText,
      sourceFile: normalized.sourceFile,
      sourceFunction: normalized.sourceFunction,
      phase: normalized.phase,
      sessionId: normalized.sessionId,
      missionId: normalized.missionId,
      screenBefore: normalized.screenBefore,
      screenAfter: normalized.screenAfter,
      currentMissionIndexBefore: normalized.currentMissionIndexBefore,
      currentMissionIndexAfter: normalized.currentMissionIndexAfter,
      currentMissionIdBefore: normalized.currentMissionIdBefore,
      currentMissionIdAfter: normalized.currentMissionIdAfter,
      evaluationBefore: normalized.evaluationBefore,
      evaluationAfter: normalized.evaluationAfter,
      finalizedBefore: normalized.finalizedBefore,
      finalizedAfter: normalized.finalizedAfter,
      transmissionQueuedBefore: normalized.transmissionQueuedBefore,
      transmissionQueuedAfter: normalized.transmissionQueuedAfter,
      gameOverBefore: normalized.gameOverBefore,
      gameOverAfter: normalized.gameOverAfter,
      persisted: normalized.persisted,
      transmitted: normalized.transmitted,
      visibleEffect: normalized.visibleEffect,
      error: normalized.error,
      metadata: normalized.metadata
    };

    pushEvent(eventRecord);
    return true;
  } catch (error) {
    return false;
  }
}

function applyUrlFlags() {
  try {
    var params = new URLSearchParams(window.location.search || '');
    if (params.get('criosTrace') === '1') {
      enable();
      var experimentId = params.get('criosExperiment');
      if (experimentId) {
        startExperiment(experimentId);
      }
    }
  } catch (error) {
  }
}

window.CRIOS_TRACE = Object.freeze({
  version: VERSION,
  isAvailable: isAvailable,
  isArmed: isArmed,
  isRecording: isRecording,
  startExperiment: startExperiment,
  stopExperiment: stopExperiment,
  enable: enable,
  disable: disable,
  emit: emit,
  getEvents: getEvents,
  export: exportEvents,
  clear: clear,
  status: status,
  createCorrelationId: createCorrelationId
});

applyUrlFlags();
})();

;
/* ---- js/publication/publication-model.js ---- */
/* CRIOS Publication Core — model and primitives */
(function(){
  'use strict';

  var core = window.CRIOS_PUBLICATION_CORE || {};
  if (Object.isFrozen(core)) {
    throw new Error('CRIOS Publication Core: API already frozen before model initialization.');
  }
  core.__internals = core.__internals || {};
  var internals = core.__internals;

  var SEVERITY = Object.freeze({
    ERROR: 'ERROR',
    WARNING: 'WARNING',
    INFO: 'INFO'
  });

  var RECORD_STATUS = Object.freeze({
    VALIDATING: 'VALIDATING',
    REJECTED: 'REJECTED',
    READY: 'READY',
    PUBLISHING: 'PUBLISHING',
    PUBLISHED: 'PUBLISHED',
    FAILED: 'FAILED'
  });

  var ERROR_CODES = Object.freeze({
    INVALID_DRAFT: 'INVALID_DRAFT',
    VALIDATION_FAILED: 'VALIDATION_FAILED',
    DRAFT_REVISION_CONFLICT: 'DRAFT_REVISION_CONFLICT',
    CAMPAIGN_ID_MISSING: 'CAMPAIGN_ID_MISSING',
    DUPLICATE_ID: 'DUPLICATE_ID',
    MISSING_REFERENCE: 'MISSING_REFERENCE',
    RUNTIME_INCOMPATIBLE: 'RUNTIME_INCOMPATIBLE',
    SERIALIZATION_FAILED: 'SERIALIZATION_FAILED',
    CANONICALIZATION_FAILED: 'CANONICALIZATION_FAILED',
    HASH_FAILED: 'HASH_FAILED',
    PUBLICATION_PERSISTENCE_FAILED: 'PUBLICATION_PERSISTENCE_FAILED',
    RECORD_PERSISTENCE_FAILED: 'RECORD_PERSISTENCE_FAILED',
    SCHEMA_VERSION_UNSUPPORTED: 'SCHEMA_VERSION_UNSUPPORTED'
  });

  var CONSTANTS = Object.freeze({
    severity: SEVERITY,
    recordStatus: RECORD_STATUS,
    errorCodes: ERROR_CODES
  });

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    var proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function isDomNode(value) {
    return !!(value && typeof value === 'object' && typeof value.nodeType === 'number' && typeof value.nodeName === 'string');
  }

  function isPromiseLike(value) {
    return !!(value && (typeof value === 'object' || typeof value === 'function') && typeof value.then === 'function');
  }

  function createCoreError(code, message, metadata) {
    var error = new Error(String(message || code || 'Publication core error'));
    error.code = code || ERROR_CODES.INVALID_DRAFT;
    error.metadata = metadata || null;
    return error;
  }

  function cloneStrict(value, seen, path) {
    var valueType = typeof value;
    if (value === null) return null;
    if (valueType === 'string' || valueType === 'boolean') return value;
    if (valueType === 'number') {
      if (!Number.isFinite(value)) {
        throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Non-finite number at ' + path + '.');
      }
      return value;
    }
    if (valueType === 'undefined') {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Undefined value at ' + path + '.');
    }
    if (valueType === 'function') {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Function value is not serializable at ' + path + '.');
    }
    if (valueType === 'symbol') {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Symbol value is not serializable at ' + path + '.');
    }
    if (valueType === 'bigint') {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'BigInt value is not serializable at ' + path + '.');
    }

    if (isDomNode(value)) {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'DOM node is not serializable at ' + path + '.');
    }
    if (isPromiseLike(value)) {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Promise-like value is not serializable at ' + path + '.');
    }

    if (seen.has(value)) {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Circular reference detected at ' + path + '.');
    }
    seen.set(value, true);

    if (Array.isArray(value)) {
      var outArray = new Array(value.length);
      for (var i = 0; i < value.length; i += 1) {
        outArray[i] = cloneStrict(value[i], seen, path + '[' + i + ']');
      }
      seen.delete(value);
      return outArray;
    }

    if (!isPlainObject(value)) {
      throw createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Only plain objects are allowed at ' + path + '.');
    }

    var outObject = {};
    var keys = Object.keys(value);
    for (var j = 0; j < keys.length; j += 1) {
      var key = keys[j];
      outObject[key] = cloneStrict(value[key], seen, path + '.' + key);
    }
    seen.delete(value);
    return outObject;
  }

  function deepClone(value) {
    return cloneStrict(value, new Map(), '$');
  }

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i += 1) {
      deepFreeze(value[keys[i]]);
    }
    return Object.freeze(value);
  }

  function createValidationIssue(input) {
    var src = isPlainObject(input) ? input : {};
    var issue = {
      code: String(src.code || ERROR_CODES.INVALID_DRAFT),
      severity: String(src.severity || SEVERITY.ERROR),
      level: String(src.level || 'structural'),
      path: src.path == null ? '' : String(src.path),
      message: String(src.message || 'Validation issue.'),
      metadata: src.metadata == null ? null : deepClone(src.metadata)
    };
    return deepFreeze(issue);
  }

  function createPublicationCandidate(input) {
    var src = isPlainObject(input) ? input : {};
    var candidate = {
      campaignId: String(src.campaignId || '').trim(),
      draftRevision: String(src.draftRevision || '').trim(),
      schemaVersion: String(src.schemaVersion || '').trim(),
      content: deepClone(src.content || {})
    };
    return deepFreeze(candidate);
  }

  function createPublishedCampaign(input) {
    var src = isPlainObject(input) ? input : {};
    var publication = {
      campaignId: String(src.campaignId || '').trim(),
      publicationId: String(src.publicationId || '').trim(),
      version: Number(src.version),
      schemaVersion: String(src.schemaVersion || '').trim(),
      contentHash: String(src.contentHash || '').trim(),
      content: deepClone(src.content || {})
    };
    return deepFreeze(publication);
  }

  function createPublicationRecord(input) {
    var src = isPlainObject(input) ? input : {};
    var record = {
      publicationId: String(src.publicationId || '').trim(),
      campaignId: String(src.campaignId || '').trim(),
      version: Number(src.version),
      schemaVersion: String(src.schemaVersion || '').trim(),
      contentHash: String(src.contentHash || '').trim(),
      sourceDraftRevision: String(src.sourceDraftRevision || '').trim(),
      createdAt: String(src.createdAt || '').trim(),
      status: String(src.status || RECORD_STATUS.FAILED)
    };
    return deepFreeze(record);
  }

  function createPublicationResult(input) {
    var src = isPlainObject(input) ? input : {};
    var validation = src.validation == null ? null : deepClone(src.validation);
    var error = src.error == null ? null : deepClone(src.error);
    var result = {
      success: Boolean(src.success),
      publication: src.publication == null ? null : deepClone(src.publication),
      record: src.record == null ? null : deepClone(src.record),
      validation: validation,
      error: error
    };
    return deepFreeze(result);
  }

  function isPublishedCampaign(value) {
    if (!isPlainObject(value)) return false;
    if (typeof value.campaignId !== 'string' || value.campaignId.trim() === '') return false;
    if (typeof value.publicationId !== 'string' || value.publicationId.trim() === '') return false;
    if (!Number.isInteger(value.version) || value.version <= 0) return false;
    if (typeof value.schemaVersion !== 'string' || value.schemaVersion.trim() === '') return false;
    if (typeof value.contentHash !== 'string' || value.contentHash.trim() === '') return false;
    return isPlainObject(value.content);
  }

  function isPublicationResult(value) {
    if (!isPlainObject(value)) return false;
    var keys = Object.keys(value).sort();
    var expected = ['error', 'publication', 'record', 'success', 'validation'];
    if (keys.length !== expected.length) return false;
    for (var i = 0; i < expected.length; i += 1) {
      if (keys[i] !== expected[i]) return false;
    }
    if (typeof value.success !== 'boolean') return false;
    if (value.success === true) {
      return value.publication != null && value.record != null && value.error == null;
    }
    return value.publication == null && value.record == null && value.error != null;
  }

  internals.constants = CONSTANTS;
  internals.isPlainObject = isPlainObject;
  internals.deepClone = deepClone;
  internals.deepFreeze = deepFreeze;
  internals.createCoreError = createCoreError;
  internals.createValidationIssueModel = createValidationIssue;
  internals.createPublicationCandidateModel = createPublicationCandidate;
  internals.createPublishedCampaignModel = createPublishedCampaign;
  internals.createPublicationRecordModel = createPublicationRecord;
  internals.createPublicationResultModel = createPublicationResult;
  internals.isPublishedCampaign = isPublishedCampaign;
  internals.isPublicationResult = isPublicationResult;

  window.CRIOS_PUBLICATION_CORE = core;
})();

;
/* ---- js/publication/publication-normalizer.js ---- */
/* CRIOS Publication Core — draft normalization */
(function(){
  'use strict';

  var core = window.CRIOS_PUBLICATION_CORE || {};
  var internals = core.__internals;
  if (!internals) {
    throw new Error('CRIOS Publication Core: model must be loaded before normalizer.');
  }

  var ERROR_CODES = internals.constants.errorCodes;

  var TRANSIENT_KEYS = Object.freeze({
    currentScreen: true,
    pantallas: true,
    progress: true,
    progreso: true,
    lives: true,
    vidas: true,
    sessionId: true,
    session: true,
    runtime: true,
    trace: true,
    traces: true,
    dom: true,
    element: true,
    callback: true,
    callbacks: true,
    promise: true,
    timer: true,
    timeout: true,
    interval: true,
    raf: true,
    uiState: true,
    modalOpen: true,
    searchQuery: true,
    selectedTab: true,
    feedback: true,
    hintUsed: true,
    attempts: true,
    answer: true
  });

  var ENVELOPE_METADATA_KEYS = Object.freeze({
    campaignId: true,
    draftRevision: true,
    version: true,
    schemaVersion: true
  });

  function normalizeString(value) {
    return typeof value === 'string' ? value.trim() : value;
  }

  function resolveCampaignId(content, options) {
    var optId = options && typeof options.campaignId === 'string' ? options.campaignId.trim() : '';
    if (optId) return optId;

    var ownCampaignId = content && typeof content.campaignId === 'string' ? content.campaignId.trim() : '';
    if (ownCampaignId) return ownCampaignId;

    var ownId = content && (typeof content.id === 'string' || typeof content.id === 'number')
      ? String(content.id).trim()
      : '';

    if (ownId) {
      if (typeof CAMPANAS_CRIOS !== 'undefined' && CAMPANAS_CRIOS && CAMPANAS_CRIOS[ownId] && CAMPANAS_CRIOS[ownId].id) {
        return String(CAMPANAS_CRIOS[ownId].id).trim();
      }
      return ownId;
    }

    if (typeof CAMPANA_INICIAL_ID === 'string' && CAMPANA_INICIAL_ID.trim()) {
      return CAMPANA_INICIAL_ID.trim();
    }

    return '';
  }

  function resolveDraftRevision(content, options) {
    if (content && content.draftRevision != null && String(content.draftRevision).trim() !== '') {
      return String(content.draftRevision).trim();
    }

    if (content && content.version != null && String(content.version).trim() !== '') {
      return String(content.version).trim();
    }

    if (options && options.draftRevision != null && String(options.draftRevision).trim() !== '') {
      return String(options.draftRevision).trim();
    }

    return '';
  }

  function sanitizeValue(value) {
    if (Array.isArray(value)) {
      var outputArray = new Array(value.length);
      for (var i = 0; i < value.length; i += 1) {
        outputArray[i] = sanitizeValue(value[i]);
      }
      return outputArray;
    }

    if (!value || typeof value !== 'object') {
      return normalizeString(value);
    }

    if (!internals.isPlainObject(value)) {
      return value;
    }

    var out = {};
    var keys = Object.keys(value);
    for (var j = 0; j < keys.length; j += 1) {
      var key = keys[j];
      if (TRANSIENT_KEYS[key] === true) continue;
      out[key] = sanitizeValue(value[key]);
    }
    return out;
  }

  function stripEnvelopeMetadata(content) {
    if (!internals.isPlainObject(content)) return content;
    var out = {};
    var keys = Object.keys(content);
    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      if (ENVELOPE_METADATA_KEYS[key] === true) continue;
      out[key] = content[key];
    }
    return out;
  }

  function normalizeDraft(draft, options) {
    if (!internals.isPlainObject(draft)) {
      throw internals.createCoreError(ERROR_CODES.INVALID_DRAFT, 'Draft must be a plain object.');
    }

    var rawClone = internals.deepClone(draft);
    var sourceContent = sanitizeValue(rawClone);
    var content = stripEnvelopeMetadata(sourceContent);

    var normalized = {
      campaignId: resolveCampaignId(sourceContent, options || {}),
      draftRevision: resolveDraftRevision(sourceContent, options || {}),
      schemaVersion: options && typeof options.schemaVersion === 'string' && options.schemaVersion.trim()
        ? options.schemaVersion.trim()
        : '2.0',
      content: content
    };

    return internals.deepFreeze(normalized);
  }

  internals.normalizeDraft = normalizeDraft;
  window.CRIOS_PUBLICATION_CORE = core;
})();

;
/* ---- js/publication/publication-validator.js ---- */
/* CRIOS Publication Core — validation and candidate */
(function(){
  'use strict';

  var core = window.CRIOS_PUBLICATION_CORE || {};
  var internals = core.__internals;
  if (!internals || typeof internals.normalizeDraft !== 'function') {
    throw new Error('CRIOS Publication Core: normalizer must be loaded before validator.');
  }

  var CONSTANTS = internals.constants;
  var ERROR_CODES = CONSTANTS.errorCodes;
  var SEVERITY = CONSTANTS.severity;

  var SUPPORTED_SCHEMA_VERSIONS = Object.freeze({
    '2.0': true,
    '1.0.0': true
  });

  function createIssue(code, severity, level, path, message, metadata) {
    return internals.createValidationIssueModel({
      code: code,
      severity: severity,
      level: level,
      path: path,
      message: message,
      metadata: metadata || null
    });
  }

  function collectMissionIds(content) {
    var ids = [];
    if (!content || !Array.isArray(content.misiones)) return ids;
    for (var i = 0; i < content.misiones.length; i += 1) {
      var item = content.misiones[i];
      if (item && typeof item === 'object' && item.id != null && String(item.id).trim() !== '') {
        ids.push(String(item.id).trim());
      } else if ((typeof item === 'string' || typeof item === 'number') && String(item).trim() !== '') {
        ids.push(String(item).trim());
      }
    }
    return ids;
  }

  function validateStructural(normalized) {
    var issues = [];

    if (!internals.isPlainObject(normalized)) {
      issues.push(createIssue(ERROR_CODES.INVALID_DRAFT, SEVERITY.ERROR, 'structural', '$', 'Normalized draft must be a plain object.'));
      return issues;
    }

    if (typeof normalized.campaignId !== 'string' || normalized.campaignId.trim() === '') {
      issues.push(createIssue(ERROR_CODES.CAMPAIGN_ID_MISSING, SEVERITY.ERROR, 'structural', '$.campaignId', 'campaignId is required.'));
    }

    if (typeof normalized.draftRevision !== 'string' || normalized.draftRevision.trim() === '') {
      issues.push(createIssue(ERROR_CODES.INVALID_DRAFT, SEVERITY.ERROR, 'structural', '$.draftRevision', 'draftRevision is required.'));
    }

    if (typeof normalized.schemaVersion !== 'string' || normalized.schemaVersion.trim() === '') {
      issues.push(createIssue(ERROR_CODES.SCHEMA_VERSION_UNSUPPORTED, SEVERITY.ERROR, 'structural', '$.schemaVersion', 'schemaVersion is required.'));
    } else if (!SUPPORTED_SCHEMA_VERSIONS[normalized.schemaVersion]) {
      issues.push(createIssue(ERROR_CODES.SCHEMA_VERSION_UNSUPPORTED, SEVERITY.ERROR, 'structural', '$.schemaVersion', 'schemaVersion is not supported.'));
    }

    if (!internals.isPlainObject(normalized.content)) {
      issues.push(createIssue(ERROR_CODES.INVALID_DRAFT, SEVERITY.ERROR, 'structural', '$.content', 'content must be a plain object.'));
      return issues;
    }

    if (!Array.isArray(normalized.content.misiones)) {
      issues.push(createIssue(ERROR_CODES.INVALID_DRAFT, SEVERITY.ERROR, 'structural', '$.content.misiones', 'misiones must be an array.'));
      return issues;
    }

    for (var i = 0; i < normalized.content.misiones.length; i += 1) {
      var item = normalized.content.misiones[i];
      if (!item || typeof item !== 'object') {
        issues.push(createIssue(ERROR_CODES.INVALID_DRAFT, SEVERITY.ERROR, 'structural', '$.content.misiones[' + i + ']', 'each mission must be an object.'));
        continue;
      }
      if (item.id == null || String(item.id).trim() === '') {
        issues.push(createIssue(ERROR_CODES.INVALID_DRAFT, SEVERITY.ERROR, 'structural', '$.content.misiones[' + i + '].id', 'mission id is required.'));
      }
    }

    return issues;
  }

  function collectEmbeddedMissionSpecIds(content) {
    var ids = {};
    var specs = content && Array.isArray(content.missionSpecs) ? content.missionSpecs : null;
    var manifest = content && content.runtimeExecutionManifest;
    var order = manifest && Array.isArray(manifest.missionOrder) ? manifest.missionOrder : null;

    if (!specs || !order || specs.length !== order.length) return ids;

    for (var i = 0; i < specs.length; i += 1) {
      var spec = specs[i];
      var specId = spec && spec.missionId != null ? String(spec.missionId).trim() : '';
      var orderId = order[i] != null ? String(order[i]).trim() : '';
      if (!specId || specId !== orderId) return {};
      ids[specId] = true;
    }

    return ids;
  }

  function validateReferential(normalized) {
    var issues = [];
    var ids = collectMissionIds(normalized.content);
    var embeddedMissionSpecIds = collectEmbeddedMissionSpecIds(normalized.content);
    var seen = {};

    for (var i = 0; i < ids.length; i += 1) {
      var id = ids[i];
      if (seen[id]) {
        issues.push(createIssue(ERROR_CODES.DUPLICATE_ID, SEVERITY.ERROR, 'referential', '$.content.misiones[' + i + '].id', 'duplicate mission id: ' + id));
      }
      seen[id] = true;

      if (!embeddedMissionSpecIds[id] && typeof REGISTRO_MISIONES !== 'undefined' && REGISTRO_MISIONES && typeof REGISTRO_MISIONES.obtener === 'function') {
        var mission = REGISTRO_MISIONES.obtener(id);
        if (!mission) {
          issues.push(createIssue(ERROR_CODES.MISSING_REFERENCE, SEVERITY.ERROR, 'referential', '$.content.misiones[' + i + '].id', 'mission id is not registered: ' + id));
        }
      }
    }

    return issues;
  }

  function validateSemantic(normalized) {
    var issues = [];
    var content = normalized.content;

    if (typeof content.nombre !== 'string' || content.nombre.trim() === '') {
      issues.push(createIssue(ERROR_CODES.VALIDATION_FAILED, SEVERITY.WARNING, 'semantic', '$.content.nombre', 'Campaign name is empty.'));
    }

    if (typeof content.escenario !== 'string' || content.escenario.trim() === '') {
      issues.push(createIssue(ERROR_CODES.VALIDATION_FAILED, SEVERITY.ERROR, 'semantic', '$.content.escenario', 'Campaign scenario is required.'));
    }

    if (Array.isArray(content.misiones) && content.misiones.length === 0) {
      issues.push(createIssue(ERROR_CODES.VALIDATION_FAILED, SEVERITY.ERROR, 'semantic', '$.content.misiones', 'At least one mission is required.'));
    }

    if (typeof window.CRIOS_CAMPAIGN_VALIDATOR !== 'undefined' && window.CRIOS_CAMPAIGN_VALIDATOR && typeof window.CRIOS_CAMPAIGN_VALIDATOR.validarCampaignDraft === 'function') {
      try {
        var escenarios = [];
        if (typeof REGISTRO_ESCENARIOS !== 'undefined' && REGISTRO_ESCENARIOS && typeof REGISTRO_ESCENARIOS.listar === 'function') {
          escenarios = REGISTRO_ESCENARIOS.listar();
        }
        var legacyResult = window.CRIOS_CAMPAIGN_VALIDATOR.validarCampaignDraft(content, escenarios);
        if (legacyResult && Array.isArray(legacyResult.errores)) {
          for (var i = 0; i < legacyResult.errores.length; i += 1) {
            issues.push(createIssue(ERROR_CODES.VALIDATION_FAILED, SEVERITY.WARNING, 'semantic', '$.content', String(legacyResult.errores[i])));
          }
        }
      } catch (error) {
        issues.push(createIssue(ERROR_CODES.VALIDATION_FAILED, SEVERITY.WARNING, 'semantic', '$.content', 'Legacy campaign validator raised an exception.', { message: String(error && error.message || error) }));
      }
    }

    return issues;
  }

  function validateRuntimeCompatibility(normalized) {
    var issues = [];
    var content = normalized.content;

    if (typeof content.nombre !== 'string' || content.nombre.trim() === '') {
      issues.push(createIssue(ERROR_CODES.RUNTIME_INCOMPATIBLE, SEVERITY.ERROR, 'runtimeCompatibility', '$.content.nombre', 'Runtime-compatible release requires a non-empty title source (nombre).'));
    }

    if (typeof content.escenario !== 'string' || content.escenario.trim() === '') {
      issues.push(createIssue(ERROR_CODES.RUNTIME_INCOMPATIBLE, SEVERITY.ERROR, 'runtimeCompatibility', '$.content.escenario', 'Runtime-compatible release requires scenario.'));
    }

    if (!Array.isArray(content.misiones)) {
      issues.push(createIssue(ERROR_CODES.RUNTIME_INCOMPATIBLE, SEVERITY.ERROR, 'runtimeCompatibility', '$.content.misiones', 'Runtime-compatible release requires missions array.'));
      return issues;
    }

    for (var i = 0; i < content.misiones.length; i += 1) {
      var mission = content.misiones[i];
      if (!mission || typeof mission !== 'object' || mission.id == null || String(mission.id).trim() === '') {
        issues.push(createIssue(ERROR_CODES.RUNTIME_INCOMPATIBLE, SEVERITY.ERROR, 'runtimeCompatibility', '$.content.misiones[' + i + '].id', 'Runtime-compatible release requires mission.id.'));
      }
    }

    return issues;
  }

  function createLevel(issues) {
    var safe = issues.slice();
    var valid = safe.every(function(issue){ return issue.severity !== SEVERITY.ERROR; });
    return internals.deepFreeze({ valid: valid, issues: safe });
  }

  function groupBySeverity(issues) {
    var errors = [];
    var warnings = [];
    var info = [];
    for (var i = 0; i < issues.length; i += 1) {
      var issue = issues[i];
      if (issue.severity === SEVERITY.ERROR) errors.push(issue);
      else if (issue.severity === SEVERITY.WARNING) warnings.push(issue);
      else info.push(issue);
    }
    return { errors: errors, warnings: warnings, info: info };
  }

  function validateDraft(draft, options) {
    var normalized;
    var preIssues = [];

    try {
      normalized = internals.normalizeDraft(draft, options || {});
    } catch (error) {
      preIssues.push(createIssue(
        error && error.code ? error.code : ERROR_CODES.INVALID_DRAFT,
        SEVERITY.ERROR,
        'structural',
        '$',
        error && error.message ? error.message : 'Failed to normalize draft.'
      ));
    }

    var structuralIssues = normalized ? validateStructural(normalized) : [];
    var referentialIssues = normalized ? validateReferential(normalized) : [];
    var semanticIssues = normalized ? validateSemantic(normalized) : [];
    var runtimeIssues = normalized ? validateRuntimeCompatibility(normalized) : [];

    var publishabilityIssues = [];
    var allCandidateIssues = preIssues.concat(structuralIssues, referentialIssues, semanticIssues, runtimeIssues);
    var hasErrors = allCandidateIssues.some(function(issue){ return issue.severity === SEVERITY.ERROR; });

    if (!normalized || hasErrors) {
      publishabilityIssues.push(createIssue(ERROR_CODES.VALIDATION_FAILED, SEVERITY.ERROR, 'publishability', '$', 'Draft is not publishable because validation has blocking errors.'));
    }

    if (normalized && (!normalized.campaignId || !normalized.draftRevision)) {
      publishabilityIssues.push(createIssue(ERROR_CODES.VALIDATION_FAILED, SEVERITY.ERROR, 'publishability', '$', 'campaignId and draftRevision are required to publish.'));
    }

    var levelStructural = createLevel(preIssues.concat(structuralIssues));
    var levelReferential = createLevel(referentialIssues);
    var levelSemantic = createLevel(semanticIssues);
    var levelRuntime = createLevel(runtimeIssues);
    var levelPublishability = createLevel(publishabilityIssues);

    var allIssues = preIssues
      .concat(structuralIssues)
      .concat(referentialIssues)
      .concat(semanticIssues)
      .concat(runtimeIssues)
      .concat(publishabilityIssues);

    var grouped = groupBySeverity(allIssues);
    var valid = grouped.errors.length === 0;

    return internals.deepFreeze({
      valid: valid,
      issues: allIssues,
      errors: grouped.errors,
      warnings: grouped.warnings,
      info: grouped.info,
      levels: {
        structural: levelStructural,
        referential: levelReferential,
        semantic: levelSemantic,
        runtimeCompatibility: levelRuntime,
        publishability: levelPublishability
      },
      normalized: normalized || null
    });
  }

  function buildPublicationCandidate(draft, options) {
    var validation = validateDraft(draft, options || {});
    if (!validation.valid || !validation.normalized) {
      return internals.deepFreeze({
        ok: false,
        candidate: null,
        validation: validation,
        error: {
          code: ERROR_CODES.VALIDATION_FAILED,
          message: 'Draft is not publishable.',
          metadata: null
        }
      });
    }

    var candidate = internals.createPublicationCandidateModel({
      campaignId: validation.normalized.campaignId,
      draftRevision: validation.normalized.draftRevision,
      schemaVersion: validation.normalized.schemaVersion,
      content: validation.normalized.content
    });

    return internals.deepFreeze({
      ok: true,
      candidate: candidate,
      validation: validation,
      error: null
    });
  }

  internals.validateDraft = validateDraft;
  internals.buildPublicationCandidate = buildPublicationCandidate;
  window.CRIOS_PUBLICATION_CORE = core;
})();

;
/* ---- js/publication/publication-canonicalizer.js ---- */
/* CRIOS Publication Core — canonical content */
(function(){
  'use strict';

  var core = window.CRIOS_PUBLICATION_CORE || {};
  var internals = core.__internals;
  if (!internals || typeof internals.buildPublicationCandidate !== 'function') {
    throw new Error('CRIOS Publication Core: validator must be loaded before canonicalizer.');
  }

  var ERROR_CODES = internals.constants.errorCodes;

  function sortObjectRecursively(value, seen, path) {
    var type = typeof value;

    if (value === null) return null;
    if (type === 'string' || type === 'boolean') return value;
    if (type === 'number') {
      if (!Number.isFinite(value)) {
        throw internals.createCoreError(ERROR_CODES.CANONICALIZATION_FAILED, 'Non-finite number at ' + path + '.');
      }
      return value;
    }

    if (type === 'undefined' || type === 'function' || type === 'symbol' || type === 'bigint') {
      throw internals.createCoreError(ERROR_CODES.CANONICALIZATION_FAILED, 'Unsupported value at ' + path + '.');
    }

    if (value && (typeof value.then === 'function' || typeof value.nodeType === 'number')) {
      throw internals.createCoreError(ERROR_CODES.CANONICALIZATION_FAILED, 'Unsupported object type at ' + path + '.');
    }

    if (seen.has(value)) {
      throw internals.createCoreError(ERROR_CODES.CANONICALIZATION_FAILED, 'Circular reference at ' + path + '.');
    }
    seen.add(value);

    if (Array.isArray(value)) {
      var outArray = new Array(value.length);
      for (var i = 0; i < value.length; i += 1) {
        outArray[i] = sortObjectRecursively(value[i], seen, path + '[' + i + ']');
      }
      seen.delete(value);
      return outArray;
    }

    if (!internals.isPlainObject(value)) {
      throw internals.createCoreError(ERROR_CODES.CANONICALIZATION_FAILED, 'Only plain objects are allowed at ' + path + '.');
    }

    var out = {};
    var keys = Object.keys(value).sort();
    for (var j = 0; j < keys.length; j += 1) {
      var key = keys[j];
      var child = value[key];
      if (typeof child === 'undefined') {
        throw internals.createCoreError(ERROR_CODES.CANONICALIZATION_FAILED, 'Undefined value at ' + path + '.' + key + '.');
      }
      out[key] = sortObjectRecursively(child, seen, path + '.' + key);
    }

    seen.delete(value);
    return out;
  }

  function buildCanonicalContent(candidate) {
    if (!candidate || typeof candidate !== 'object') {
      throw internals.createCoreError(ERROR_CODES.CANONICALIZATION_FAILED, 'Candidate is required.');
    }

    var source = {
      schemaVersion: candidate.schemaVersion,
      content: candidate.content
    };

    var sorted = sortObjectRecursively(source, new Set(), '$');

    try {
      return JSON.stringify(sorted);
    } catch (error) {
      throw internals.createCoreError(ERROR_CODES.SERIALIZATION_FAILED, 'Failed to serialize canonical content.', { message: String(error && error.message || error) });
    }
  }

  internals.buildCanonicalContent = buildCanonicalContent;
  window.CRIOS_PUBLICATION_CORE = core;
})();

;
/* ---- js/publication/publication-hash.js ---- */
/* CRIOS Publication Core — SHA-256 hash */
(function(){
  'use strict';

  var core = window.CRIOS_PUBLICATION_CORE || {};
  var internals = core.__internals;
  if (!internals || typeof internals.buildCanonicalContent !== 'function') {
    throw new Error('CRIOS Publication Core: canonicalizer must be loaded before hash module.');
  }

  var ERROR_CODES = internals.constants.errorCodes;
  var SHA256_INITIAL = Object.freeze([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  var SHA256_K = Object.freeze([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function rotateRight(value, count) {
    return (value >>> count) | (value << (32 - count));
  }

  function fallbackDigest(data) {
    var bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    var messageLength = bytes.length;
    var bitLength = messageLength * 8;
    var paddingLength = (64 - ((messageLength + 1 + 8) % 64)) % 64;
    var message = new Uint8Array(messageLength + 1 + paddingLength + 8);
    message.set(bytes, 0);
    message[messageLength] = 0x80;

    var highBits = Math.floor(bitLength / 0x100000000);
    var lowBits = bitLength >>> 0;
    var lengthOffset = message.length - 8;
    message[lengthOffset] = (highBits >>> 24) & 0xff;
    message[lengthOffset + 1] = (highBits >>> 16) & 0xff;
    message[lengthOffset + 2] = (highBits >>> 8) & 0xff;
    message[lengthOffset + 3] = highBits & 0xff;
    message[lengthOffset + 4] = (lowBits >>> 24) & 0xff;
    message[lengthOffset + 5] = (lowBits >>> 16) & 0xff;
    message[lengthOffset + 6] = (lowBits >>> 8) & 0xff;
    message[lengthOffset + 7] = lowBits & 0xff;

    var hash = SHA256_INITIAL.slice();
    var words = new Uint32Array(64);

    for (var offset = 0; offset < message.length; offset += 64) {
      var i;
      for (i = 0; i < 16; i += 1) {
        var wordOffset = offset + (i * 4);
        words[i] = ((message[wordOffset] << 24) | (message[wordOffset + 1] << 16) | (message[wordOffset + 2] << 8) | message[wordOffset + 3]) >>> 0;
      }
      for (i = 16; i < 64; i += 1) {
        var x = words[i - 15];
        var y = words[i - 2];
        var sigma0 = (rotateRight(x, 7) ^ rotateRight(x, 18) ^ (x >>> 3)) >>> 0;
        var sigma1 = (rotateRight(y, 17) ^ rotateRight(y, 19) ^ (y >>> 10)) >>> 0;
        words[i] = (words[i - 16] + sigma0 + words[i - 7] + sigma1) >>> 0;
      }

      var a = hash[0], b = hash[1], c = hash[2], d = hash[3];
      var e = hash[4], f = hash[5], g = hash[6], h = hash[7];
      for (i = 0; i < 64; i += 1) {
        var bigSigma1 = (rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)) >>> 0;
        var choice = ((e & f) ^ ((~e) & g)) >>> 0;
        var temp1 = (h + bigSigma1 + choice + SHA256_K[i] + words[i]) >>> 0;
        var bigSigma0 = (rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)) >>> 0;
        var majority = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
        var temp2 = (bigSigma0 + majority) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      hash[0] = (hash[0] + a) >>> 0;
      hash[1] = (hash[1] + b) >>> 0;
      hash[2] = (hash[2] + c) >>> 0;
      hash[3] = (hash[3] + d) >>> 0;
      hash[4] = (hash[4] + e) >>> 0;
      hash[5] = (hash[5] + f) >>> 0;
      hash[6] = (hash[6] + g) >>> 0;
      hash[7] = (hash[7] + h) >>> 0;
    }

    var output = new Uint8Array(32);
    for (var j = 0; j < hash.length; j += 1) {
      var value = hash[j];
      var outOffset = j * 4;
      output[outOffset] = (value >>> 24) & 0xff;
      output[outOffset + 1] = (value >>> 16) & 0xff;
      output[outOffset + 2] = (value >>> 8) & 0xff;
      output[outOffset + 3] = value & 0xff;
    }
    return output;
  }

  function defaultDigest(data) {
    if (window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === 'function') {
      return window.crypto.subtle.digest('SHA-256', data);
    }
    return fallbackDigest(data);
  }

  function toHex(buffer) {
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    var hex = '';
    for (var i = 0; i < bytes.length; i += 1) {
      var h = bytes[i].toString(16);
      hex += h.length === 1 ? '0' + h : h;
    }
    return hex;
  }

  async function calculateContentHash(canonicalContent, options) {
    if (typeof canonicalContent !== 'string') {
      throw internals.createCoreError(ERROR_CODES.HASH_FAILED, 'canonicalContent must be a string.');
    }

    var digest = options && typeof options.digest === 'function' ? options.digest : defaultDigest;
    var encoder = new TextEncoder();
    var payload = encoder.encode(canonicalContent);

    var result;
    try {
      result = await digest(payload);
    } catch (error) {
      throw internals.createCoreError(ERROR_CODES.HASH_FAILED, 'Failed to compute SHA-256 digest.', { message: String(error && error.message || error) });
    }

    var hex = toHex(result).toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(hex)) {
      throw internals.createCoreError(ERROR_CODES.HASH_FAILED, 'Invalid SHA-256 digest output format.');
    }

    return hex;
  }

  internals.calculateContentHash = calculateContentHash;
  window.CRIOS_PUBLICATION_CORE = core;
})();

;
/* ---- js/publication/publication-memory-store.js ---- */
/* CRIOS Publication Core — in-memory store */
(function(){
  'use strict';

  var core = window.CRIOS_PUBLICATION_CORE || {};
  var internals = core.__internals;
  if (!internals || typeof internals.calculateContentHash !== 'function') {
    throw new Error('CRIOS Publication Core: hash module must be loaded before memory store.');
  }

  var ERROR_CODES = internals.constants.errorCodes;

  function assertPublicationShape(publication) {
    if (!internals.isPublishedCampaign(publication)) {
      throw internals.createCoreError(ERROR_CODES.PUBLICATION_PERSISTENCE_FAILED, 'Invalid publication object.');
    }
  }

  function assertRecordShape(record) {
    if (!record || typeof record !== 'object') {
      throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Record must be an object.');
    }

    var required = ['publicationId', 'campaignId', 'version', 'schemaVersion', 'contentHash', 'sourceDraftRevision', 'createdAt', 'status'];
    for (var i = 0; i < required.length; i += 1) {
      var key = required[i];
      if (!Object.prototype.hasOwnProperty.call(record, key)) {
        throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Record is missing required field: ' + key + '.');
      }
    }

    if (typeof record.publicationId !== 'string' || record.publicationId.trim() === '') {
      throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Record publicationId is invalid.');
    }
    if (typeof record.campaignId !== 'string' || record.campaignId.trim() === '') {
      throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Record campaignId is invalid.');
    }
    if (!Number.isInteger(record.version) || record.version <= 0) {
      throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Record version must be a positive integer.');
    }
  }

  function createInMemoryPublicationStore() {
    var publicationMap = new Map();
    var recordMap = new Map();
    var versionsByCampaign = new Map();

    function getNextVersion(campaignId) {
      var key = String(campaignId || '').trim();
      if (key === '') {
        throw internals.createCoreError(ERROR_CODES.CAMPAIGN_ID_MISSING, 'campaignId is required for getNextVersion.');
      }
      var used = versionsByCampaign.get(key);
      if (!used || used.size === 0) return 1;
      var max = 0;
      used.forEach(function(version){ if (version > max) max = version; });
      return max + 1;
    }

    function commit(publication, record) {
      assertPublicationShape(publication);
      assertRecordShape(record);

      var publicationId = String(publication.publicationId).trim();
      var campaignId = String(publication.campaignId).trim();
      var version = Number(publication.version);

      if (publicationId !== String(record.publicationId).trim()) {
        throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Publication and record publicationId mismatch.');
      }
      if (campaignId !== String(record.campaignId).trim()) {
        throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Publication and record campaignId mismatch.');
      }
      if (version !== Number(record.version)) {
        throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Publication and record version mismatch.');
      }
      if (String(publication.contentHash).trim() !== String(record.contentHash).trim()) {
        throw internals.createCoreError(ERROR_CODES.RECORD_PERSISTENCE_FAILED, 'Publication and record contentHash mismatch.');
      }

      if (publicationMap.has(publicationId) || recordMap.has(publicationId)) {
        throw internals.createCoreError(ERROR_CODES.DUPLICATE_ID, 'publicationId already exists: ' + publicationId + '.');
      }

      var usedVersions = versionsByCampaign.get(campaignId);
      if (!usedVersions) {
        usedVersions = new Set();
      }
      if (usedVersions.has(version)) {
        throw internals.createCoreError(ERROR_CODES.DUPLICATE_ID, 'version already exists for campaignId: ' + campaignId + ' v' + version + '.');
      }

      var storedPublication = internals.deepFreeze(internals.deepClone(publication));
      var storedRecord = internals.deepFreeze(internals.deepClone(record));

      publicationMap.set(publicationId, storedPublication);
      recordMap.set(publicationId, storedRecord);
      usedVersions.add(version);
      versionsByCampaign.set(campaignId, usedVersions);

      return internals.deepFreeze({
        publication: internals.deepClone(storedPublication),
        record: internals.deepClone(storedRecord)
      });
    }

    function getPublication(publicationId) {
      var key = String(publicationId || '').trim();
      if (!publicationMap.has(key)) return null;
      return internals.deepFreeze(internals.deepClone(publicationMap.get(key)));
    }

    function getRecord(publicationId) {
      var key = String(publicationId || '').trim();
      if (!recordMap.has(key)) return null;
      return internals.deepFreeze(internals.deepClone(recordMap.get(key)));
    }

    function listPublications(campaignId) {
      var key = String(campaignId || '').trim();
      var list = [];
      publicationMap.forEach(function(publication){
        if (publication.campaignId === key) list.push(internals.deepClone(publication));
      });
      list.sort(function(a, b){ return a.version - b.version; });
      return internals.deepFreeze(list);
    }

    function listRecords(campaignId) {
      var key = String(campaignId || '').trim();
      var list = [];
      recordMap.forEach(function(record){
        if (record.campaignId === key) list.push(internals.deepClone(record));
      });
      list.sort(function(a, b){ return a.version - b.version; });
      return internals.deepFreeze(list);
    }

    function snapshot() {
      var publications = [];
      var records = [];
      var versions = {};

      publicationMap.forEach(function(value){ publications.push(internals.deepClone(value)); });
      recordMap.forEach(function(value){ records.push(internals.deepClone(value)); });
      versionsByCampaign.forEach(function(set, campaignId){
        versions[campaignId] = Array.from(set.values()).sort(function(a, b){ return a - b; });
      });

      publications.sort(function(a, b){
        if (a.campaignId === b.campaignId) return a.version - b.version;
        return a.campaignId < b.campaignId ? -1 : 1;
      });

      records.sort(function(a, b){
        if (a.campaignId === b.campaignId) return a.version - b.version;
        return a.campaignId < b.campaignId ? -1 : 1;
      });

      return internals.deepFreeze({
        publications: publications,
        records: records,
        versionsByCampaign: versions
      });
    }

    return Object.freeze({
      commit: commit,
      getPublication: getPublication,
      getRecord: getRecord,
      listPublications: listPublications,
      listRecords: listRecords,
      getNextVersion: getNextVersion,
      snapshot: snapshot
    });
  }

  internals.createInMemoryPublicationStore = createInMemoryPublicationStore;
  window.CRIOS_PUBLICATION_CORE = core;
})();

;
/* ---- js/publication/publication-service.js ---- */
/* CRIOS Publication Core — publication service */
(function(){
  'use strict';

  var core = window.CRIOS_PUBLICATION_CORE || {};
  var internals = core.__internals;
  if (!internals || typeof internals.createInMemoryPublicationStore !== 'function') {
    throw new Error('CRIOS Publication Core: memory store must be loaded before service.');
  }

  var ERROR_CODES = internals.constants.errorCodes;
  var RECORD_STATUS = internals.constants.recordStatus;

  function defaultClock() {
    return new Date().toISOString();
  }

  function defaultPublicationIdFactory() {
    if (!window.crypto || typeof window.crypto.randomUUID !== 'function') {
      throw internals.createCoreError(ERROR_CODES.PUBLICATION_PERSISTENCE_FAILED, 'crypto.randomUUID is required for publicationIdFactory.');
    }
    return window.crypto.randomUUID();
  }

  function defaultReadDraftRevision(draft) {
    if (!draft || typeof draft !== 'object') return '';
    if (draft.draftRevision != null && String(draft.draftRevision).trim() !== '') {
      return String(draft.draftRevision).trim();
    }
    if (draft.version != null && String(draft.version).trim() !== '') {
      return String(draft.version).trim();
    }
    return '';
  }

  function createErrorPayload(code, message, metadata) {
    return internals.deepFreeze({
      code: code,
      message: String(message || code),
      metadata: metadata || null
    });
  }

  function createFailureResult(code, message, validation, metadata) {
    return internals.createPublicationResultModel({
      success: false,
      publication: null,
      record: null,
      validation: validation || null,
      error: createErrorPayload(code, message, metadata || null)
    });
  }

  function createPublicationService(options) {
    var serviceOptions = options && typeof options === 'object' ? options : {};

    var store = serviceOptions.store && typeof serviceOptions.store.commit === 'function'
      ? serviceOptions.store
      : internals.createInMemoryPublicationStore();

    var clock = typeof serviceOptions.clock === 'function' ? serviceOptions.clock : defaultClock;
    var publicationIdFactory = typeof serviceOptions.publicationIdFactory === 'function'
      ? serviceOptions.publicationIdFactory
      : defaultPublicationIdFactory;
    var digest = typeof serviceOptions.digest === 'function' ? serviceOptions.digest : null;
    var schemaVersion = typeof serviceOptions.schemaVersion === 'string' && serviceOptions.schemaVersion.trim()
      ? serviceOptions.schemaVersion.trim()
      : '2.0';
    var readDraftRevision = typeof serviceOptions.readDraftRevision === 'function'
      ? serviceOptions.readDraftRevision
      : defaultReadDraftRevision;

    async function publishCampaign(draft, callOptions) {
      var opts = callOptions && typeof callOptions === 'object' ? callOptions : {};
      var expectedDraftRevision = opts.expectedDraftRevision != null ? String(opts.expectedDraftRevision).trim() : '';

      var initialRevision = String(readDraftRevision(draft) || '').trim();
      if (expectedDraftRevision && initialRevision !== expectedDraftRevision) {
        return createFailureResult(
          ERROR_CODES.DRAFT_REVISION_CONFLICT,
          'Initial draftRevision does not match expectedDraftRevision.',
          null,
          { expectedDraftRevision: expectedDraftRevision, observedDraftRevision: initialRevision, phase: 'initial' }
        );
      }

      var candidateResult;
      try {
        candidateResult = internals.buildPublicationCandidate(draft, {
          campaignId: opts.campaignId,
          draftRevision: opts.draftRevision,
          schemaVersion: schemaVersion
        });
      } catch (error) {
        return createFailureResult(
          ERROR_CODES.VALIDATION_FAILED,
          'Failed to build publication candidate.',
          null,
          { message: String(error && error.message || error) }
        );
      }

      if (!candidateResult.ok || !candidateResult.candidate) {
        return createFailureResult(
          ERROR_CODES.VALIDATION_FAILED,
          'Draft validation failed.',
          candidateResult.validation,
          candidateResult.error || null
        );
      }

      var candidate = candidateResult.candidate;

      var canonicalContent;
      try {
        canonicalContent = internals.buildCanonicalContent(candidate);
      } catch (errorCanonical) {
        var codeCanonical = errorCanonical && errorCanonical.code ? errorCanonical.code : ERROR_CODES.CANONICALIZATION_FAILED;
        return createFailureResult(codeCanonical, errorCanonical && errorCanonical.message || 'Failed to build canonical content.', candidateResult.validation, null);
      }

      var contentHash;
      try {
        contentHash = await internals.calculateContentHash(canonicalContent, { digest: digest || undefined });
      } catch (errorHash) {
        var codeHash = errorHash && errorHash.code ? errorHash.code : ERROR_CODES.HASH_FAILED;
        return createFailureResult(codeHash, errorHash && errorHash.message || 'Failed to calculate content hash.', candidateResult.validation, null);
      }

      var lateRevision = String(readDraftRevision(draft) || '').trim();
      if (expectedDraftRevision && lateRevision !== expectedDraftRevision) {
        return createFailureResult(
          ERROR_CODES.DRAFT_REVISION_CONFLICT,
          'Draft revision changed after canonicalization/hash and before commit.',
          candidateResult.validation,
          { expectedDraftRevision: expectedDraftRevision, observedDraftRevision: lateRevision, phase: 'pre-commit' }
        );
      }

      var version;
      try {
        version = store.getNextVersion(candidate.campaignId);
      } catch (errorVersion) {
        return createFailureResult(
          ERROR_CODES.PUBLICATION_PERSISTENCE_FAILED,
          errorVersion && errorVersion.message || 'Failed to allocate next version.',
          candidateResult.validation,
          null
        );
      }

      var publicationId;
      try {
        publicationId = String(publicationIdFactory()).trim();
      } catch (errorIdFactory) {
        return createFailureResult(
          ERROR_CODES.PUBLICATION_PERSISTENCE_FAILED,
          errorIdFactory && errorIdFactory.message || 'Failed to create publicationId.',
          candidateResult.validation,
          null
        );
      }

      if (publicationId === '') {
        return createFailureResult(
          ERROR_CODES.PUBLICATION_PERSISTENCE_FAILED,
          'publicationIdFactory returned an empty id.',
          candidateResult.validation,
          null
        );
      }

      var publication = internals.createPublishedCampaignModel({
        campaignId: candidate.campaignId,
        publicationId: publicationId,
        version: version,
        schemaVersion: candidate.schemaVersion,
        contentHash: contentHash,
        content: candidate.content
      });

      var record = internals.createPublicationRecordModel({
        publicationId: publicationId,
        campaignId: candidate.campaignId,
        version: version,
        schemaVersion: candidate.schemaVersion,
        contentHash: contentHash,
        sourceDraftRevision: candidate.draftRevision,
        createdAt: clock(),
        status: RECORD_STATUS.PUBLISHED
      });

      try {
        store.commit(publication, record);
      } catch (errorCommit) {
        var codeCommit = errorCommit && errorCommit.code
          ? errorCommit.code
          : ERROR_CODES.PUBLICATION_PERSISTENCE_FAILED;
        return createFailureResult(
          codeCommit,
          errorCommit && errorCommit.message || 'Atomic commit failed.',
          candidateResult.validation,
          null
        );
      }

      return internals.createPublicationResultModel({
        success: true,
        publication: publication,
        record: record,
        validation: candidateResult.validation,
        error: null
      });
    }

    function getPublication(publicationId) {
      return store.getPublication(publicationId);
    }

    function getRecord(publicationId) {
      return store.getRecord(publicationId);
    }

    function listPublications(campaignId) {
      return store.listPublications(campaignId);
    }

    function listRecords(campaignId) {
      return store.listRecords(campaignId);
    }

    function snapshot() {
      return store.snapshot();
    }

    return Object.freeze({
      publishCampaign: publishCampaign,
      getPublication: getPublication,
      getRecord: getRecord,
      listPublications: listPublications,
      listRecords: listRecords,
      snapshot: snapshot
    });
  }

  internals.createPublicationService = createPublicationService;
  window.CRIOS_PUBLICATION_CORE = core;
})();

;
/* ---- js/publication/publication-api.js ---- */
/* CRIOS Publication Core — public API */
(function(){
  'use strict';

  var root = window.CRIOS_PUBLICATION_CORE || {};
  var internals = root.__internals;
  if (!internals || typeof internals.createPublicationService !== 'function') {
    throw new Error('CRIOS Publication Core: service must be loaded before API.');
  }

  function createValidationIssue(input) {
    return internals.createValidationIssueModel(input || {});
  }

  var api = {
    version: '1.0.0',
    constants: internals.constants,
    createValidationIssue: createValidationIssue,
    normalizeDraft: internals.normalizeDraft,
    validateDraft: internals.validateDraft,
    buildPublicationCandidate: internals.buildPublicationCandidate,
    buildCanonicalContent: internals.buildCanonicalContent,
    calculateContentHash: internals.calculateContentHash,
    createInMemoryPublicationStore: internals.createInMemoryPublicationStore,
    createPublicationService: internals.createPublicationService,
    isPublishedCampaign: internals.isPublishedCampaign,
    isPublicationResult: internals.isPublicationResult
  };

  window.CRIOS_PUBLICATION_CORE = Object.freeze(api);
})();

;
/* ---- js/publication/remote/remote-publication-contract.js ---- */
/* CRIOS Publication Remote - pure wire contract */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var PROTOCOL_VERSION = '1.0';
  var OPERATIONS = Object.freeze({
    PUBLISH: 'publishPublication',
    GET: 'getPublication'
  });
  var ERROR_CODES = Object.freeze({
    INVALID_REQUEST: 'INVALID_REQUEST',
    UNSUPPORTED_PROTOCOL: 'UNSUPPORTED_PROTOCOL',
    UNSUPPORTED_OPERATION: 'UNSUPPORTED_OPERATION',
    CONTENT_TOO_LARGE: 'CONTENT_TOO_LARGE',
    WRITE_UNAUTHORIZED: 'WRITE_UNAUTHORIZED',
    WRITE_CONFLICT: 'WRITE_CONFLICT',
    WRITE_RATE_LIMITED: 'WRITE_RATE_LIMITED',
    WRITE_CAPACITY_REACHED: 'WRITE_CAPACITY_REACHED',
    PUBLICATION_UNAVAILABLE: 'PUBLICATION_UNAVAILABLE',
    SERVER_VALIDATION_FAILED: 'SERVER_VALIDATION_FAILED',
    SERVER_HASH_MISMATCH: 'SERVER_HASH_MISMATCH',
    SERVER_ERROR: 'SERVER_ERROR',
    REMOTE_RESPONSE_INVALID: 'REMOTE_RESPONSE_INVALID',
    REMOTE_IDENTITY_MISMATCH: 'REMOTE_IDENTITY_MISMATCH'
  });
  var LIMITS = Object.freeze({
    MAX_CAMPAIGN_ID_LENGTH: 160,
    MAX_PUBLICATION_ID_LENGTH: 200,
    MAX_REQUEST_ID_LENGTH: 160,
    MAX_DRAFT_REVISION_LENGTH: 200,
    MAX_SCHEMA_VERSION_LENGTH: 40,
    MAX_CONTENT_BYTES: 524288
  });
  var CONSTANTS = Object.freeze({
    protocolVersion: PROTOCOL_VERSION,
    operations: OPERATIONS,
    errorCodes: ERROR_CODES,
    limits: LIMITS
  });

  var REQUEST_KEYS = ['protocolVersion', 'operation', 'requestId', 'payload'];
  var RESPONSE_KEYS = ['protocolVersion', 'operation', 'requestId', 'success', 'data', 'error'];
  var ERROR_KEYS = ['code', 'message', 'retryable'];
  var PUBLISH_REQUEST_KEYS = ['campaignId', 'draftRevision', 'schemaVersion', 'contentHash', 'content'];
  var GET_REQUEST_KEYS = ['campaignId', 'publicationId'];
  var PUBLICATION_KEYS = ['campaignId', 'publicationId', 'version', 'schemaVersion', 'contentHash', 'content'];
  var PUBLICATION_RECORD_KEYS = ['publicationId', 'campaignId', 'version', 'schemaVersion', 'contentHash', 'sourceDraftRevision', 'createdAt', 'status'];
  var ACTIVE_REFERENCE_KEYS = ['campaignId', 'publicationId', 'version', 'contentHash', 'activatedAt'];
  var PUBLISH_DATA_KEYS = ['publication', 'record'];
  var GET_DATA_KEYS = ['publication', 'activeReference'];
  var ISSUE_KEYS = ['code', 'message', 'path'];
  var PARSED_RESPONSE_KEYS = ['accepted', 'response', 'error'];
  var DANGEROUS_KEYS = Object.freeze({ '__proto__': true, prototype: true, constructor: true });

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    var prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function exactKeys(value, expected) {
    if (!isPlainObject(value)) return false;
    var actual = Object.keys(value).sort();
    var sorted = expected.slice().sort();
    return actual.length === sorted.length && actual.every(function(key, index){ return key === sorted[index]; });
  }

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ deepFreeze(value[key]); });
    return Object.freeze(value);
  }

  function cloneStrict(value, seen, path) {
    var type = typeof value;
    if (value === null || type === 'string' || type === 'boolean') return value;
    if (type === 'number') {
      if (!Number.isFinite(value)) throw new Error('Non-finite number at ' + path + '.');
      return value;
    }
    if (type !== 'object') throw new Error('Non-serializable value at ' + path + '.');
    if (seen.indexOf(value) >= 0) throw new Error('Circular value at ' + path + '.');
    if (!Array.isArray(value) && !isPlainObject(value)) throw new Error('Only plain objects and arrays are supported at ' + path + '.');

    seen.push(value);
    var output;
    if (Array.isArray(value)) {
      output = new Array(value.length);
      for (var index = 0; index < value.length; index += 1) {
        if (!Object.prototype.hasOwnProperty.call(value, index)) throw new Error('Sparse arrays are not supported at ' + path + '.');
        output[index] = cloneStrict(value[index], seen, path + '[' + index + ']');
      }
      var extraKeys = Object.keys(value).filter(function(key){ return !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length; });
      if (extraKeys.length) throw new Error('Array properties are not supported at ' + path + '.');
    } else {
      output = {};
      Object.keys(value).forEach(function(key){
        if (DANGEROUS_KEYS[key]) throw new Error('Dangerous key at ' + path + '.' + key + '.');
        var descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || typeof descriptor.get === 'function' || typeof descriptor.set === 'function') {
          throw new Error('Accessor property at ' + path + '.' + key + '.');
        }
        output[key] = cloneStrict(descriptor.value, seen, path + '.' + key);
      });
    }
    seen.pop();
    return output;
  }

  function frozenCopy(value) {
    return deepFreeze(cloneStrict(value, [], '$'));
  }

  function createIssue(code, message, path) {
    return deepFreeze({
      code: String(code || ERROR_CODES.INVALID_REQUEST),
      message: String(message || code || 'Contract validation failed.'),
      path: String(path || '$')
    });
  }

  function validation(issues) {
    var copy = issues.slice();
    return deepFreeze({ valid: copy.length === 0, issues: copy });
  }

  function normalizedString(value, maxLength) {
    if (typeof value !== 'string') return null;
    var normalized = value.trim();
    if (!normalized || normalized.length > maxLength) return null;
    if (/[\u0000-\u001F\u007F]/.test(normalized)) return null;
    return normalized;
  }

  function normalizedCampaignId(value) { return normalizedString(value, LIMITS.MAX_CAMPAIGN_ID_LENGTH); }
  function normalizedPublicationId(value) { return normalizedString(value, LIMITS.MAX_PUBLICATION_ID_LENGTH); }
  function normalizedRequestId(value) { return normalizedString(value, LIMITS.MAX_REQUEST_ID_LENGTH); }
  function normalizedDraftRevision(value) { return normalizedString(value, LIMITS.MAX_DRAFT_REVISION_LENGTH); }
  function normalizedSchemaVersion(value) { return normalizedString(value, LIMITS.MAX_SCHEMA_VERSION_LENGTH); }
  function validContentHash(value) { return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value); }
  function validPositiveVersion(value) { return Number.isSafeInteger(value) && value > 0; }
  function validIsoUtc(value) {
    if (typeof value !== 'string' || !value) return false;
    var timestamp = Date.parse(value);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
  }
  function operationKnown(value) {
    return value === OPERATIONS.PUBLISH || value === OPERATIONS.GET;
  }

  function errorCodeKnown(value) {
    return Object.keys(ERROR_CODES).some(function(key){ return ERROR_CODES[key] === value; });
  }

  function utf8ByteLength(text) {
    var value = String(text);
    var bytes = 0;
    for (var index = 0; index < value.length; index += 1) {
      var code = value.charCodeAt(index);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xD800 && code <= 0xDBFF && index + 1 < value.length) {
        var next = value.charCodeAt(index + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          bytes += 4;
          index += 1;
        } else bytes += 3;
      } else bytes += 3;
    }
    return bytes;
  }

  function measureJsonBytes(value) {
    var copy = cloneStrict(value, [], '$');
    var serialized = JSON.stringify(copy);
    if (typeof serialized !== 'string') throw new Error('Value cannot be serialized as JSON.');
    return utf8ByteLength(serialized);
  }

  function inspectContent(value, issues, path) {
    try {
      var copy = cloneStrict(value, [], path);
      if (!isPlainObject(copy)) {
        issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'content must be a plain object.', path));
        return;
      }
      var bytes = measureJsonBytes(copy);
      if (bytes > LIMITS.MAX_CONTENT_BYTES) {
        issues.push(createIssue(ERROR_CODES.CONTENT_TOO_LARGE, 'content exceeds the remote publication size limit.', path));
      }
    } catch (error) {
      issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, String(error && error.message || error), path));
    }
  }

  function validatePublishPayload(payload, issues) {
    if (!exactKeys(payload, PUBLISH_REQUEST_KEYS)) {
      issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'publishPublication payload shape is invalid.', '$.payload'));
      return;
    }
    if (normalizedCampaignId(payload.campaignId) !== payload.campaignId) issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'campaignId is invalid or not normalized.', '$.payload.campaignId'));
    if (normalizedDraftRevision(payload.draftRevision) !== payload.draftRevision) issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'draftRevision is invalid or not normalized.', '$.payload.draftRevision'));
    if (normalizedSchemaVersion(payload.schemaVersion) !== payload.schemaVersion) issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'schemaVersion is invalid or not normalized.', '$.payload.schemaVersion'));
    if (!validContentHash(payload.contentHash)) issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'contentHash must be 64 lowercase hexadecimal characters.', '$.payload.contentHash'));
    inspectContent(payload.content, issues, '$.payload.content');
  }

  function validateGetPayload(payload, issues) {
    if (!exactKeys(payload, GET_REQUEST_KEYS)) {
      issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'getPublication payload shape is invalid.', '$.payload'));
      return;
    }
    if (normalizedCampaignId(payload.campaignId) !== payload.campaignId) issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'campaignId is invalid or not normalized.', '$.payload.campaignId'));
    if (normalizedPublicationId(payload.publicationId) !== payload.publicationId) issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'publicationId is invalid or not normalized.', '$.payload.publicationId'));
  }

  function validateRequest(value) {
    var issues = [];
    if (!exactKeys(value, REQUEST_KEYS)) {
      return validation([createIssue(ERROR_CODES.INVALID_REQUEST, 'Remote request envelope shape is invalid.', '$')]);
    }
    if (value.protocolVersion !== PROTOCOL_VERSION) issues.push(createIssue(ERROR_CODES.UNSUPPORTED_PROTOCOL, 'Remote protocolVersion is unsupported.', '$.protocolVersion'));
    if (!operationKnown(value.operation)) issues.push(createIssue(ERROR_CODES.UNSUPPORTED_OPERATION, 'Remote operation is unsupported.', '$.operation'));
    if (normalizedRequestId(value.requestId) !== value.requestId) issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'requestId is invalid or not normalized.', '$.requestId'));
    if (!isPlainObject(value.payload)) {
      issues.push(createIssue(ERROR_CODES.INVALID_REQUEST, 'payload must be a plain object.', '$.payload'));
      return validation(issues);
    }
    if (value.operation === OPERATIONS.PUBLISH) validatePublishPayload(value.payload, issues);
    else if (value.operation === OPERATIONS.GET) validateGetPayload(value.payload, issues);
    return validation(issues);
  }

  function invalidBuilderInput(validationResult) {
    var first = validationResult.issues[0] || createIssue(ERROR_CODES.INVALID_REQUEST, 'Remote request is invalid.', '$');
    var error = new Error(first.message);
    error.code = first.code;
    error.path = first.path;
    return error;
  }

  function buildRequest(operation, requestId, payload) {
    var request = {
      protocolVersion: PROTOCOL_VERSION,
      operation: operation,
      requestId: String(requestId == null ? '' : requestId).trim(),
      payload: payload
    };
    var result = validateRequest(request);
    if (!result.valid) throw invalidBuilderInput(result);
    return frozenCopy(request);
  }

  function createPublishRequest(input, requestId) {
    var source = isPlainObject(input) ? input : {};
    return buildRequest(OPERATIONS.PUBLISH, requestId, {
      campaignId: String(source.campaignId == null ? '' : source.campaignId).trim(),
      draftRevision: String(source.draftRevision == null ? '' : source.draftRevision).trim(),
      schemaVersion: String(source.schemaVersion == null ? '' : source.schemaVersion).trim(),
      contentHash: String(source.contentHash == null ? '' : source.contentHash).trim(),
      content: source.content
    });
  }

  function createGetPublicationRequest(campaignId, publicationId, requestId) {
    return buildRequest(OPERATIONS.GET, requestId, {
      campaignId: String(campaignId == null ? '' : campaignId).trim(),
      publicationId: String(publicationId == null ? '' : publicationId).trim()
    });
  }

  function validPublication(value) {
    if (!exactKeys(value, PUBLICATION_KEYS)) return false;
    if (normalizedCampaignId(value.campaignId) !== value.campaignId || normalizedPublicationId(value.publicationId) !== value.publicationId) return false;
    if (!validPositiveVersion(value.version) || normalizedSchemaVersion(value.schemaVersion) !== value.schemaVersion || !validContentHash(value.contentHash)) return false;
    try {
      var copy = cloneStrict(value.content, [], '$.data.publication.content');
      return isPlainObject(copy) && measureJsonBytes(copy) <= LIMITS.MAX_CONTENT_BYTES;
    } catch (ignore) { return false; }
  }

  function validPublicationRecord(value) {
    return exactKeys(value, PUBLICATION_RECORD_KEYS) &&
      normalizedPublicationId(value.publicationId) === value.publicationId &&
      normalizedCampaignId(value.campaignId) === value.campaignId &&
      validPositiveVersion(value.version) &&
      normalizedSchemaVersion(value.schemaVersion) === value.schemaVersion &&
      validContentHash(value.contentHash) &&
      normalizedDraftRevision(value.sourceDraftRevision) === value.sourceDraftRevision &&
      validIsoUtc(value.createdAt) && value.status === 'PUBLISHED';
  }

  function validActiveReference(value) {
    return exactKeys(value, ACTIVE_REFERENCE_KEYS) &&
      normalizedCampaignId(value.campaignId) === value.campaignId &&
      normalizedPublicationId(value.publicationId) === value.publicationId &&
      validPositiveVersion(value.version) && validContentHash(value.contentHash) && validIsoUtc(value.activatedAt);
  }

  function validRemoteError(value) {
    return exactKeys(value, ERROR_KEYS) && errorCodeKnown(value.code) && typeof value.message === 'string' && value.message.trim() !== '' && typeof value.retryable === 'boolean';
  }

  function pushIdentityIssue(issues, message, path) {
    issues.push(createIssue(ERROR_CODES.REMOTE_IDENTITY_MISMATCH, message, path));
  }

  function validatePublishData(data, request, issues) {
    if (!exactKeys(data, PUBLISH_DATA_KEYS) || !validPublication(data.publication) || !validPublicationRecord(data.record)) {
      issues.push(createIssue(ERROR_CODES.REMOTE_RESPONSE_INVALID, 'publishPublication response data is invalid.', '$.data'));
      return;
    }
    var publication = data.publication;
    var record = data.record;
    if (record.publicationId !== publication.publicationId || record.campaignId !== publication.campaignId || record.version !== publication.version || record.schemaVersion !== publication.schemaVersion || record.contentHash !== publication.contentHash) {
      pushIdentityIssue(issues, 'PublicationRecord does not match PublishedCampaign.', '$.data.record');
    }
    if (request) {
      if (publication.campaignId !== request.payload.campaignId) pushIdentityIssue(issues, 'Published campaignId does not match request.', '$.data.publication.campaignId');
      if (publication.schemaVersion !== request.payload.schemaVersion) pushIdentityIssue(issues, 'Published schemaVersion does not match request.', '$.data.publication.schemaVersion');
      if (publication.contentHash !== request.payload.contentHash) pushIdentityIssue(issues, 'Published contentHash does not match request.', '$.data.publication.contentHash');
      if (record.sourceDraftRevision !== request.payload.draftRevision) pushIdentityIssue(issues, 'PublicationRecord sourceDraftRevision does not match request.', '$.data.record.sourceDraftRevision');
    }
  }

  function validateGetData(data, request, issues) {
    if (!exactKeys(data, GET_DATA_KEYS) || !validPublication(data.publication) || !validActiveReference(data.activeReference)) {
      issues.push(createIssue(ERROR_CODES.REMOTE_RESPONSE_INVALID, 'getPublication response data is invalid.', '$.data'));
      return;
    }
    var publication = data.publication;
    var reference = data.activeReference;
    if (reference.campaignId !== publication.campaignId || reference.publicationId !== publication.publicationId || reference.version !== publication.version || reference.contentHash !== publication.contentHash) {
      pushIdentityIssue(issues, 'Active reference does not match publication.', '$.data.activeReference');
    }
    if (request && (publication.campaignId !== request.payload.campaignId || publication.publicationId !== request.payload.publicationId)) {
      pushIdentityIssue(issues, 'Publication does not match getPublication request.', '$.data.publication');
    }
  }

  function validateResponse(value, request) {
    var issues = [];
    var expectedRequest = request == null ? null : request;
    if (expectedRequest) {
      var requestValidation = validateRequest(expectedRequest);
      if (!requestValidation.valid) return validation([createIssue(ERROR_CODES.INVALID_REQUEST, 'Expected request is invalid.', '$request')]);
    }
    if (!exactKeys(value, RESPONSE_KEYS)) return validation([createIssue(ERROR_CODES.REMOTE_RESPONSE_INVALID, 'Remote response envelope shape is invalid.', '$')]);
    if (value.protocolVersion !== PROTOCOL_VERSION) issues.push(createIssue(ERROR_CODES.UNSUPPORTED_PROTOCOL, 'Remote response protocolVersion is unsupported.', '$.protocolVersion'));
    if (!operationKnown(value.operation)) issues.push(createIssue(ERROR_CODES.UNSUPPORTED_OPERATION, 'Remote response operation is unsupported.', '$.operation'));
    if (normalizedRequestId(value.requestId) !== value.requestId) issues.push(createIssue(ERROR_CODES.REMOTE_RESPONSE_INVALID, 'Remote response requestId is invalid.', '$.requestId'));
    if (typeof value.success !== 'boolean') issues.push(createIssue(ERROR_CODES.REMOTE_RESPONSE_INVALID, 'Remote response success must be boolean.', '$.success'));
    if (expectedRequest) {
      if (value.operation !== expectedRequest.operation) pushIdentityIssue(issues, 'Response operation does not match request.', '$.operation');
      if (value.requestId !== expectedRequest.requestId) pushIdentityIssue(issues, 'Response requestId does not match request.', '$.requestId');
    }
    if (value.success === true) {
      if (value.error !== null || !isPlainObject(value.data)) {
        issues.push(createIssue(ERROR_CODES.REMOTE_RESPONSE_INVALID, 'Successful response requires data and null error.', '$'));
      } else if (value.operation === OPERATIONS.PUBLISH) validatePublishData(value.data, expectedRequest && expectedRequest.operation === OPERATIONS.PUBLISH ? expectedRequest : null, issues);
      else if (value.operation === OPERATIONS.GET) validateGetData(value.data, expectedRequest && expectedRequest.operation === OPERATIONS.GET ? expectedRequest : null, issues);
    } else if (value.success === false) {
      if (value.data !== null || !validRemoteError(value.error)) issues.push(createIssue(ERROR_CODES.REMOTE_RESPONSE_INVALID, 'Failed response requires null data and a valid error.', '$'));
    }
    return validation(issues);
  }

  function createLocalResponseError(code, message) {
    return deepFreeze({ code: code, message: String(message || code), retryable: false });
  }

  function parseResponse(value, request) {
    var result = validateResponse(value, request);
    if (!result.valid) {
      var first = result.issues[0];
      return deepFreeze({
        accepted: false,
        response: null,
        error: createLocalResponseError(first.code === ERROR_CODES.REMOTE_IDENTITY_MISMATCH ? ERROR_CODES.REMOTE_IDENTITY_MISMATCH : ERROR_CODES.REMOTE_RESPONSE_INVALID, first.message)
      });
    }
    return deepFreeze({ accepted: true, response: frozenCopy(value), error: null });
  }

  function isRequest(value) { return validateRequest(value).valid && Object.isFrozen(value); }
  function isResponse(value, request) { return validateResponse(value, request).valid && Object.isFrozen(value); }
  function isParsedResponse(value) {
    if (!exactKeys(value, PARSED_RESPONSE_KEYS) || !Object.isFrozen(value) || typeof value.accepted !== 'boolean') return false;
    if (value.accepted) return value.error === null && value.response !== null && isResponse(value.response);
    return value.response === null && validRemoteError(value.error) && (value.error.code === ERROR_CODES.REMOTE_RESPONSE_INVALID || value.error.code === ERROR_CODES.REMOTE_IDENTITY_MISMATCH);
  }

  window.CRIOS_REMOTE_PUBLICATION_CONTRACT = Object.freeze({
    version: VERSION,
    constants: CONSTANTS,
    createPublishRequest: createPublishRequest,
    createGetPublicationRequest: createGetPublicationRequest,
    validateRequest: validateRequest,
    validateResponse: validateResponse,
    parseResponse: parseResponse,
    isRequest: isRequest,
    isResponse: isResponse,
    isParsedResponse: isParsedResponse,
    measureJsonBytes: measureJsonBytes
  });
})();

;
/* ---- js/publication/remote/remote-publication-client.js ---- */
/* CRIOS Publication Remote - transport client */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var ERROR_CODES = Object.freeze({
    CLIENT_UNAVAILABLE: 'REMOTE_CLIENT_UNAVAILABLE',
    TRANSPORT_FAILED: 'REMOTE_TRANSPORT_FAILED',
    HTTP_ERROR: 'REMOTE_HTTP_ERROR',
    RESPONSE_PARSE_FAILED: 'REMOTE_RESPONSE_PARSE_FAILED'
  });

  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(clone);
    var copy = {};
    Object.keys(value).forEach(function(key){ copy[key] = clone(value[key]); });
    return copy;
  }

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  function frozen(value) {
    return freeze(clone(value));
  }

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function errorPayload(code, message, retryable, metadata) {
    return frozen({
      code: String(code || ERROR_CODES.TRANSPORT_FAILED),
      message: String(message || code || 'Remote publication transport failed.'),
      retryable: Boolean(retryable),
      metadata: metadata == null ? null : metadata
    });
  }

  function result(success, requestId, data, error) {
    return frozen({
      success: Boolean(success),
      requestId: String(requestId || ''),
      data: success ? data : null,
      error: success ? null : error
    });
  }

  function validEndpoint(value) {
    var endpoint = text(value);
    return endpoint && !/[\u0000-\u001F\u007F]/.test(endpoint) ? endpoint : '';
  }

  function defaultRequestIdFactory(operation) {
    var suffix = '';
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      suffix = window.crypto.randomUUID();
    } else {
      suffix = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    }
    return 'crios-' + String(operation || 'remote') + '-' + suffix;
  }

  function createClient(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var contract = opts.contract || window.CRIOS_REMOTE_PUBLICATION_CONTRACT || null;
    var endpoint = validEndpoint(opts.endpoint);
    var fetchImpl = typeof opts.fetchImpl === 'function'
      ? opts.fetchImpl
      : (typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
    var requestIdFactory = typeof opts.requestIdFactory === 'function'
      ? opts.requestIdFactory
      : defaultRequestIdFactory;
    var timeoutMs = Number.isFinite(Number(opts.timeoutMs)) && Number(opts.timeoutMs) > 0
      ? Math.floor(Number(opts.timeoutMs))
      : 30000;

    function available() {
      return Boolean(contract && endpoint && fetchImpl &&
        typeof contract.createPublishRequest === 'function' &&
        typeof contract.createGetPublicationRequest === 'function' &&
        typeof contract.parseResponse === 'function');
    }

    function createRequestId(operation, supplied) {
      var explicit = text(supplied);
      if (explicit) return explicit;
      var generated = text(requestIdFactory(operation));
      if (!generated) throw new Error('requestIdFactory returned an empty id.');
      return generated;
    }

    function clientUnavailable(requestId) {
      return result(false, requestId, null, errorPayload(
        ERROR_CODES.CLIENT_UNAVAILABLE,
        'Remote publication client is not configured.',
        false,
        null
      ));
    }

    async function fetchText(url, init) {
      var timer = null;
      var controller = null;
      var requestInit = Object.assign({}, init || {});

      if (typeof AbortController === 'function' && timeoutMs > 0) {
        controller = new AbortController();
        requestInit.signal = controller.signal;
        timer = setTimeout(function(){ controller.abort(); }, timeoutMs);
      }

      try {
        var response = await fetchImpl(url, requestInit);
        if (!response || typeof response.text !== 'function') {
          return { ok: false, status: 0, text: '', error: errorPayload(ERROR_CODES.TRANSPORT_FAILED, 'Remote fetch returned an invalid response object.', true, null) };
        }
        var body = await response.text();
        if (response.ok === false) {
          var status = Number(response.status || 0);
          return {
            ok: false,
            status: status,
            text: body,
            error: errorPayload(ERROR_CODES.HTTP_ERROR, 'Remote publication endpoint returned HTTP ' + status + '.', status === 0 || status === 408 || status === 429 || status >= 500, { status: status })
          };
        }
        return { ok: true, status: Number(response.status || 200), text: body, error: null };
      } catch (error) {
        var aborted = Boolean(error && (error.name === 'AbortError' || error.code === 'ABORT_ERR'));
        return {
          ok: false,
          status: 0,
          text: '',
          error: errorPayload(
            ERROR_CODES.TRANSPORT_FAILED,
            aborted ? 'Remote publication request timed out.' : String(error && error.message || error || 'Remote publication transport failed.'),
            true,
            { timeout: aborted }
          )
        };
      } finally {
        if (timer !== null) clearTimeout(timer);
      }
    }

    function parseBody(body, request, requestId) {
      var raw;
      try {
        raw = JSON.parse(String(body || ''));
      } catch (error) {
        return result(false, requestId, null, errorPayload(
          ERROR_CODES.RESPONSE_PARSE_FAILED,
          'Remote publication response is not valid JSON.',
          true,
          { message: String(error && error.message || error) }
        ));
      }

      var parsed = contract.parseResponse(raw, request);
      if (!parsed || parsed.accepted !== true || !parsed.response) {
        var rejected = parsed && parsed.error ? parsed.error : null;
        return result(false, requestId, null, errorPayload(
          rejected && rejected.code || ERROR_CODES.RESPONSE_PARSE_FAILED,
          rejected && rejected.message || 'Remote publication response failed contract validation.',
          false,
          null
        ));
      }

      if (!parsed.response.success) {
        return result(false, requestId, null, errorPayload(
          parsed.response.error.code,
          parsed.response.error.message,
          parsed.response.error.retryable,
          null
        ));
      }

      return result(true, requestId, parsed.response.data, null);
    }

    async function executeWrite(request) {
      var requestId = request && request.requestId ? request.requestId : '';
      if (!available()) return clientUnavailable(requestId);

      var transport = await fetchText(endpoint, {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ request: request })
      });

      if (!transport.ok) return result(false, requestId, null, transport.error);
      return parseBody(transport.text, request, requestId);
    }

    async function executeRead(request) {
      var requestId = request && request.requestId ? request.requestId : '';
      if (!available()) return clientUnavailable(requestId);

      var payload = request.payload || {};
      var separator = endpoint.indexOf('?') >= 0 ? '&' : '?';
      var url = endpoint + separator + [
        'accion=getPublication',
        'protocolVersion=' + encodeURIComponent(request.protocolVersion),
        'operation=' + encodeURIComponent(request.operation),
        'requestId=' + encodeURIComponent(request.requestId),
        'campaignId=' + encodeURIComponent(payload.campaignId || ''),
        'publicationId=' + encodeURIComponent(payload.publicationId || ''),
        '_=' + encodeURIComponent(String(Date.now()))
      ].join('&');

      var transport = await fetchText(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'follow'
      });

      if (!transport.ok) return result(false, requestId, null, transport.error);
      return parseBody(transport.text, request, requestId);
    }

    async function publishPublication(input, callOptions) {
      var optsCall = callOptions && typeof callOptions === 'object' ? callOptions : {};
      var requestId;
      try {
        requestId = createRequestId('publish', optsCall.requestId);
      } catch (error) {
        return result(false, '', null, errorPayload(ERROR_CODES.CLIENT_UNAVAILABLE, error.message, false, null));
      }
      if (!available()) return clientUnavailable(requestId);
      var request;
      try {
        request = contract.createPublishRequest(input, requestId);
      } catch (errorRequest) {
        return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null));
      }
      return executeWrite(request);
    }

    async function getPublication(campaignId, publicationId, callOptions) {
      var optsCall = callOptions && typeof callOptions === 'object' ? callOptions : {};
      var requestId;
      try {
        requestId = createRequestId('get', optsCall.requestId);
      } catch (error) {
        return result(false, '', null, errorPayload(ERROR_CODES.CLIENT_UNAVAILABLE, error.message, false, null));
      }
      if (!available()) return clientUnavailable(requestId);
      var request;
      try {
        request = contract.createGetPublicationRequest(campaignId, publicationId, requestId);
      } catch (errorRequest) {
        return result(false, requestId, null, errorPayload('INVALID_REQUEST', String(errorRequest && errorRequest.message || errorRequest), false, null));
      }
      return executeRead(request);
    }

    return Object.freeze({
      publishPublication: publishPublication,
      getPublication: getPublication
    });
  }

  window.CRIOS_REMOTE_PUBLICATION_CLIENT = Object.freeze({
    version: VERSION,
    errorCodes: ERROR_CODES,
    createClient: createClient
  });
})();

;
/* ---- js/publication/remote/remote-publication-deployment-config.js ---- */
/* CRIOS Publication Remote - deployment configuration bridge */
(function(){
  'use strict';

  var VERSION = '1.0.0';

  function text(value) {
    return value == null ? '' : String(value).trim();
  }

  function timeout(value) {
    var number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : 30000;
  }

  function getConfig() {
    return typeof CRIOS_CONFIG !== 'undefined' && CRIOS_CONFIG && typeof CRIOS_CONFIG === 'object'
      ? CRIOS_CONFIG
      : null;
  }

  function configure() {
    var config = getConfig();
    var endpoint = config ? text(config.publicationEndpoint) : '';
    if (!endpoint) {
      return Object.freeze({ configured: false, endpoint: '' });
    }

    var timeoutMs = timeout(config.publicationTimeoutMs);

    window.CRIOS_RUNTIME_REMOTE_PUBLICATION_CONFIG = Object.freeze({
      endpoint: endpoint,
      timeoutMs: timeoutMs
    });

    window.CRIOS_STUDIO_REMOTE_PUBLICATION_CONFIG = Object.freeze({
      endpoint: endpoint,
      timeoutMs: timeoutMs
    });

    return Object.freeze({ configured: true, endpoint: endpoint });
  }

  window.CRIOS_REMOTE_PUBLICATION_DEPLOYMENT_CONFIG = Object.freeze({
    version: VERSION,
    configure: configure
  });

  configure();
})();

;
/* ---- js/publication/activation/activation-model.js ---- */
/* CRIOS Publication Activation - model and primitives */
(function(){
  'use strict';

  var root = window.CRIOS_PUBLICATION_ACTIVATION_INTERNAL || {};
  root.internals = root.internals || {};
  var internals = root.internals;

  var ACTIONS = Object.freeze({
    ACTIVATE: 'ACTIVATE',
    DEACTIVATE: 'DEACTIVATE',
    ROLLBACK: 'ROLLBACK'
  });

  var ERROR_CODES = Object.freeze({
    INVALID_CAMPAIGN_ID: 'INVALID_CAMPAIGN_ID',
    INVALID_PUBLICATION_ID: 'INVALID_PUBLICATION_ID',
    PUBLICATION_NOT_FOUND: 'PUBLICATION_NOT_FOUND',
    CAMPAIGN_MISMATCH: 'CAMPAIGN_MISMATCH',
    CONTENT_HASH_MISMATCH: 'CONTENT_HASH_MISMATCH',
    VERSION_MISMATCH: 'VERSION_MISMATCH',
    NO_ACTIVE_PUBLICATION: 'NO_ACTIVE_PUBLICATION',
    ROLLBACK_TARGET_INVALID: 'ROLLBACK_TARGET_INVALID',
    ACTIVATION_CONFLICT: 'ACTIVATION_CONFLICT',
    ACTIVATION_STORE_FAILED: 'ACTIVATION_STORE_FAILED',
    ACTIVATION_ID_FAILED: 'ACTIVATION_ID_FAILED',
    RESOLUTION_FAILED: 'RESOLUTION_FAILED'
  });

  var CONSTANTS = Object.freeze({
    actions: ACTIONS,
    errorCodes: ERROR_CODES
  });

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    var proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function cloneStrict(value, seen, path) {
    var kind = typeof value;
    if (value === null) return null;
    if (kind === 'string' || kind === 'boolean') return value;
    if (kind === 'number') {
      if (!Number.isFinite(value)) throw new Error('Non-finite number at ' + path + '.');
      return value;
    }
    if (kind === 'undefined' || kind === 'function' || kind === 'symbol' || kind === 'bigint') {
      throw new Error('Unsupported value at ' + path + '.');
    }
    if (seen.has(value)) throw new Error('Circular reference at ' + path + '.');
    seen.add(value);

    if (Array.isArray(value)) {
      var arrayCopy = new Array(value.length);
      for (var i = 0; i < value.length; i += 1) {
        arrayCopy[i] = cloneStrict(value[i], seen, path + '[' + i + ']');
      }
      seen.delete(value);
      return arrayCopy;
    }

    if (!isPlainObject(value)) throw new Error('Only plain objects are supported at ' + path + '.');
    var objectCopy = {};
    var keys = Object.keys(value);
    for (var j = 0; j < keys.length; j += 1) {
      objectCopy[keys[j]] = cloneStrict(value[keys[j]], seen, path + '.' + keys[j]);
    }
    seen.delete(value);
    return objectCopy;
  }

  function deepClone(value) {
    return cloneStrict(value, new Set(), '$');
  }

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
    return Object.freeze(value);
  }

  function frozenCopy(value) {
    if (value == null) return value;
    return deepFreeze(deepClone(value));
  }

  function exactKeys(value, expected) {
    if (!isPlainObject(value)) return false;
    var keys = Object.keys(value).sort();
    var sortedExpected = expected.slice().sort();
    if (keys.length !== sortedExpected.length) return false;
    for (var i = 0; i < keys.length; i += 1) {
      if (keys[i] !== sortedExpected[i]) return false;
    }
    return true;
  }

  function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim() !== '';
  }

  function isNullablePublicationId(value) {
    return value === null || isNonEmptyString(value);
  }

  function isActivePublicationReference(value) {
    if (!exactKeys(value, ['campaignId', 'publicationId', 'version', 'contentHash', 'activatedAt'])) return false;
    return isNonEmptyString(value.campaignId) &&
      isNonEmptyString(value.publicationId) &&
      Number.isInteger(value.version) && value.version > 0 &&
      isNonEmptyString(value.contentHash) &&
      isNonEmptyString(value.activatedAt);
  }

  function isActivationRecord(value) {
    if (!exactKeys(value, ['activationId', 'action', 'campaignId', 'previousPublicationId', 'nextPublicationId', 'occurredAt'])) return false;
    return isNonEmptyString(value.activationId) &&
      Object.prototype.hasOwnProperty.call(ACTIONS, value.action) &&
      isNonEmptyString(value.campaignId) &&
      isNullablePublicationId(value.previousPublicationId) &&
      isNullablePublicationId(value.nextPublicationId) &&
      isNonEmptyString(value.occurredAt);
  }

  function isActivationResult(value) {
    if (!exactKeys(value, ['success', 'changed', 'reference', 'publication', 'record', 'error'])) return false;
    if (typeof value.success !== 'boolean' || typeof value.changed !== 'boolean') return false;
    if (value.reference !== null && !isActivePublicationReference(value.reference)) return false;
    if (value.record !== null && !isActivationRecord(value.record)) return false;
    if (value.success) {
      if (value.error !== null) return false;
      return value.changed ? value.record !== null : value.record === null;
    }
    return value.changed === false && value.record === null && value.error !== null;
  }

  function createActivePublicationReference(input) {
    var source = isPlainObject(input) ? input : {};
    return deepFreeze({
      campaignId: String(source.campaignId || '').trim(),
      publicationId: String(source.publicationId || '').trim(),
      version: Number(source.version),
      contentHash: String(source.contentHash || '').trim(),
      activatedAt: String(source.activatedAt || '').trim()
    });
  }

  function createActivationRecord(input) {
    var source = isPlainObject(input) ? input : {};
    return deepFreeze({
      activationId: String(source.activationId || '').trim(),
      action: String(source.action || ''),
      campaignId: String(source.campaignId || '').trim(),
      previousPublicationId: source.previousPublicationId == null ? null : String(source.previousPublicationId).trim(),
      nextPublicationId: source.nextPublicationId == null ? null : String(source.nextPublicationId).trim(),
      occurredAt: String(source.occurredAt || '').trim()
    });
  }

  function createActivationResult(input) {
    var source = isPlainObject(input) ? input : {};
    return deepFreeze({
      success: Boolean(source.success),
      changed: Boolean(source.changed),
      reference: source.reference == null ? null : deepClone(source.reference),
      publication: source.publication == null ? null : deepClone(source.publication),
      record: source.record == null ? null : deepClone(source.record),
      error: source.error == null ? null : deepClone(source.error)
    });
  }

  function createError(code, message, metadata) {
    var error = new Error(String(message || code));
    error.code = code;
    error.metadata = metadata == null ? null : frozenCopy(metadata);
    return error;
  }

  function createErrorPayload(code, message, metadata) {
    return deepFreeze({
      code: String(code),
      message: String(message || code),
      metadata: metadata == null ? null : deepClone(metadata)
    });
  }

  internals.constants = CONSTANTS;
  internals.deepClone = deepClone;
  internals.deepFreeze = deepFreeze;
  internals.frozenCopy = frozenCopy;
  internals.createError = createError;
  internals.createErrorPayload = createErrorPayload;
  internals.createActivePublicationReference = createActivePublicationReference;
  internals.createActivationRecord = createActivationRecord;
  internals.createActivationResult = createActivationResult;
  internals.isActivePublicationReference = isActivePublicationReference;
  internals.isActivationRecord = isActivationRecord;
  internals.isActivationResult = isActivationResult;

  window.CRIOS_PUBLICATION_ACTIVATION_INTERNAL = root;
})();

;
/* ---- js/publication/activation/activation-store.js ---- */
/* CRIOS Publication Activation - in-memory store */
(function(){
  'use strict';

  var root = window.CRIOS_PUBLICATION_ACTIVATION_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.createActivePublicationReference !== 'function') {
    throw new Error('CRIOS Publication Activation: model must be loaded before store.');
  }

  var ERROR_CODES = internals.constants.errorCodes;

  function currentPublicationId(activeByCampaign, campaignId) {
    var current = activeByCampaign.get(campaignId);
    return current ? current.publicationId : null;
  }

  function createInMemoryActivationStore() {
    var activeByCampaign = new Map();
    var historyByCampaign = new Map();
    var usedActivationIds = new Set();

    function commit(reference, record, options) {
      var opts = options && typeof options === 'object' ? options : {};
      if (reference !== null && !internals.isActivePublicationReference(reference)) {
        throw internals.createError(ERROR_CODES.ACTIVATION_STORE_FAILED, 'Invalid final active publication reference.');
      }
      if (!internals.isActivationRecord(record)) {
        throw internals.createError(ERROR_CODES.ACTIVATION_STORE_FAILED, 'Invalid activation record.');
      }

      var campaignId = record.campaignId;
      if (reference !== null && reference.campaignId !== campaignId) {
        throw internals.createError(ERROR_CODES.ACTIVATION_STORE_FAILED, 'Reference and record campaignId mismatch.');
      }
      if (record.action === internals.constants.actions.DEACTIVATE && reference !== null) {
        throw internals.createError(ERROR_CODES.ACTIVATION_STORE_FAILED, 'Deactivation final reference must be null.');
      }
      if (record.action === internals.constants.actions.DEACTIVATE && record.nextPublicationId !== null) {
        throw internals.createError(ERROR_CODES.ACTIVATION_STORE_FAILED, 'Deactivation nextPublicationId must be null.');
      }
      if (reference !== null && record.nextPublicationId !== reference.publicationId) {
        throw internals.createError(ERROR_CODES.ACTIVATION_STORE_FAILED, 'Reference and record nextPublicationId mismatch.');
      }

      var currentId = currentPublicationId(activeByCampaign, campaignId);
      if (record.previousPublicationId !== currentId) {
        throw internals.createError(ERROR_CODES.ACTIVATION_CONFLICT, 'Activation record does not match current state.', {
          expected: record.previousPublicationId,
          observed: currentId
        });
      }
      if (Object.prototype.hasOwnProperty.call(opts, 'expectedActivePublicationId')) {
        var expectedId = opts.expectedActivePublicationId == null ? null : String(opts.expectedActivePublicationId).trim();
        if (expectedId !== currentId) {
          throw internals.createError(ERROR_CODES.ACTIVATION_CONFLICT, 'Active publication changed before commit.', {
            expected: expectedId,
            observed: currentId
          });
        }
      }
      if (usedActivationIds.has(record.activationId)) {
        throw internals.createError(ERROR_CODES.ACTIVATION_ID_FAILED, 'activationId is already in use.');
      }

      var storedReference = reference === null ? null : internals.frozenCopy(reference);
      var storedRecord = internals.frozenCopy(record);
      var previousHistory = historyByCampaign.get(campaignId) || [];
      var nextHistory = previousHistory.slice();
      nextHistory.push(storedRecord);

      if (storedReference === null) activeByCampaign.delete(campaignId);
      else activeByCampaign.set(campaignId, storedReference);
      historyByCampaign.set(campaignId, nextHistory);
      usedActivationIds.add(storedRecord.activationId);

      return internals.deepFreeze({
        reference: storedReference === null ? null : internals.deepClone(storedReference),
        record: internals.deepClone(storedRecord)
      });
    }

    function getActiveReference(campaignId) {
      var key = String(campaignId || '').trim();
      var reference = activeByCampaign.get(key);
      return reference ? internals.frozenCopy(reference) : null;
    }

    function listHistory(campaignId) {
      var key = String(campaignId || '').trim();
      return internals.frozenCopy(historyByCampaign.get(key) || []);
    }

    function snapshot() {
      var activeReferences = [];
      var history = [];
      activeByCampaign.forEach(function(reference){ activeReferences.push(internals.deepClone(reference)); });
      historyByCampaign.forEach(function(records){
        for (var i = 0; i < records.length; i += 1) history.push(internals.deepClone(records[i]));
      });
      activeReferences.sort(function(a, b){ return a.campaignId < b.campaignId ? -1 : a.campaignId > b.campaignId ? 1 : 0; });
      history.sort(function(a, b){ return a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0; });
      return internals.deepFreeze({ activeReferences: activeReferences, history: history });
    }

    return Object.freeze({
      commit: commit,
      getActiveReference: getActiveReference,
      listHistory: listHistory,
      snapshot: snapshot
    });
  }

  internals.createInMemoryActivationStore = createInMemoryActivationStore;
})();

;
/* ---- js/publication/activation/activation-service.js ---- */
/* CRIOS Publication Activation - service */
(function(){
  'use strict';

  var root = window.CRIOS_PUBLICATION_ACTIVATION_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.createInMemoryActivationStore !== 'function') {
    throw new Error('CRIOS Publication Activation: store must be loaded before service.');
  }

  var ACTIONS = internals.constants.actions;
  var ERROR_CODES = internals.constants.errorCodes;

  function defaultClock() {
    return new Date().toISOString();
  }

  function createDefaultActivationIdFactory() {
    var sequence = 0;
    return function(){
      sequence += 1;
      return 'activation-' + sequence;
    };
  }

  function failure(code, message, metadata, reference) {
    return internals.createActivationResult({
      success: false,
      changed: false,
      reference: reference || null,
      publication: null,
      record: null,
      error: internals.createErrorPayload(code, message, metadata || null)
    });
  }

  function createActivationService(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var publicationReader = typeof opts.publicationReader === 'function' ? opts.publicationReader : function(){ return null; };
    var publicationLister = typeof opts.publicationLister === 'function' ? opts.publicationLister : function(){ return []; };
    var canonicalizer = typeof opts.canonicalizer === 'function' ? opts.canonicalizer : null;
    var hashCalculator = typeof opts.hashCalculator === 'function' ? opts.hashCalculator : null;
    var activationStore = opts.activationStore && typeof opts.activationStore.commit === 'function'
      ? opts.activationStore
      : internals.createInMemoryActivationStore();
    var clock = typeof opts.clock === 'function' ? opts.clock : defaultClock;
    var activationIdFactory = typeof opts.activationIdFactory === 'function'
      ? opts.activationIdFactory
      : createDefaultActivationIdFactory();

    function validCampaignId(campaignId) {
      return typeof campaignId === 'string' && campaignId.trim() !== '';
    }

    function validPublicationId(publicationId) {
      return typeof publicationId === 'string' && publicationId.trim() !== '';
    }

    function expectedFrom(callOptions) {
      if (!callOptions || !Object.prototype.hasOwnProperty.call(callOptions, 'expectedActivePublicationId')) {
        return { supplied: false, value: null };
      }
      return {
        supplied: true,
        value: callOptions.expectedActivePublicationId == null ? null : String(callOptions.expectedActivePublicationId).trim()
      };
    }

    function conflictIfNeeded(expected, reference) {
      var observed = reference ? reference.publicationId : null;
      if (expected.supplied && expected.value !== observed) {
        return failure(ERROR_CODES.ACTIVATION_CONFLICT, 'Active publication does not match expectedActivePublicationId.', {
          expected: expected.value,
          observed: observed
        }, reference);
      }
      return null;
    }

    async function verifyPublication(campaignId, publicationId) {
      var publication;
      try {
        publication = publicationReader(publicationId);
        if (publication && typeof publication.then === 'function') publication = await publication;
      } catch (readError) {
        return { error: failure(ERROR_CODES.RESOLUTION_FAILED, 'Failed to read publication.', { message: String(readError && readError.message || readError) }) };
      }
      if (!publication) return { error: failure(ERROR_CODES.PUBLICATION_NOT_FOUND, 'Publication was not found.') };
      if (publication.campaignId !== campaignId) {
        return { error: failure(ERROR_CODES.CAMPAIGN_MISMATCH, 'Publication belongs to a different campaign.') };
      }
      if (!Number.isInteger(publication.version) || publication.version <= 0) {
        return { error: failure(ERROR_CODES.VERSION_MISMATCH, 'Publication version is invalid.') };
      }
      if (!canonicalizer || !hashCalculator) {
        return { error: failure(ERROR_CODES.RESOLUTION_FAILED, 'Canonicalizer and hash calculator are required.') };
      }
      try {
        var canonicalContent = canonicalizer(publication);
        var calculatedHash = await hashCalculator(canonicalContent);
        if (String(calculatedHash) !== String(publication.contentHash)) {
          return { error: failure(ERROR_CODES.CONTENT_HASH_MISMATCH, 'Publication contentHash verification failed.') };
        }
      } catch (verificationError) {
        return { error: failure(ERROR_CODES.RESOLUTION_FAILED, 'Publication verification failed.', {
          message: String(verificationError && verificationError.message || verificationError)
        }) };
      }
      return { publication: internals.frozenCopy(publication) };
    }

    function createRecord(action, campaignId, previousPublicationId, nextPublicationId) {
      var activationId;
      try {
        activationId = String(activationIdFactory() || '').trim();
      } catch (idError) {
        throw internals.createError(ERROR_CODES.ACTIVATION_ID_FAILED, 'activationIdFactory failed.', {
          message: String(idError && idError.message || idError)
        });
      }
      if (!activationId) throw internals.createError(ERROR_CODES.ACTIVATION_ID_FAILED, 'activationIdFactory returned an empty id.');
      return internals.createActivationRecord({
        activationId: activationId,
        action: action,
        campaignId: campaignId,
        previousPublicationId: previousPublicationId,
        nextPublicationId: nextPublicationId,
        occurredAt: String(clock() || '').trim()
      });
    }

    function commitResult(reference, publication, record, expected) {
      try {
        activationStore.commit(reference, record, expected.supplied ? { expectedActivePublicationId: expected.value } : {});
      } catch (commitError) {
        var code = commitError && commitError.code ? commitError.code : ERROR_CODES.ACTIVATION_STORE_FAILED;
        return failure(code, commitError && commitError.message || 'Activation store commit failed.', commitError && commitError.metadata || null, activationStore.getActiveReference(record.campaignId));
      }
      return internals.createActivationResult({
        success: true,
        changed: true,
        reference: reference,
        publication: publication,
        record: record,
        error: null
      });
    }

    async function activatePublication(campaignId, publicationId, callOptions) {
      if (!validCampaignId(campaignId)) return failure(ERROR_CODES.INVALID_CAMPAIGN_ID, 'campaignId is required.');
      if (!validPublicationId(publicationId)) return failure(ERROR_CODES.INVALID_PUBLICATION_ID, 'publicationId is required.');
      var campaignKey = campaignId.trim();
      var publicationKey = publicationId.trim();
      var verified = await verifyPublication(campaignKey, publicationKey);
      if (verified.error) return verified.error;

      var current = activationStore.getActiveReference(campaignKey);
      var expected = expectedFrom(callOptions);
      var conflict = conflictIfNeeded(expected, current);
      if (conflict) return conflict;
      if (current && current.publicationId === publicationKey) {
        return internals.createActivationResult({ success: true, changed: false, reference: current, publication: verified.publication, record: null, error: null });
      }

      var timestamp = String(clock() || '').trim();
      var reference = internals.createActivePublicationReference({
        campaignId: campaignKey,
        publicationId: publicationKey,
        version: verified.publication.version,
        contentHash: verified.publication.contentHash,
        activatedAt: timestamp
      });
      var record;
      try {
        record = createRecord(ACTIONS.ACTIVATE, campaignKey, current ? current.publicationId : null, publicationKey);
      } catch (recordError) {
        return failure(recordError.code || ERROR_CODES.ACTIVATION_ID_FAILED, recordError.message, recordError.metadata || null, current);
      }
      return commitResult(reference, verified.publication, record, expected);
    }

    function deactivatePublication(campaignId, callOptions) {
      if (!validCampaignId(campaignId)) return failure(ERROR_CODES.INVALID_CAMPAIGN_ID, 'campaignId is required.');
      var campaignKey = campaignId.trim();
      var current = activationStore.getActiveReference(campaignKey);
      var expected = expectedFrom(callOptions);
      var conflict = conflictIfNeeded(expected, current);
      if (conflict) return conflict;
      if (!current) {
        return internals.createActivationResult({ success: true, changed: false, reference: null, publication: null, record: null, error: null });
      }
      var record;
      try {
        record = createRecord(ACTIONS.DEACTIVATE, campaignKey, current.publicationId, null);
      } catch (recordError) {
        return failure(recordError.code || ERROR_CODES.ACTIVATION_ID_FAILED, recordError.message, recordError.metadata || null, current);
      }
      return commitResult(null, null, record, expected);
    }

    async function rollbackPublication(campaignId, targetPublicationId, callOptions) {
      if (!validCampaignId(campaignId)) return failure(ERROR_CODES.INVALID_CAMPAIGN_ID, 'campaignId is required.');
      if (!validPublicationId(targetPublicationId)) return failure(ERROR_CODES.INVALID_PUBLICATION_ID, 'targetPublicationId is required.');
      var campaignKey = campaignId.trim();
      var targetKey = targetPublicationId.trim();
      var current = activationStore.getActiveReference(campaignKey);
      if (!current) return failure(ERROR_CODES.NO_ACTIVE_PUBLICATION, 'No active publication exists for rollback.');
      var expected = expectedFrom(callOptions);
      var conflict = conflictIfNeeded(expected, current);
      if (conflict) return conflict;

      var verified = await verifyPublication(campaignKey, targetKey);
      if (verified.error) return verified.error;
      if (targetKey === current.publicationId || verified.publication.version >= current.version) {
        return failure(ERROR_CODES.ROLLBACK_TARGET_INVALID, 'Rollback target must be an older publication.', null, current);
      }
      var history = activationStore.listHistory(campaignKey);
      var previouslyActive = history.some(function(record){ return record.nextPublicationId === targetKey; });
      if (!previouslyActive) {
        return failure(ERROR_CODES.ROLLBACK_TARGET_INVALID, 'Rollback target was never active.', null, current);
      }

      var reference = internals.createActivePublicationReference({
        campaignId: campaignKey,
        publicationId: targetKey,
        version: verified.publication.version,
        contentHash: verified.publication.contentHash,
        activatedAt: String(clock() || '').trim()
      });
      var record;
      try {
        record = createRecord(ACTIONS.ROLLBACK, campaignKey, current.publicationId, targetKey);
      } catch (recordError) {
        return failure(recordError.code || ERROR_CODES.ACTIVATION_ID_FAILED, recordError.message, recordError.metadata || null, current);
      }
      return commitResult(reference, verified.publication, record, expected);
    }

    function getActiveReference(campaignId) {
      if (!validCampaignId(campaignId)) return null;
      return activationStore.getActiveReference(campaignId.trim());
    }

    async function resolveActivePublication(campaignId) {
      if (!validCampaignId(campaignId)) return failure(ERROR_CODES.INVALID_CAMPAIGN_ID, 'campaignId is required.');
      var campaignKey = campaignId.trim();
      var reference = activationStore.getActiveReference(campaignKey);
      if (!reference) return failure(ERROR_CODES.NO_ACTIVE_PUBLICATION, 'No active publication exists.');
      var verified = await verifyPublication(campaignKey, reference.publicationId);
      if (verified.error) return verified.error;
      if (verified.publication.version !== reference.version) {
        return failure(ERROR_CODES.VERSION_MISMATCH, 'Active reference version does not match publication.', null, reference);
      }
      if (verified.publication.contentHash !== reference.contentHash) {
        return failure(ERROR_CODES.CONTENT_HASH_MISMATCH, 'Active reference contentHash does not match publication.', null, reference);
      }
      return internals.createActivationResult({
        success: true,
        changed: false,
        reference: reference,
        publication: verified.publication,
        record: null,
        error: null
      });
    }

    function listHistory(campaignId) {
      if (!validCampaignId(campaignId)) return Object.freeze([]);
      return activationStore.listHistory(campaignId.trim());
    }

    function snapshot() {
      var storeSnapshot = activationStore.snapshot();
      var publicationsByCampaign = {};
      for (var i = 0; i < storeSnapshot.activeReferences.length; i += 1) {
        var campaignId = storeSnapshot.activeReferences[i].campaignId;
        try {
          publicationsByCampaign[campaignId] = internals.frozenCopy(publicationLister(campaignId) || []);
        } catch (ignore) {
          publicationsByCampaign[campaignId] = Object.freeze([]);
        }
      }
      return internals.deepFreeze({ activation: internals.deepClone(storeSnapshot), publicationsByCampaign: publicationsByCampaign });
    }

    return Object.freeze({
      activatePublication: activatePublication,
      deactivatePublication: deactivatePublication,
      rollbackPublication: rollbackPublication,
      getActiveReference: getActiveReference,
      resolveActivePublication: resolveActivePublication,
      listHistory: listHistory,
      snapshot: snapshot
    });
  }

  internals.createActivationService = createActivationService;
})();

;
/* ---- js/publication/activation/activation-api.js ---- */
/* CRIOS Publication Activation - public API */
(function(){
  'use strict';

  var root = window.CRIOS_PUBLICATION_ACTIVATION_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.createActivationService !== 'function') {
    throw new Error('CRIOS Publication Activation: service must be loaded before API.');
  }

  var api = internals.deepFreeze({
    version: '1.0.0',
    constants: internals.constants,
    createInMemoryActivationStore: internals.createInMemoryActivationStore,
    createActivationService: internals.createActivationService,
    isActivePublicationReference: internals.isActivePublicationReference,
    isActivationResult: internals.isActivationResult
  });

  window.CRIOS_PUBLICATION_ACTIVATION = api;
  try { delete window.CRIOS_PUBLICATION_ACTIVATION_INTERNAL; } catch (ignore) {}
})();

;
/* ---- js/publication/persistence/persistence-model.js ---- */
/* CRIOS Publication Persistence - model and validation */
(function(){
  'use strict';

  var root = window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL || {};
  root.internals = root.internals || {};
  var internals = root.internals;

  var STATUS = Object.freeze({
    READY: 'READY', EMPTY: 'EMPTY', DEGRADED: 'DEGRADED', CORRUPTED: 'CORRUPTED',
    UNAVAILABLE: 'UNAVAILABLE', UNSUPPORTED_SCHEMA: 'UNSUPPORTED_SCHEMA'
  });
  var ERROR_CODES = Object.freeze({
    PERSISTENCE_UNAVAILABLE: 'PERSISTENCE_UNAVAILABLE',
    PERSISTENCE_READ_FAILED: 'PERSISTENCE_READ_FAILED',
    PERSISTENCE_WRITE_FAILED: 'PERSISTENCE_WRITE_FAILED',
    PERSISTENCE_CLEAR_FAILED: 'PERSISTENCE_CLEAR_FAILED',
    PERSISTENCE_CORRUPTED: 'PERSISTENCE_CORRUPTED',
    PERSISTENCE_SCHEMA_UNSUPPORTED: 'PERSISTENCE_SCHEMA_UNSUPPORTED',
    PERSISTENCE_CONFLICT: 'PERSISTENCE_CONFLICT',
    PERSISTENCE_QUOTA_EXCEEDED: 'PERSISTENCE_QUOTA_EXCEEDED',
    PERSISTENCE_SIZE_EXCEEDED: 'PERSISTENCE_SIZE_EXCEEDED',
    PERSISTENCE_INCONSISTENT: 'PERSISTENCE_INCONSISTENT',
    PERSISTENCE_VERIFICATION_FAILED: 'PERSISTENCE_VERIFICATION_FAILED'
  });
  var CONSTANTS = Object.freeze({
    STORAGE_KEY: 'crios.publication.persistence.v1',
    SCHEMA_VERSION: 1,
    MAX_BYTES: 3500000,
    status: STATUS,
    errorCodes: ERROR_CODES
  });

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    var proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function cloneStrict(value, seen, path) {
    var type = typeof value;
    if (value === null || type === 'string' || type === 'boolean') return value;
    if (type === 'number') {
      if (!Number.isFinite(value)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Non-finite number at ' + path + '.');
      return value;
    }
    if (type === 'undefined' || type === 'function' || type === 'symbol' || type === 'bigint') {
      throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Unsupported value at ' + path + '.');
    }
    if (value && typeof value.nodeType === 'number') {
      throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'DOM values are not persistable.');
    }
    if (seen.has(value)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Circular value at ' + path + '.');
    seen.add(value);
    if (Array.isArray(value)) {
      var arrayCopy = value.map(function(item, index){ return cloneStrict(item, seen, path + '[' + index + ']'); });
      seen.delete(value);
      return arrayCopy;
    }
    if (!isPlainObject(value)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Only plain objects are persistable.');
    var copy = {};
    Object.keys(value).forEach(function(key){ copy[key] = cloneStrict(value[key], seen, path + '.' + key); });
    seen.delete(value);
    return copy;
  }

  function deepClone(value) { return cloneStrict(value, new Set(), '$'); }
  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ deepFreeze(value[key]); });
    return Object.freeze(value);
  }
  function frozenCopy(value) { return value == null ? value : deepFreeze(deepClone(value)); }
  function createError(code, message, metadata) {
    var error = new Error(String(message || code));
    error.code = code;
    error.metadata = metadata == null ? null : frozenCopy(metadata);
    return error;
  }
  function errorPayload(error) {
    return deepFreeze({
      code: String(error && error.code || ERROR_CODES.PERSISTENCE_INCONSISTENT),
      message: String(error && error.message || 'Persistence error.'),
      metadata: error && error.metadata ? deepClone(error.metadata) : null
    });
  }
  function emptyDocument(schemaVersion) {
    return deepFreeze({
      schemaVersion: Number(schemaVersion), stateRevision: 0, updatedAt: null,
      publications: [], publicationRecords: [], activeReferences: [], activationRecords: []
    });
  }
  function exactKeys(value, keys) {
    if (!isPlainObject(value)) return false;
    var actual = Object.keys(value).sort();
    var expected = keys.slice().sort();
    return actual.length === expected.length && actual.every(function(key, index){ return key === expected[index]; });
  }
  function nonEmpty(value) { return typeof value === 'string' && value.trim() !== ''; }
  function validIso(value) { return value === null || (nonEmpty(value) && !Number.isNaN(Date.parse(value))); }
  function validPublication(value) {
    return exactKeys(value, ['campaignId','publicationId','version','schemaVersion','contentHash','content']) &&
      nonEmpty(value.campaignId) && nonEmpty(value.publicationId) && Number.isInteger(value.version) && value.version > 0 &&
      nonEmpty(value.schemaVersion) && nonEmpty(value.contentHash) && isPlainObject(value.content);
  }
  function validPublicationRecord(value) {
    return exactKeys(value, ['publicationId','campaignId','version','schemaVersion','contentHash','sourceDraftRevision','createdAt','status']) &&
      nonEmpty(value.publicationId) && nonEmpty(value.campaignId) && Number.isInteger(value.version) && value.version > 0 &&
      nonEmpty(value.schemaVersion) && nonEmpty(value.contentHash) && validIso(value.createdAt) && value.createdAt !== null;
  }
  function validReference(value) {
    return exactKeys(value, ['campaignId','publicationId','version','contentHash','activatedAt']) &&
      nonEmpty(value.campaignId) && nonEmpty(value.publicationId) && Number.isInteger(value.version) && value.version > 0 &&
      nonEmpty(value.contentHash) && validIso(value.activatedAt) && value.activatedAt !== null;
  }
  function validActivationRecord(value) {
    return exactKeys(value, ['activationId','action','campaignId','previousPublicationId','nextPublicationId','occurredAt']) &&
      nonEmpty(value.activationId) && ['ACTIVATE','DEACTIVATE','ROLLBACK'].indexOf(value.action) >= 0 && nonEmpty(value.campaignId) &&
      (value.previousPublicationId === null || nonEmpty(value.previousPublicationId)) &&
      (value.nextPublicationId === null || nonEmpty(value.nextPublicationId)) && validIso(value.occurredAt) && value.occurredAt !== null;
  }

  function validateDocument(value, expectedSchemaVersion) {
    if (!exactKeys(value, ['schemaVersion','stateRevision','updatedAt','publications','publicationRecords','activeReferences','activationRecords'])) {
      throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Persistence document shape is invalid.');
    }
    if (value.schemaVersion !== expectedSchemaVersion) {
      throw createError(ERROR_CODES.PERSISTENCE_SCHEMA_UNSUPPORTED, 'Persistence schema is unsupported.', { observed: value.schemaVersion, expected: expectedSchemaVersion });
    }
    if (!Number.isInteger(value.stateRevision) || value.stateRevision < 0 || !validIso(value.updatedAt)) {
      throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Persistence metadata is invalid.');
    }
    if (![value.publications,value.publicationRecords,value.activeReferences,value.activationRecords].every(Array.isArray)) {
      throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Persistence collections must be arrays.');
    }

    var publications = new Map();
    var versions = new Set();
    value.publications.forEach(function(publication){
      if (!validPublication(publication)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'PublishedCampaign is invalid.');
      if (publications.has(publication.publicationId)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Duplicate publicationId.');
      var versionKey = publication.campaignId + '\u0000' + publication.version;
      if (versions.has(versionKey)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Duplicate campaign version.');
      publications.set(publication.publicationId, publication); versions.add(versionKey);
    });
    var records = new Map();
    value.publicationRecords.forEach(function(record){
      if (!validPublicationRecord(record) || records.has(record.publicationId)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'PublicationRecord is invalid or duplicated.');
      records.set(record.publicationId, record);
    });
    if (publications.size !== records.size) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Publication and record counts differ.');
    publications.forEach(function(publication, id){
      var record = records.get(id);
      if (!record || ['campaignId','version','schemaVersion','contentHash'].some(function(key){ return record[key] !== publication[key]; })) {
        throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Publication and record are inconsistent.');
      }
    });
    var referenceCampaigns = new Set();
    value.activeReferences.forEach(function(reference){
      if (!validReference(reference) || referenceCampaigns.has(reference.campaignId)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Active reference is invalid or duplicated.');
      var publication = publications.get(reference.publicationId);
      if (!publication || publication.campaignId !== reference.campaignId || publication.version !== reference.version || publication.contentHash !== reference.contentHash) {
        throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Active reference does not resolve to its publication.');
      }
      referenceCampaigns.add(reference.campaignId);
    });
    var activationIds = new Set();
    var previousTime = '';
    value.activationRecords.forEach(function(record){
      if (!validActivationRecord(record) || activationIds.has(record.activationId)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'ActivationRecord is invalid or duplicated.');
      if (record.previousPublicationId !== null && (!publications.has(record.previousPublicationId) || publications.get(record.previousPublicationId).campaignId !== record.campaignId)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Activation previous publication is missing or belongs to another campaign.');
      if (record.nextPublicationId !== null && (!publications.has(record.nextPublicationId) || publications.get(record.nextPublicationId).campaignId !== record.campaignId)) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Activation next publication is missing or belongs to another campaign.');
      if (previousTime && record.occurredAt < previousTime) throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Activation history is not ordered.');
      previousTime = record.occurredAt; activationIds.add(record.activationId);
    });
    return true;
  }

  function isPersistenceDocument(value) {
    try { validateDocument(value, CONSTANTS.SCHEMA_VERSION); return true; } catch (error) { return false; }
  }
  function serialize(value) {
    var copy = deepClone(value);
    var json;
    try { json = JSON.stringify(copy); } catch (error) { throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Value cannot be serialized.'); }
    if (typeof json !== 'string') throw createError(ERROR_CODES.PERSISTENCE_INCONSISTENT, 'Value cannot be serialized.');
    return json;
  }
  function calculateSerializedSize(value) {
    var json = serialize(value);
    if (typeof TextEncoder === 'function') return new TextEncoder().encode(json).byteLength;
    return encodeURIComponent(json).replace(/%[0-9A-F]{2}|./g, 'x').length;
  }

  internals.constants = CONSTANTS;
  internals.deepClone = deepClone;
  internals.deepFreeze = deepFreeze;
  internals.frozenCopy = frozenCopy;
  internals.createError = createError;
  internals.errorPayload = errorPayload;
  internals.emptyDocument = emptyDocument;
  internals.validateDocument = validateDocument;
  internals.isPersistenceDocument = isPersistenceDocument;
  internals.serialize = serialize;
  internals.calculateSerializedSize = calculateSerializedSize;
  window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL = root;
})();

;
/* ---- js/publication/persistence/persistence-storage-adapter.js ---- */
/* CRIOS Publication Persistence - single-key storage adapter */
(function(){
  'use strict';

  var root = window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.validateDocument !== 'function') throw new Error('Persistence model must load before storage adapter.');
  var C = internals.constants;
  var E = C.errorCodes;
  var S = C.status;

  function createStorageAdapter(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var storage = Object.prototype.hasOwnProperty.call(opts, 'storage') ? opts.storage : window.localStorage;
    var key = typeof opts.key === 'string' && opts.key ? opts.key : C.STORAGE_KEY;
    var schemaVersion = Number.isInteger(opts.schemaVersion) ? opts.schemaVersion : C.SCHEMA_VERSION;
    var maxBytes = Number.isInteger(opts.maxBytes) && opts.maxBytes >= 0 ? opts.maxBytes : C.MAX_BYTES;
    var clock = typeof opts.clock === 'function' ? opts.clock : function(){ return new Date().toISOString(); };
    var lastStatus = S.EMPTY;
    var lastError = null;

    function ensureStorage() {
      if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function' || typeof storage.removeItem !== 'function') {
        throw internals.createError(E.PERSISTENCE_UNAVAILABLE, 'Configured storage is unavailable.');
      }
    }
    function rawRead() {
      ensureStorage();
      try { return storage.getItem(key); }
      catch (error) { throw internals.createError(E.PERSISTENCE_READ_FAILED, 'Failed to read persistence storage.', { message: String(error && error.message || error) }); }
    }
    function parse(raw) {
      var documentValue;
      try { documentValue = JSON.parse(raw); }
      catch (error) { throw internals.createError(E.PERSISTENCE_CORRUPTED, 'Persisted JSON is corrupted.'); }
      try { internals.validateDocument(documentValue, schemaVersion); }
      catch (errorValidation) {
        if (errorValidation.code === E.PERSISTENCE_SCHEMA_UNSUPPORTED) throw errorValidation;
        throw internals.createError(E.PERSISTENCE_CORRUPTED, 'Persisted document is inconsistent.', { cause: errorValidation.code });
      }
      return documentValue;
    }
    function read() {
      try {
        var raw = rawRead();
        if (raw === null) { lastStatus = S.EMPTY; lastError = null; return internals.emptyDocument(schemaVersion); }
        var documentValue = parse(raw);
        lastStatus = S.READY; lastError = null;
        return internals.frozenCopy(documentValue);
      } catch (error) {
        lastError = internals.errorPayload(error);
        lastStatus = error.code === E.PERSISTENCE_SCHEMA_UNSUPPORTED ? S.UNSUPPORTED_SCHEMA :
          error.code === E.PERSISTENCE_CORRUPTED ? S.CORRUPTED : S.UNAVAILABLE;
        throw error;
      }
    }
    function transact(mutator) {
      if (typeof mutator !== 'function') throw internals.createError(E.PERSISTENCE_INCONSISTENT, 'Transaction mutator is required.');
      var current = read();
      var observedRevision = current.stateRevision;
      var working = internals.deepClone(current);
      var mutated = mutator(working);
      var candidate = mutated === undefined ? working : mutated;
      internals.validateDocument(candidate, schemaVersion);
      var confirmRaw = rawRead();
      var confirmRevision = confirmRaw === null ? 0 : parse(confirmRaw).stateRevision;
      if (confirmRevision !== observedRevision) throw internals.createError(E.PERSISTENCE_CONFLICT, 'Persistence revision changed during transaction.');
      candidate.stateRevision = observedRevision + 1;
      candidate.updatedAt = String(clock());
      internals.validateDocument(candidate, schemaVersion);
      var serialized = internals.serialize(candidate);
      var bytes = internals.calculateSerializedSize(candidate);
      if (bytes > maxBytes) throw internals.createError(E.PERSISTENCE_SIZE_EXCEEDED, 'Persistence document exceeds maximum size.', { bytes: bytes, maxBytes: maxBytes });
      try { storage.setItem(key, serialized); }
      catch (writeError) {
        var quota = writeError && (writeError.name === 'QuotaExceededError' || writeError.code === 22 || writeError.code === 1014);
        throw internals.createError(quota ? E.PERSISTENCE_QUOTA_EXCEEDED : E.PERSISTENCE_WRITE_FAILED, 'Failed to write persistence storage.');
      }
      var verifiedRaw = rawRead();
      if (verifiedRaw === null) throw internals.createError(E.PERSISTENCE_VERIFICATION_FAILED, 'Persisted document disappeared after write.');
      var verified;
      try { verified = parse(verifiedRaw); }
      catch (verifyError) { throw internals.createError(E.PERSISTENCE_VERIFICATION_FAILED, 'Persisted document failed verification.'); }
      if (verified.stateRevision !== candidate.stateRevision || internals.serialize(verified) !== serialized) {
        throw internals.createError(E.PERSISTENCE_VERIFICATION_FAILED, 'Persisted document differs from transaction result.');
      }
      lastStatus = S.READY; lastError = null;
      return internals.frozenCopy(verified);
    }
    function clear() {
      try { ensureStorage(); storage.removeItem(key); lastStatus = S.EMPTY; lastError = null; return internals.deepFreeze({ success: true, error: null }); }
      catch (error) {
        var wrapped = internals.createError(E.PERSISTENCE_CLEAR_FAILED, 'Failed to clear persistence storage.');
        lastError = internals.errorPayload(wrapped); lastStatus = S.UNAVAILABLE;
        return internals.deepFreeze({ success: false, error: lastError });
      }
    }
    function exportDocument() { return internals.frozenCopy(read()); }
    function getStatus() {
      var documentValue = null;
      try { documentValue = read(); } catch (ignore) {}
      return internals.deepFreeze({
        status: lastStatus, storageKey: key, schemaVersion: schemaVersion,
        stateRevision: documentValue ? documentValue.stateRevision : 0,
        updatedAt: documentValue ? documentValue.updatedAt : null,
        serializedBytes: documentValue ? internals.calculateSerializedSize(documentValue) : 0,
        error: lastError
      });
    }
    return Object.freeze({ read: read, transact: transact, clear: clear, exportDocument: exportDocument, getStatus: getStatus });
  }

  internals.createStorageAdapter = createStorageAdapter;
})();

;
/* ---- js/publication/persistence/persistent-publication-store.js ---- */
/* CRIOS Publication Persistence - publication store */
(function(){
  'use strict';
  var root = window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.createStorageAdapter !== 'function') throw new Error('Storage adapter must load before publication store.');
  var E = internals.constants.errorCodes;

  function createPersistentPublicationStore(options) {
    var adapter = options && options.adapter;
    if (!adapter || typeof adapter.transact !== 'function') throw internals.createError(E.PERSISTENCE_UNAVAILABLE, 'Persistence adapter is required.');

    function commit(publication, record) {
      var publicationCopy = internals.deepClone(publication);
      var recordCopy = internals.deepClone(record);
      adapter.transact(function(documentValue){
        documentValue.publications.push(publicationCopy);
        documentValue.publicationRecords.push(recordCopy);
      });
      return internals.deepFreeze({ publication: internals.deepClone(publicationCopy), record: internals.deepClone(recordCopy) });
    }
    function getPublication(publicationId) {
      var key = String(publicationId || '').trim();
      var found = adapter.read().publications.find(function(item){ return item.publicationId === key; });
      return found ? internals.frozenCopy(found) : null;
    }
    function getRecord(publicationId) {
      var key = String(publicationId || '').trim();
      var found = adapter.read().publicationRecords.find(function(item){ return item.publicationId === key; });
      return found ? internals.frozenCopy(found) : null;
    }
    function listPublications(campaignId) {
      var key = String(campaignId || '').trim();
      return internals.frozenCopy(adapter.read().publications.filter(function(item){ return item.campaignId === key; }).sort(function(a,b){ return a.version-b.version; }));
    }
    function listRecords(campaignId) {
      var key = String(campaignId || '').trim();
      return internals.frozenCopy(adapter.read().publicationRecords.filter(function(item){ return item.campaignId === key; }).sort(function(a,b){ return a.version-b.version; }));
    }
    function getNextVersion(campaignId) {
      var key = String(campaignId || '').trim();
      if (!key) throw internals.createError(E.PERSISTENCE_INCONSISTENT, 'campaignId is required for getNextVersion.');
      var max = 0;
      adapter.read().publications.forEach(function(item){ if (item.campaignId === key && item.version > max) max = item.version; });
      return max + 1;
    }
    function snapshot() {
      var documentValue = adapter.read();
      var versions = {};
      documentValue.publications.forEach(function(item){
        versions[item.campaignId] = versions[item.campaignId] || [];
        versions[item.campaignId].push(item.version);
      });
      Object.keys(versions).forEach(function(key){ versions[key].sort(function(a,b){return a-b;}); });
      return internals.deepFreeze({
        publications: internals.deepClone(documentValue.publications),
        records: internals.deepClone(documentValue.publicationRecords),
        versionsByCampaign: versions
      });
    }
    return Object.freeze({ commit:commit,getPublication:getPublication,getRecord:getRecord,listPublications:listPublications,listRecords:listRecords,getNextVersion:getNextVersion,snapshot:snapshot });
  }
  internals.createPersistentPublicationStore = createPersistentPublicationStore;
})();

;
/* ---- js/publication/persistence/persistent-activation-store.js ---- */
/* CRIOS Publication Persistence - activation store */
(function(){
  'use strict';
  var root = window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.createPersistentPublicationStore !== 'function') throw new Error('Publication store must load before activation store.');
  var E = internals.constants.errorCodes;

  function createPersistentActivationStore(options) {
    var adapter = options && options.adapter;
    if (!adapter || typeof adapter.transact !== 'function') throw internals.createError(E.PERSISTENCE_UNAVAILABLE, 'Persistence adapter is required.');
    function activeFrom(documentValue, campaignId) {
      return documentValue.activeReferences.find(function(item){ return item.campaignId === campaignId; }) || null;
    }
    function commit(reference, record, options) {
      var opts = options && typeof options === 'object' ? options : {};
      var referenceCopy = reference === null ? null : internals.deepClone(reference);
      var recordCopy = internals.deepClone(record);
      adapter.transact(function(documentValue){
        var current = activeFrom(documentValue, recordCopy.campaignId);
        var currentId = current ? current.publicationId : null;
        if (recordCopy.previousPublicationId !== currentId) throw internals.createError(E.PERSISTENCE_CONFLICT, 'Activation previous state is inconsistent.');
        if (Object.prototype.hasOwnProperty.call(opts, 'expectedActivePublicationId')) {
          var expected = opts.expectedActivePublicationId == null ? null : String(opts.expectedActivePublicationId).trim();
          if (expected !== currentId) throw internals.createError(E.PERSISTENCE_CONFLICT, 'Expected active publication does not match.');
        }
        if (referenceCopy === null) {
          if (recordCopy.action !== 'DEACTIVATE' || recordCopy.nextPublicationId !== null) throw internals.createError(E.PERSISTENCE_INCONSISTENT, 'Null reference requires DEACTIVATE.');
        } else if (referenceCopy.campaignId !== recordCopy.campaignId || referenceCopy.publicationId !== recordCopy.nextPublicationId) {
          throw internals.createError(E.PERSISTENCE_INCONSISTENT, 'Activation reference and record differ.');
        }
        documentValue.activeReferences = documentValue.activeReferences.filter(function(item){ return item.campaignId !== recordCopy.campaignId; });
        if (referenceCopy !== null) documentValue.activeReferences.push(referenceCopy);
        documentValue.activationRecords.push(recordCopy);
      });
      return internals.deepFreeze({ reference: referenceCopy === null ? null : internals.deepClone(referenceCopy), record: internals.deepClone(recordCopy) });
    }
    function getActiveReference(campaignId) {
      var found = activeFrom(adapter.read(), String(campaignId || '').trim());
      return found ? internals.frozenCopy(found) : null;
    }
    function listHistory(campaignId) {
      var key = String(campaignId || '').trim();
      return internals.frozenCopy(adapter.read().activationRecords.filter(function(item){ return item.campaignId === key; }));
    }
    function snapshot() {
      var documentValue = adapter.read();
      return internals.deepFreeze({ activeReferences: internals.deepClone(documentValue.activeReferences), history: internals.deepClone(documentValue.activationRecords) });
    }
    return Object.freeze({ commit:commit,getActiveReference:getActiveReference,listHistory:listHistory,snapshot:snapshot });
  }
  internals.createPersistentActivationStore = createPersistentActivationStore;
})();

;
/* ---- js/publication/persistence/persistence-coordinator.js ---- */
/* CRIOS Publication Persistence - coordinator */
(function(){
  'use strict';
  var root = window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.createPersistentActivationStore !== 'function') throw new Error('Persistent stores must load before coordinator.');

  function createPersistenceCoordinator(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var adapter = opts.adapter || internals.createStorageAdapter(opts);
    var publicationStore = internals.createPersistentPublicationStore({ adapter: adapter });
    var activationStore = internals.createPersistentActivationStore({ adapter: adapter });
    function getStatus() {
      var base = adapter.getStatus();
      var documentValue = null;
      try { documentValue = adapter.read(); } catch (ignore) {}
      return internals.deepFreeze({
        status: base.status, storageKey: base.storageKey, schemaVersion: base.schemaVersion,
        stateRevision: base.stateRevision, updatedAt: base.updatedAt, serializedBytes: base.serializedBytes,
        publicationCount: documentValue ? documentValue.publications.length : 0,
        publicationRecordCount: documentValue ? documentValue.publicationRecords.length : 0,
        activeReferenceCount: documentValue ? documentValue.activeReferences.length : 0,
        activationRecordCount: documentValue ? documentValue.activationRecords.length : 0,
        error: base.error
      });
    }
    function exportDocument() { return adapter.exportDocument(); }
    function clear() { return adapter.clear(); }
    return Object.freeze({ publicationStore:publicationStore,activationStore:activationStore,getStatus:getStatus,exportDocument:exportDocument,clear:clear });
  }
  internals.createPersistenceCoordinator = createPersistenceCoordinator;
})();

;
/* ---- js/publication/persistence/persistence-api.js ---- */
/* CRIOS Publication Persistence - public API */
(function(){
  'use strict';
  var root = window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL;
  var internals = root && root.internals;
  if (!internals || typeof internals.createPersistenceCoordinator !== 'function') throw new Error('Persistence coordinator must load before API.');
  window.CRIOS_PUBLICATION_PERSISTENCE = internals.deepFreeze({
    version:'1.0.0',constants:internals.constants,
    createStorageAdapter:internals.createStorageAdapter,
    createPersistentPublicationStore:internals.createPersistentPublicationStore,
    createPersistentActivationStore:internals.createPersistentActivationStore,
    createPersistenceCoordinator:internals.createPersistenceCoordinator,
    isPersistenceDocument:internals.isPersistenceDocument,
    calculateSerializedSize:internals.calculateSerializedSize
  });
  try { delete window.CRIOS_PUBLICATION_PERSISTENCE_INTERNAL; } catch (ignore) {}
})();

;
/* ---- js/runtime/missions/published-mission-spec.js ---- */
/* CRIOS Runtime Missions - PublishedMissionSpec model */
(function(){
  'use strict';

  var internal = window.__CRIOS_RUNTIME_MISSION_INTERNAL__ = window.__CRIOS_RUNTIME_MISSION_INTERNAL__ || {};
  var DANGEROUS_KEYS = Object.freeze({ '__proto__': true, prototype: true, constructor: true });
  var ROOT_KEYS = Object.freeze(['handlerId', 'handlerVersion', 'missionId', 'payload']);

  var ERROR_CODES = Object.freeze({
    MISSION_SPEC_INVALID: 'MISSION_SPEC_INVALID',
    MISSION_HANDLER_ID_MISSING: 'MISSION_HANDLER_ID_MISSING',
    MISSION_HANDLER_VERSION_MISSING: 'MISSION_HANDLER_VERSION_MISSING',
    MISSION_HANDLER_NOT_FOUND: 'MISSION_HANDLER_NOT_FOUND',
    MISSION_HANDLER_VERSION_UNSUPPORTED: 'MISSION_HANDLER_VERSION_UNSUPPORTED',
    MISSION_HANDLER_DUPLICATE: 'MISSION_HANDLER_DUPLICATE',
    MISSION_HANDLER_REPLACEMENT_FORBIDDEN: 'MISSION_HANDLER_REPLACEMENT_FORBIDDEN',
    MISSION_PAYLOAD_INVALID: 'MISSION_PAYLOAD_INVALID',
    MISSION_PAYLOAD_INCOMPLETE: 'MISSION_PAYLOAD_INCOMPLETE',
    MISSION_MATERIALIZATION_FAILED: 'MISSION_MATERIALIZATION_FAILED',
    MATERIALIZED_MISSION_INVALID: 'MATERIALIZED_MISSION_INVALID',
    NONDETERMINISTIC_GENERATION_UNDECLARED: 'NONDETERMINISTIC_GENERATION_UNDECLARED',
    LEGACY_CONTENT_MIX_FORBIDDEN: 'LEGACY_CONTENT_MIX_FORBIDDEN'
  });

  var CONSTANTS = {
    VERSION: '1.0.0',
    DEFAULT_HANDLER_ID: 'crios.geometry.declarative-area',
    DEFAULT_HANDLER_VERSION: '1.0.0',
    RNG_POLICY: 'SEEDED_SEQUENCE_V1',
    astTypes: Object.freeze(['number', 'variable', 'add', 'subtract', 'multiply', 'divide']),
    scenePrimitives: Object.freeze(['rect', 'circle', 'polygon', 'line', 'text']),
    severities: Object.freeze({ ERROR: 'ERROR', WARNING: 'WARNING' }),
    limits: Object.freeze({ AST_MAX_DEPTH: 32, AST_MAX_NODES: 256, TEMPLATE_MAX_LENGTH: 4000, SCENE_MAX_PRIMITIVES: 64 }),
    errorCodes: ERROR_CODES
  };

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    var prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  }

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ deepFreeze(value[key]); });
    return Object.freeze(value);
  }

  function issue(code, path, message) {
    return deepFreeze({ code: code, severity: 'ERROR', path: path, message: message });
  }

  function result(issues) {
    var copy = issues.slice();
    return deepFreeze({ valid: copy.length === 0, issues: copy });
  }

  function exactKeys(value, expected) {
    if (!isPlainObject(value)) return false;
    var actual = Object.keys(value).sort();
    var sortedExpected = expected.slice().sort();
    return actual.length === sortedExpected.length && actual.every(function(key, index){ return key === sortedExpected[index]; });
  }

  function inspectSerializable(value, path, seen, issues) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, path, 'Numbers must be finite.'));
      return;
    }
    if (typeof value !== 'object') {
      issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, path, 'Value is not serializable.'));
      return;
    }
    if (typeof Node !== 'undefined' && value instanceof Node) {
      issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, path, 'DOM nodes are forbidden.'));
      return;
    }
    if (seen.indexOf(value) >= 0) {
      issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, path, 'Circular references are forbidden.'));
      return;
    }
    if (!Array.isArray(value) && !isPlainObject(value)) {
      issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, path, 'Custom prototypes are forbidden.'));
      return;
    }
    seen.push(value);
    Object.keys(value).forEach(function(key){
      var descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (DANGEROUS_KEYS[key]) issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, path + '.' + key, 'Dangerous key is forbidden.'));
      if (!descriptor || typeof descriptor.get === 'function' || typeof descriptor.set === 'function') {
        issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, path + '.' + key, 'Accessor properties are forbidden.'));
      } else {
        inspectSerializable(descriptor.value, path + (Array.isArray(value) ? '[' + key + ']' : '.' + key), seen, issues);
      }
    });
    seen.pop();
  }

  function cloneStrict(value, seen) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') return value;
    if (seen.indexOf(value) >= 0) throw new Error('Circular value.');
    seen.push(value);
    var output = Array.isArray(value) ? [] : {};
    Object.keys(value).forEach(function(key){ output[key] = cloneStrict(value[key], seen); });
    seen.pop();
    return output;
  }

  function validatePublishedMissionSpec(input) {
    var issues = [];
    if (!isPlainObject(input)) return result([issue(ERROR_CODES.MISSION_SPEC_INVALID, '$', 'Spec must be a plain object.')]);
    inspectSerializable(input, '$', [], issues);
    if (issues.length) return result(issues);
    if (!exactKeys(input, ROOT_KEYS)) issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, '$', 'Spec root keys must be exact.'));
    if (typeof input.missionId !== 'string' || !input.missionId.trim()) issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, '$.missionId', 'missionId is required.'));
    if (typeof input.handlerId !== 'string' || !input.handlerId.trim()) issues.push(issue(ERROR_CODES.MISSION_HANDLER_ID_MISSING, '$.handlerId', 'handlerId is required.'));
    if (typeof input.handlerVersion !== 'string' || !input.handlerVersion.trim()) {
      issues.push(issue(ERROR_CODES.MISSION_HANDLER_VERSION_MISSING, '$.handlerVersion', 'handlerVersion is required.'));
    } else if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(input.handlerVersion)) {
      issues.push(issue(ERROR_CODES.MISSION_SPEC_INVALID, '$.handlerVersion', 'handlerVersion must be exact semantic version.'));
    }
    if (!isPlainObject(input.payload)) issues.push(issue(ERROR_CODES.MISSION_PAYLOAD_INVALID, '$.payload', 'payload must be a plain object.'));
    return result(issues);
  }

  function createPublishedMissionSpec(input) {
    var validation = validatePublishedMissionSpec(input);
    if (!validation.valid) return deepFreeze({ success: false, spec: null, error: validation.issues[0], validation: validation });
    var spec = deepFreeze(cloneStrict(input, []));
    return deepFreeze({ success: true, spec: spec, error: null, validation: validation });
  }

  function isPublishedMissionSpec(value) { return validatePublishedMissionSpec(value).valid && Object.isFrozen(value); }

  internal.constants = deepFreeze(CONSTANTS);
  internal.isPlainObject = isPlainObject;
  internal.exactKeys = exactKeys;
  internal.deepFreeze = deepFreeze;
  internal.cloneStrict = cloneStrict;
  internal.issue = issue;
  internal.validationResult = result;
  internal.createPublishedMissionSpec = createPublishedMissionSpec;
  internal.validatePublishedMissionSpec = validatePublishedMissionSpec;
  internal.isPublishedMissionSpec = isPublishedMissionSpec;
})();

;
/* ---- js/runtime/missions/safe-expression.js ---- */
/* CRIOS Runtime Missions - closed numeric AST */
(function(){
  'use strict';
  var internal = window.__CRIOS_RUNTIME_MISSION_INTERNAL__;
  if (!internal) throw new Error('PublishedMissionSpec model must load first.');
  var limits = internal.constants.limits;

  function expressionError(code, message, path) {
    var error = new Error(message);
    error.code = code;
    error.path = path || '$';
    return error;
  }

  function walk(node, environment, state, depth, path) {
    if (depth > limits.AST_MAX_DEPTH) throw expressionError('EXPRESSION_DEPTH_EXCEEDED', 'Expression depth exceeded.', path);
    state.nodes += 1;
    if (state.nodes > limits.AST_MAX_NODES) throw expressionError('EXPRESSION_NODE_LIMIT_EXCEEDED', 'Expression node limit exceeded.', path);
    if (!internal.isPlainObject(node) || typeof node.type !== 'string') throw expressionError('EXPRESSION_INVALID', 'Expression node is invalid.', path);
    if (node.type === 'number') {
      if (!internal.exactKeys(node, ['type', 'value']) || !Number.isFinite(node.value)) throw expressionError('EXPRESSION_INVALID', 'Number node is invalid.', path);
      return node.value;
    }
    if (node.type === 'variable') {
      if (!internal.exactKeys(node, ['name', 'type']) || typeof node.name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(node.name)) throw expressionError('EXPRESSION_INVALID', 'Variable node is invalid.', path);
      if (!Object.prototype.hasOwnProperty.call(environment, node.name)) throw expressionError('EXPRESSION_VARIABLE_MISSING', 'Expression variable is missing: ' + node.name + '.', path);
      if (!Number.isFinite(environment[node.name])) throw expressionError('EXPRESSION_RESULT_NON_FINITE', 'Expression variable is not finite.', path);
      return environment[node.name];
    }
    if (['add', 'subtract', 'multiply', 'divide'].indexOf(node.type) < 0) throw expressionError('EXPRESSION_OPERATION_UNSUPPORTED', 'Expression operation is unsupported.', path);
    if (!internal.exactKeys(node, ['left', 'right', 'type'])) throw expressionError('EXPRESSION_INVALID', 'Binary node keys are invalid.', path);
    var left = walk(node.left, environment, state, depth + 1, path + '.left');
    var right = walk(node.right, environment, state, depth + 1, path + '.right');
    var value;
    if (node.type === 'add') value = left + right;
    if (node.type === 'subtract') value = left - right;
    if (node.type === 'multiply') value = left * right;
    if (node.type === 'divide') {
      if (right === 0) throw expressionError('EXPRESSION_DIVISION_BY_ZERO', 'Division by zero.', path);
      value = left / right;
    }
    if (!Number.isFinite(value)) throw expressionError('EXPRESSION_RESULT_NON_FINITE', 'Expression result is not finite.', path);
    return value;
  }

  function evaluateExpression(ast, environment) {
    if (!internal.isPlainObject(environment)) throw expressionError('EXPRESSION_ENVIRONMENT_INVALID', 'Expression environment must be a plain object.', '$environment');
    return walk(ast, environment, { nodes: 0 }, 1, '$');
  }

  function validateExpression(ast, allowedNames) {
    var environment = {};
    (allowedNames || []).forEach(function(name){ environment[name] = 1; });
    try { evaluateExpression(ast, environment); return internal.validationResult([]); }
    catch (error) { return internal.validationResult([internal.issue('MISSION_PAYLOAD_INVALID', '$expression', error.message)]); }
  }

  internal.evaluateExpression = evaluateExpression;
  internal.validateExpression = validateExpression;
})();

;
/* ---- js/runtime/missions/mission-handler-registry.js ---- */
/* CRIOS Runtime Missions - versioned handler registry */
(function(){
  'use strict';
  var internal = window.__CRIOS_RUNTIME_MISSION_INTERNAL__;
  if (!internal) throw new Error('PublishedMissionSpec model must load first.');
  var E = internal.constants.errorCodes;

  function registryError(code, message) { var error = new Error(message); error.code = code; return error; }
  function handlerKey(id, version) { return String(id) + '@' + String(version); }
  function validHandler(handler) {
    return internal.isPlainObject(handler) && internal.exactKeys(handler, ['handlerId', 'handlerVersion', 'materialize', 'validateSpec']) &&
      typeof handler.handlerId === 'string' && handler.handlerId.trim() &&
      typeof handler.handlerVersion === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(handler.handlerVersion) &&
      typeof handler.validateSpec === 'function' && typeof handler.materialize === 'function';
  }

  function createRuntimeMissionHandlerRegistry() {
    var handlers = Object.create(null);
    var sealed = false;
    function register(handler) {
      if (sealed) throw registryError(E.MISSION_HANDLER_REPLACEMENT_FORBIDDEN, 'Registry is sealed.');
      if (!validHandler(handler)) throw registryError(E.MISSION_SPEC_INVALID, 'Handler contract is invalid.');
      var key = handlerKey(handler.handlerId, handler.handlerVersion);
      if (handlers[key]) throw registryError(handlers[key] === handler ? E.MISSION_HANDLER_DUPLICATE : E.MISSION_HANDLER_REPLACEMENT_FORBIDDEN, 'Handler identity is already registered.');
      handlers[key] = internal.deepFreeze(handler);
      return handlers[key];
    }
    function has(id, version) { return Boolean(handlers[handlerKey(id, version)]); }
    function get(id, version) { return handlers[handlerKey(id, version)] || null; }
    function list() {
      return internal.deepFreeze(Object.keys(handlers).sort().map(function(key){
        return { handlerId: handlers[key].handlerId, handlerVersion: handlers[key].handlerVersion };
      }));
    }
    function seal() { sealed = true; return true; }
    function isSealed() { return sealed; }
    return Object.freeze({ register: register, has: has, get: get, list: list, seal: seal, isSealed: isSealed });
  }
  internal.createRuntimeMissionHandlerRegistry = createRuntimeMissionHandlerRegistry;
})();

;
/* ---- js/runtime/missions/declarative-area-handler.js ---- */
/* CRIOS Runtime Missions - declarative area handler */
(function(){
  'use strict';
  var internal = window.__CRIOS_RUNTIME_MISSION_INTERNAL__;
  if (!internal || typeof internal.evaluateExpression !== 'function') throw new Error('Safe expression module must load first.');
  var C = internal.constants;
  var E = C.errorCodes;
  var PAYLOAD_KEYS = ['assessment', 'generation', 'metadata', 'presentation'];
  var ROLES = Object.freeze(['primary', 'accent', 'danger', 'label', 'muted']);

  function add(issues, code, path, message) { issues.push(internal.issue(code, path, message)); }
  function nonEmpty(value) { return typeof value === 'string' && value.trim() !== ''; }
  function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
  function namesFrom(generation) {
    var names = [];
    (generation.variables || []).forEach(function(item){ names.push(item.name); });
    (generation.constants || []).forEach(function(item){ names.push(item.name); });
    (generation.derived || []).forEach(function(item){ names.push(item.name); });
    return names;
  }
  function validateTemplate(template, allowedNames, path, issues) {
    if (!nonEmpty(template) || template.length > C.limits.TEMPLATE_MAX_LENGTH || /[<>]/.test(template) || /\{\{\{|\}\}\}/.test(template)) {
      add(issues, E.MISSION_PAYLOAD_INVALID, path, 'Template must be bounded plain text.'); return;
    }
    var residue = template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, function(match, name){
      if (allowedNames.indexOf(name) < 0) add(issues, E.MISSION_PAYLOAD_INVALID, path, 'Unknown placeholder: ' + name + '.');
      return '';
    });
    if (/[{}]/.test(residue)) add(issues, E.MISSION_PAYLOAD_INVALID, path, 'Template placeholder is malformed.');
  }
  function validateExpressionAt(ast, names, path, issues) {
    var validation = internal.validateExpression(ast, names);
    if (!validation.valid) add(issues, E.MISSION_PAYLOAD_INVALID, path, validation.issues[0].message);
  }
  function validateMetadata(value, issues) {
    if (!internal.exactKeys(value, ['activity', 'classification', 'map', 'narrative', 'number', 'shortTitle', 'title'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload.metadata', 'metadata keys are invalid.'); return; }
    ['number', 'shortTitle', 'title'].forEach(function(key){ if (!nonEmpty(value[key])) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.' + key, key + ' is required.'); });
    if (!internal.exactKeys(value.map, ['styleToken', 'subtitle', 'title']) || !nonEmpty(value.map.title) || !nonEmpty(value.map.subtitle) || !/^[a-z][a-z0-9-]*$/.test(value.map.styleToken || '')) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.map', 'map is invalid.');
    if (!internal.exactKeys(value.classification, ['difficulty', 'level', 'subject', 'subtopic', 'topic']) || !finite(value.classification.difficulty)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.classification', 'classification is invalid.');
    if (!internal.exactKeys(value.narrative, ['location', 'objective']) || !nonEmpty(value.narrative.location) || !nonEmpty(value.narrative.objective)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.narrative', 'narrative is invalid.');
    if (!internal.exactKeys(value.activity, ['durationMinutes', 'tags', 'type']) || !nonEmpty(value.activity.type) || !finite(value.activity.durationMinutes) || value.activity.durationMinutes <= 0 || !Array.isArray(value.activity.tags) || value.activity.tags.some(function(tag){ return !nonEmpty(tag); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.metadata.activity', 'activity is invalid.');
  }
  function validateGeneration(value, issues) {
    if (!internal.exactKeys(value, ['constants', 'derived', 'rngPolicy', 'variables'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload.generation', 'generation keys are invalid.'); return []; }
    if (value.rngPolicy !== C.RNG_POLICY) add(issues, E.NONDETERMINISTIC_GENERATION_UNDECLARED, '$.payload.generation.rngPolicy', 'Unsupported RNG policy.');
    if (!Array.isArray(value.variables) || !Array.isArray(value.constants) || !Array.isArray(value.derived)) { add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.generation', 'Generation collections are required.'); return []; }
    var names = [];
    value.variables.forEach(function(variable, index){
      if (!internal.exactKeys(variable, ['name', 'values']) || !nonEmpty(variable.name) || !Array.isArray(variable.values) || variable.values.length === 0 || variable.values.some(function(item){ return !finite(item); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.generation.variables[' + index + ']', 'Variable is invalid.');
      if (names.indexOf(variable.name) >= 0) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.generation.variables[' + index + '].name', 'Variable name is duplicated.');
      names.push(variable.name);
    });
    value.constants.forEach(function(constant, index){
      if (!internal.exactKeys(constant, ['name', 'value']) || !nonEmpty(constant.name) || !finite(constant.value)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.generation.constants[' + index + ']', 'Constant is invalid.');
      if (names.indexOf(constant.name) >= 0) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.generation.constants[' + index + '].name', 'Constant name is duplicated.');
      names.push(constant.name);
    });
    value.derived.forEach(function(derived, index){
      if (!internal.exactKeys(derived, ['expression', 'name']) || !nonEmpty(derived.name)) { add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.generation.derived[' + index + ']', 'Derived value is invalid.'); return; }
      if (names.indexOf(derived.name) >= 0) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.generation.derived[' + index + '].name', 'Derived name is duplicated.');
      validateExpressionAt(derived.expression, names, '$.payload.generation.derived[' + index + '].expression', issues);
      names.push(derived.name);
    });
    return names;
  }
  function validateAssessment(value, names, issues) {
    if (!internal.exactKeys(value, ['answerExpression', 'alternativeOperands', 'operands', 'responseType', 'tolerance', 'unit'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload.assessment', 'assessment keys are invalid.'); return; }
    if (value.responseType !== 'NUMERIC_WITH_PROCEDURE' || !finite(value.tolerance) || value.tolerance < 0 || !nonEmpty(value.unit)) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.assessment', 'assessment values are invalid.');
    validateExpressionAt(value.answerExpression, names, '$.payload.assessment.answerExpression', issues);
    if (!Array.isArray(value.operands) || value.operands.some(function(name){ return names.indexOf(name) < 0; })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.assessment.operands', 'Operand reference is invalid.');
    if (!Array.isArray(value.alternativeOperands) || value.alternativeOperands.some(function(set){ return !Array.isArray(set) || set.some(function(name){ return names.indexOf(name) < 0; }); })) add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.assessment.alternativeOperands', 'Alternative operand reference is invalid.');
  }
  function validateCoordinate(value, names, path, issues) { if (finite(value)) return; validateExpressionAt(value, names, path, issues); }
  function validateScene(scene, names, issues) {
    if (!internal.exactKeys(scene, ['height', 'primitives', 'width']) || !finite(scene.width) || !finite(scene.height) || !Array.isArray(scene.primitives) || scene.primitives.length > C.limits.SCENE_MAX_PRIMITIVES) { add(issues, E.MISSION_PAYLOAD_INVALID, '$.payload.presentation.scene', 'Scene is invalid.'); return; }
    scene.primitives.forEach(function(primitive, index){
      var path = '$.payload.presentation.scene.primitives[' + index + ']';
      if (!internal.isPlainObject(primitive) || C.scenePrimitives.indexOf(primitive.type) < 0 || ROLES.indexOf(primitive.role) < 0) { add(issues, E.MISSION_PAYLOAD_INVALID, path, 'Scene primitive or role is invalid.'); return; }
      var coordinateKeys = [];
      var expected;
      if (primitive.type === 'rect') { expected = ['height','role','type','width','x','y']; coordinateKeys = ['x','y','width','height']; }
      if (primitive.type === 'circle') { expected = ['cx','cy','r','role','type']; coordinateKeys = ['cx','cy','r']; }
      if (primitive.type === 'line') { expected = ['role','type','x1','x2','y1','y2']; coordinateKeys = ['x1','y1','x2','y2']; }
      if (primitive.type === 'polygon') { expected = ['points','role','type']; if (!Array.isArray(primitive.points) || primitive.points.length < 3) add(issues, E.MISSION_PAYLOAD_INVALID, path + '.points', 'Polygon points are invalid.'); else primitive.points.forEach(function(point, pointIndex){ if (!internal.exactKeys(point,['x','y'])) add(issues,E.MISSION_PAYLOAD_INVALID,path+'.points['+pointIndex+']','Point keys are invalid.'); else { validateCoordinate(point.x,names,path+'.points['+pointIndex+'].x',issues);validateCoordinate(point.y,names,path+'.points['+pointIndex+'].y',issues); } }); }
      if (primitive.type === 'text') { expected = ['role','text','type','x','y']; coordinateKeys = ['x','y']; validateTemplate(primitive.text,names,path+'.text',issues); }
      if (!internal.exactKeys(primitive, expected)) add(issues, E.MISSION_PAYLOAD_INVALID, path, 'Primitive keys are invalid.');
      coordinateKeys.forEach(function(key){ validateCoordinate(primitive[key], names, path + '.' + key, issues); });
    });
  }
  function validatePresentation(value, names, issues) {
    if (!internal.exactKeys(value, ['ariaMessage', 'hint', 'procedurePlaceholder', 'question', 'scene', 'statement'])) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload.presentation', 'presentation keys are invalid.'); return; }
    ['ariaMessage','hint','procedurePlaceholder','question','statement'].forEach(function(key){ validateTemplate(value[key], names, '$.payload.presentation.' + key, issues); });
    validateScene(value.scene, names, issues);
  }
  function validateSpec(spec) {
    var base = internal.validatePublishedMissionSpec(spec);
    var issues = base.issues.slice();
    if (!base.valid) return internal.validationResult(issues);
    if (spec.handlerId !== C.DEFAULT_HANDLER_ID) add(issues, E.MISSION_HANDLER_NOT_FOUND, '$.handlerId', 'Handler identity does not match.');
    if (spec.handlerVersion !== C.DEFAULT_HANDLER_VERSION) add(issues, E.MISSION_HANDLER_VERSION_UNSUPPORTED, '$.handlerVersion', 'Handler version does not match.');
    if (!internal.exactKeys(spec.payload, PAYLOAD_KEYS)) { add(issues, E.MISSION_PAYLOAD_INCOMPLETE, '$.payload', 'Payload keys are invalid.'); return internal.validationResult(issues); }
    validateMetadata(spec.payload.metadata, issues);
    var names = validateGeneration(spec.payload.generation, issues);
    validateAssessment(spec.payload.assessment, names, issues);
    validatePresentation(spec.payload.presentation, names, issues);
    return internal.validationResult(issues);
  }
  function escapeText(value) { return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
  function interpolate(template, environment) {
    var output = template.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,function(match,name){ if (!Object.prototype.hasOwnProperty.call(environment,name)) { var error=new Error('Template value is missing: '+name+'.');error.code=E.MISSION_MATERIALIZATION_FAILED;throw error; } return escapeText(environment[name]); });
    if (/[{}]/.test(output)) { var error = new Error('Template is malformed.'); error.code = E.MISSION_MATERIALIZATION_FAILED; throw error; }
    return output;
  }
  function coordinate(value, environment) { return finite(value) ? value : internal.evaluateExpression(value, environment); }
  function renderScene(scene, environment) {
    var styles = { primary:'fill="none" stroke="#80e8ff" stroke-width="4"',accent:'fill="none" stroke="#ffb62e" stroke-width="4"',danger:'fill="none" stroke="#ff5b6b" stroke-width="4"',label:'fill="#dff9ff"',muted:'fill="#9cb8c2"' };
    var output = ['<svg viewBox="0 0 '+scene.width+' '+scene.height+'" role="img" aria-hidden="true">'];
    scene.primitives.forEach(function(p){
      var style=styles[p.role];
      if(p.type==='rect')output.push('<rect x="'+coordinate(p.x,environment)+'" y="'+coordinate(p.y,environment)+'" width="'+coordinate(p.width,environment)+'" height="'+coordinate(p.height,environment)+'" '+style+'/>');
      if(p.type==='circle')output.push('<circle cx="'+coordinate(p.cx,environment)+'" cy="'+coordinate(p.cy,environment)+'" r="'+coordinate(p.r,environment)+'" '+style+'/>');
      if(p.type==='line')output.push('<line x1="'+coordinate(p.x1,environment)+'" y1="'+coordinate(p.y1,environment)+'" x2="'+coordinate(p.x2,environment)+'" y2="'+coordinate(p.y2,environment)+'" '+style+'/>');
      if(p.type==='polygon')output.push('<polygon points="'+p.points.map(function(point){return coordinate(point.x,environment)+','+coordinate(point.y,environment);}).join(' ')+'" '+style+'/>');
      if(p.type==='text')output.push('<text x="'+coordinate(p.x,environment)+'" y="'+coordinate(p.y,environment)+'" '+style+'>'+interpolate(p.text,environment)+'</text>');
    });
    output.push('</svg>'); return output.join('');
  }
  function materialize(spec) {
    var validation=validateSpec(spec);if(!validation.valid){var invalid=new Error(validation.issues[0].message);invalid.code=validation.issues[0].code;throw invalid;}
    var frozenSpec=internal.deepFreeze(internal.cloneStrict(spec,[]));
    var payload=frozenSpec.payload;
    function generate(random,variant){
      if(typeof random!=='function'){var rngError=new Error('RNG function is required.');rngError.code=E.NONDETERMINISTIC_GENERATION_UNDECLARED;throw rngError;}
      var environment={};
      payload.generation.variables.forEach(function(variable){var sample=random();if(!finite(sample)||sample<0||sample>=1){var sampleError=new Error('RNG must return a finite value in [0, 1).');sampleError.code=E.NONDETERMINISTIC_GENERATION_UNDECLARED;throw sampleError;}environment[variable.name]=variable.values[Math.floor(sample*variable.values.length)];});
      payload.generation.constants.forEach(function(constant){environment[constant.name]=constant.value;});
      payload.generation.derived.forEach(function(derived){environment[derived.name]=internal.evaluateExpression(derived.expression,environment);});
      var expected=internal.evaluateExpression(payload.assessment.answerExpression,environment);
      var required=payload.assessment.operands.map(function(name){return environment[name];});
      var alternatives=payload.assessment.alternativeOperands.map(function(set){return set.map(function(name){return environment[name];});});
      var generated={variant:variant,handlerId:frozenSpec.handlerId,handlerVersion:frozenSpec.handlerVersion,values:internal.cloneStrict(environment,[]),expected:expected,required:required,alternatives:alternatives,hint:payload.presentation.hint};
      return internal.deepFreeze(generated);
    }
    function content(generated){
      if(!internal.isPlainObject(generated)||!internal.isPlainObject(generated.values)){var stateError=new Error('Generated state is invalid.');stateError.code=E.MISSION_MATERIALIZATION_FAILED;throw stateError;}
      var environment=generated.values;
      return internal.deepFreeze({text:interpolate(payload.presentation.statement,environment),question:interpolate(payload.presentation.question,environment),svg:renderScene(payload.presentation.scene,environment)});
    }
    var metadata=payload.metadata;
    return internal.deepFreeze({id:frozenSpec.missionId,numero:metadata.number,titulo:metadata.title,nombreCorto:metadata.shortTitle,mapa:{titulo:metadata.map.title,subtitulo:metadata.map.subtitle,clase:metadata.map.styleToken},clasificacion:{materia:metadata.classification.subject,tema:metadata.classification.topic,subtema:metadata.classification.subtopic,nivel:metadata.classification.level,dificultad:metadata.classification.difficulty},narrativa:{ubicacion:metadata.narrative.location,objetivo:metadata.narrative.objective},tipoActividad:metadata.activity.type,duracionEstimadaMinutos:metadata.activity.durationMinutes,etiquetas:metadata.activity.tags,mensajeAria:payload.presentation.ariaMessage,unidad:payload.assessment.unit,ejemploProcedimiento:payload.presentation.procedurePlaceholder,handlerId:frozenSpec.handlerId,handlerVersion:frozenSpec.handlerVersion,generar:generate,contenido:content});
  }
  internal.createDeclarativeAreaHandler=function(){return internal.deepFreeze({handlerId:C.DEFAULT_HANDLER_ID,handlerVersion:C.DEFAULT_HANDLER_VERSION,validateSpec:validateSpec,materialize:materialize});};
})();

;
/* ---- js/runtime/missions/declarative-choice-handler.js ---- */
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

;
/* ---- js/runtime/missions/penguin-colonies-handler.js ---- */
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

;
/* ---- js/runtime/minigames/penguin-colonies-game.js ---- */
/* CRIOS — minijuego "Pingüinos a la colonia" (vista en el celular)
 *
 * mount(contenedor, juego, opciones) arma la fila de hielo, los botones de las
 * colonias y los comodines. Los pingüinos cruzan de derecha a izquierda; el
 * estudiante toca (o aprieta 1-4) la colonia de cada uno antes de que se pase.
 *  - Acierto: el pingüino entra a su colonia y la fila acelera un poco.
 *  - Error o pingüino que se pasa: cuenta un error y el pingüino vuelve a la fila.
 *  - Comodines: Témpano (frena la fila unos segundos) y Brújula (marca la
 *    colonia del pingüino actual). Cada 4 aciertos seguidos se gana un témpano.
 * Al ubicar a todos se llama a opciones.onWin(cantidad).
 */
(function(root){
  'use strict';

  var FREEZE_MS = 5000;
  var STREAK_FOR_FREEZE = 4;
  var MIN_SPEED_FACTOR = 0.6;

  function el(tag, className, text){
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function createState(game){
    return {
      queue: game.penguins.map(function(_, i){ return i; }),
      placed: 0,
      mistakes: 0,
      streak: 0,
      freezes: 1,
      compasses: 1,
      speed: 1,
      progress: 0,
      frozenUntil: 0,
      compassOn: false,
      over: false,
      won: false,
      perColony: {}
    };
  }

  // Lógica pura (sin DOM), para poder probarla.
  function createEngine(game){
    var state = createState(game);
    function current(){ return state.queue.length ? game.penguins[state.queue[0]] : null; }
    function requeue(){ state.queue.push(state.queue.shift()); state.progress = 0; state.compassOn = false; }
    function fail(reason){
      state.mistakes += 1; state.streak = 0;
      if (state.mistakes > game.mistakesAllowed) { state.over = true; return {type: 'lost', reason: reason}; }
      requeue();
      return {type: reason};
    }
    function choose(colonyKey){
      if (state.over || state.won || !current()) return {type: 'ignored'};
      if (current().colony !== colonyKey) return fail('wrong');
      state.perColony[colonyKey] = (state.perColony[colonyKey] || 0) + 1;
      state.queue.shift(); state.placed += 1; state.streak += 1; state.progress = 0; state.compassOn = false;
      state.speed = Math.max(MIN_SPEED_FACTOR, state.speed * 0.96);
      var earned = false;
      if (state.streak % STREAK_FOR_FREEZE === 0) { state.freezes += 1; earned = true; }
      if (!state.queue.length) { state.won = true; return {type: 'won', earnedFreeze: earned}; }
      return {type: 'right', earnedFreeze: earned};
    }
    function tick(deltaMs, now){
      if (state.over || state.won || !current()) return null;
      if (now < state.frozenUntil) return null;
      state.progress += deltaMs / (game.laneSeconds * 1000 * state.speed);
      if (state.progress >= 1) return fail('missed');
      return null;
    }
    function useFreeze(now){
      if (state.freezes < 1 || state.over || state.won || now < state.frozenUntil) return false;
      state.freezes -= 1; state.frozenUntil = now + FREEZE_MS; return true;
    }
    function useCompass(){
      if (state.compasses < 1 || state.over || state.won || state.compassOn) return false;
      state.compasses -= 1; state.compassOn = true; return true;
    }
    function reset(){ state = createState(game); }
    return {
      get state(){ return state; },
      current: current, choose: choose, tick: tick, useFreeze: useFreeze, useCompass: useCompass, reset: reset
    };
  }

  function mount(container, game, options){
    var opts = options || {};
    var engine = createEngine(game);
    var raf = 0, last = 0, destroyed = false;
    container.replaceChildren();
    var box = el('div', 'pc-game');
    var status = el('div', 'pc-status');
    var lane = el('div', 'pc-lane');
    var penguin = el('div', 'pc-penguin');
    var body = el('span', 'pc-penguin-body', '🐧');
    var bubble = el('span', 'pc-bubble');
    penguin.appendChild(bubble); penguin.appendChild(body);
    lane.appendChild(penguin);
    var colonies = el('div', 'pc-colonies');
    var buttons = {};
    game.colonies.forEach(function(colony, index){
      var b = el('button', 'btn secondary pc-colony');
      b.type = 'button';
      b.dataset.colony = colony.key;
      b.appendChild(el('span', 'pc-colony-key', String(index + 1)));
      b.appendChild(el('span', 'pc-colony-label', colony.label));
      b.appendChild(el('span', 'pc-colony-count', '0'));
      b.addEventListener('click', function(){ pick(colony.key); });
      buttons[colony.key] = b;
      colonies.appendChild(b);
    });
    var tools = el('div', 'pc-tools');
    var freezeBtn = el('button', 'btn secondary pc-tool'); freezeBtn.type = 'button';
    var compassBtn = el('button', 'btn secondary pc-tool'); compassBtn.type = 'button';
    freezeBtn.addEventListener('click', function(){ if (engine.useFreeze(performance.now())) flash('Témpano: la fila se frenó.', 'ok'); render(); });
    compassBtn.addEventListener('click', function(){ if (engine.useCompass()) flash('Brújula: te marco la colonia.', 'ok'); render(); });
    tools.appendChild(freezeBtn); tools.appendChild(compassBtn);
    var message = el('div', 'pc-message');
    var retry = el('button', 'btn pc-retry', 'Reintentar'); retry.type = 'button'; retry.hidden = true;
    retry.addEventListener('click', function(){ engine.reset(); retry.hidden = true; message.textContent = ''; message.className = 'pc-message'; last = 0; render(); loop(); });
    box.appendChild(status); box.appendChild(lane); box.appendChild(colonies); box.appendChild(tools); box.appendChild(message); box.appendChild(retry);
    container.appendChild(box);

    function flash(text, kind){ message.textContent = text; message.className = 'pc-message show ' + (kind || ''); }
    function render(){
      var s = engine.state, now = performance.now();
      status.textContent = 'En la colonia: ' + s.placed + '/' + game.penguins.length + ' · Errores: ' + s.mistakes + '/' + game.mistakesAllowed;
      var cur = engine.current();
      penguin.hidden = !cur || s.over || s.won;
      if (cur) bubble.textContent = cur.text;
      penguin.style.left = (90 - Math.min(1, s.progress) * 80) + '%';
      penguin.classList.toggle('pc-frozen', now < s.frozenUntil);
      lane.classList.toggle('pc-lane-frozen', now < s.frozenUntil);
      freezeBtn.textContent = '🧊 Témpano (' + s.freezes + ')';
      freezeBtn.disabled = s.freezes < 1 || s.over || s.won;
      compassBtn.textContent = '🧭 Brújula (' + s.compasses + ')';
      compassBtn.disabled = s.compasses < 1 || s.over || s.won || s.compassOn;
      Object.keys(buttons).forEach(function(key){
        buttons[key].classList.toggle('pc-hint', Boolean(s.compassOn && cur && cur.colony === key));
        buttons[key].querySelector('.pc-colony-count').textContent = String(s.perColony[key] || 0);
        buttons[key].disabled = s.over || s.won;
      });
    }
    function handle(result){
      if (!result) return;
      if (result.type === 'right') flash(result.earnedFreeze ? '¡Bien! Ganaste un témpano.' : '¡Bien!', 'ok');
      if (result.type === 'wrong') flash('Esa no es su colonia. Vuelve a la fila.', 'bad');
      if (result.type === 'missed') flash('Se te pasó. Vuelve a la fila.', 'bad');
      if (result.type === 'lost') { flash('La fila se dispersó. Pedile ayuda a A.R.I.A. y probá otra vez.', 'bad'); retry.hidden = false; }
      if (result.type === 'won') { flash('¡Todos en su colonia!', 'ok'); if (typeof opts.onWin === 'function') opts.onWin(game.penguins.length); }
      if (typeof opts.onEvent === 'function') opts.onEvent(result, engine.state);
    }
    function pick(key){ handle(engine.choose(key)); render(); }
    function visible(){ return container.isConnected && container.offsetParent !== null; }
    function loop(){
      if (destroyed) return;
      raf = requestAnimationFrame(function(now){
        if (destroyed) return;
        var delta = last ? Math.min(100, now - last) : 0; last = now;
        if (visible()) handle(engine.tick(delta, now)); else last = 0;
        render();
        if (!engine.state.over && !engine.state.won) loop();
      });
    }
    function onKey(event){
      if (!visible()) return;
      var index = Number(event.key) - 1;
      if (Number.isInteger(index) && game.colonies[index]) { event.preventDefault(); pick(game.colonies[index].key); }
    }
    document.addEventListener('keydown', onKey);
    render(); loop();
    return {
      engine: engine,
      destroy: function(){ destroyed = true; cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); }
    };
  }

  root.CRIOS_PENGUIN_COLONIES = Object.freeze({mount: mount, createEngine: createEngine, FREEZE_MS: FREEZE_MS, STREAK_FOR_FREEZE: STREAK_FOR_FREEZE});
})(typeof window !== 'undefined' ? window : this);

;
/* ---- js/runtime/minigames/base-games-logic.js ---- */
/* CRIOS — lógica de los juegos de la base que sirven para cualquier asignatura
 *
 * Tres formatos, sin DOM, para que el handler, el registro del juego, la vista y
 * las pruebas usen exactamente las mismas reglas:
 *   ordenar  → "Ordená y ejecutá": tarjetas que se ponen en orden; la máquina
 *              se traba en el primer paso fuera de lugar y explica por qué.
 *   repartir → "Repartí en la base": cosas que van a módulos con su regla; al
 *              cerrar las escotillas se explica la primera mal ubicada.
 *   escoba   → "La escoba": la carta de la mano más cartas de la mesa tienen que
 *              llegar justo al objetivo. Modos: numero (enteros, fracciones o
 *              decimales con coma), ion (cargas que suman 0 y forman un
 *              compuesto binario), vector (componentes que suman (0; 0)) y
 *              energia (velocidad abajo + calor por roce = energía arriba).
 *   invernadero → "El invernadero": en una cuadrícula de 1 m se marca un
 *              rectángulo que tenga la superficie pedida y cuyo borde alcance
 *              con el caño disponible (o el más grande posible con ese caño).
 *   viveres  → "Víveres a la cumbre": h(x) = −x² + b·x; el alumno elige b para
 *              que la caja caiga en el refugio (x = b), pase por el dron en la
 *              cima (x = b/2) o las dos cosas.
 *
 * validar(formato, juego) devuelve la lista de problemas (vacía si está bien):
 * la usan el handler y el formulario del docente, así que los mensajes están en
 * castellano. Cada ronda de La escoba se valida buscando al menos una escoba.
 */
(function(root){
  'use strict';

  var FORMATOS = Object.freeze({ordenar: 'minijuego-ordenar', repartir: 'minijuego-repartir', escoba: 'minijuego-escoba', invernadero: 'minijuego-invernadero', viveres: 'minijuego-viveres'});
  var KIND = Object.freeze({ordenar: 'base-sequence', repartir: 'base-sort', escoba: 'base-escoba', invernadero: 'base-greenhouse', viveres: 'base-launcher'});
  var MODOS = Object.freeze(['numero', 'ion', 'vector', 'energia']);
  var LIMITES = Object.freeze({texto: 80, porque: 240, pasosMin: 3, pasosMax: 8, modulosMin: 2, modulosMax: 3, cosasMin: 4, cosasMax: 12,
    rondasMin: 1, rondasMax: 5, mesaMin: 3, mesaMax: 8});

  function texto(v, max){ return typeof v === 'string' && v.trim() !== '' && v.length <= (max || LIMITES.texto) && !/[<>{}]/.test(v); }
  function esObjeto(v){ return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }
  function claves(obj, permitidas, requeridas){
    if (!esObjeto(obj)) return false;
    var ks = Object.keys(obj);
    return ks.every(function(k){ return permitidas.indexOf(k) !== -1; }) && (requeridas || permitidas).every(function(k){ return ks.indexOf(k) !== -1; });
  }

  // ---------- Números racionales (para el modo numero) ----------
  function mcd(a, b){ a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function frac(n, d){ d = d === undefined ? 1 : d; if (d < 0) { n = -n; d = -d; } var g = mcd(n, d); return [n / g, d / g]; }
  function sumar(a, b){ return frac(a[0] * b[1] + b[0] * a[1], a[1] * b[1]); }
  // "3", "-2", "1/4", "0,25", "0.125" → [num, den]; cualquier otra cosa → null.
  function leerNumero(valor){
    var s = String(valor === undefined || valor === null ? '' : valor).trim().replace('−', '-');
    var m = /^(-?\d{1,6})\s*\/\s*(\d{1,6})$/.exec(s);
    if (m) return Number(m[2]) === 0 ? null : frac(Number(m[1]), Number(m[2]));
    m = /^(-?)(\d{1,6})(?:[.,](\d{1,4}))?$/.exec(s);
    if (!m) return null;
    var dec = m[3] || '', den = Math.pow(10, dec.length), num = Number(m[2]) * den + (dec ? Number(dec) : 0);
    return frac(m[1] ? -num : num, den);
  }
  function verFraccion(r){ var x = frac(r[0], r[1]); var t = x[1] === 1 ? String(x[0]) : x[0] + '/' + x[1]; return t.replace('-', '−'); }

  var SUB = '₀₁₂₃₄₅₆₇₈₉';
  function subindice(n){ return n === 1 ? '' : String(n).split('').map(function(c){ return SUB[Number(c)]; }).join(''); }

  // ---------- Validación ----------
  function validarOrdenar(j, p){
    if (!claves(j, ['steps'])) { p.push('El juego tiene que traer solo la lista de pasos.'); return; }
    if (!Array.isArray(j.steps) || j.steps.length < LIMITES.pasosMin || j.steps.length > LIMITES.pasosMax) { p.push('Tiene que haber entre ' + LIMITES.pasosMin + ' y ' + LIMITES.pasosMax + ' pasos.'); return; }
    var vistos = {};
    j.steps.forEach(function(s, i){
      var n = 'Paso ' + (i + 1);
      if (!claves(s, ['text', 'why', 'reveal'], ['text', 'why'])) { p.push(n + ': tiene datos de más o de menos.'); return; }
      if (!texto(s.text)) p.push(n + ': escribí el texto de la tarjeta (hasta ' + LIMITES.texto + ' caracteres, sin < > { }).');
      if (!texto(s.why, LIMITES.porque)) p.push(n + ': escribí por qué va en ese lugar; es lo que lee el alumno si se equivoca.');
      if (s.reveal !== undefined && !texto(s.reveal, 30)) p.push(n + ': el dato que se revela al acertar es inválido.');
      var k = texto(s.text) ? s.text.trim().toLowerCase() : '';
      if (k && vistos[k]) p.push(n + ': repite el texto de otra tarjeta; así no se pueden distinguir.');
      vistos[k] = true;
    });
  }
  function validarRepartir(j, p){
    if (!claves(j, ['bins', 'items'])) { p.push('El juego tiene que traer los módulos y las cosas para repartir.'); return; }
    var keys = [];
    if (!Array.isArray(j.bins) || j.bins.length < LIMITES.modulosMin || j.bins.length > LIMITES.modulosMax) p.push('Tiene que haber entre ' + LIMITES.modulosMin + ' y ' + LIMITES.modulosMax + ' módulos.');
    else j.bins.forEach(function(b, i){
      var n = 'Módulo ' + (i + 1);
      if (!claves(b, ['key', 'label', 'rule']) || !/^[a-z][a-z0-9-]{0,30}$/.test(b.key || '') || keys.indexOf(b.key) !== -1) { p.push(n + ': le falta un identificador propio.'); return; }
      keys.push(b.key);
      if (!texto(b.label, 40)) p.push(n + ': escribí el nombre del módulo (hasta 40 caracteres).');
      if (!texto(b.rule, 120)) p.push(n + ': escribí la regla del módulo (hasta 120 caracteres).');
    });
    if (!Array.isArray(j.items) || j.items.length < LIMITES.cosasMin || j.items.length > LIMITES.cosasMax) { p.push('Tiene que haber entre ' + LIMITES.cosasMin + ' y ' + LIMITES.cosasMax + ' cosas para repartir.'); return; }
    var vistos = {};
    j.items.forEach(function(it, i){
      var n = 'Cosa ' + (i + 1);
      if (!claves(it, ['text', 'bin', 'why'])) { p.push(n + ': tiene datos de más o de menos.'); return; }
      if (!texto(it.text, 40)) p.push(n + ': escribí su nombre (hasta 40 caracteres).');
      if (keys.indexOf(it.bin) === -1) p.push(n + ': elegí a qué módulo va.');
      if (!texto(it.why, LIMITES.porque)) p.push(n + ': escribí por qué va en ese módulo; es lo que lee el alumno si se equivoca.');
      var k = texto(it.text, 40) ? it.text.trim().toLowerCase() : '';
      if (k && vistos[k]) p.push(n + ': repite el nombre de otra cosa.');
      vistos[k] = true;
    });
    keys.forEach(function(k, i){ if (!j.items.some(function(it){ return it.bin === k; })) p.push('Módulo ' + (i + 1) + ': ninguna cosa va ahí; cada módulo necesita al menos una.'); });
  }

  // Lee el valor de una carta según el modo; null si no se puede.
  function valorCarta(modo, c, esMano){
    if (modo === 'numero') return leerNumero(c.value);
    if (modo === 'ion') return Number.isInteger(c.value) && c.value !== 0 && Math.abs(c.value) <= 4 && /^[A-Z][a-z]?$/.test(c.symbol || '') ? c.value : null;
    if (modo === 'vector') return Array.isArray(c.value) && c.value.length === 2 && c.value.every(function(n){ return Number.isInteger(n) && Math.abs(n) <= 20; }) ? c.value : null;
    if (modo === 'energia') {
      if (!Number.isFinite(c.value) || c.value < 0 || c.value > 100000) return null;
      if (esMano) return c.value;
      return c.kind === 'ec' || c.kind === 'calor' ? c.value : null;
    }
    return null;
  }
  function clavesCarta(modo, esMano){
    if (modo === 'ion') return [['text', 'value', 'symbol'], ['text', 'value', 'symbol']];
    if (modo === 'energia' && !esMano) return [['text', 'value', 'kind'], ['text', 'value', 'kind']];
    if (modo === 'energia') return [['text', 'value', 'label'], ['text', 'value']];
    return [['text', 'value'], ['text', 'value']];
  }

  function validarEscoba(j, p){
    if (!claves(j, ['mode', 'target', 'goalText', 'rounds'])) { p.push('El juego tiene que traer el modo, el objetivo y las rondas.'); return; }
    if (MODOS.indexOf(j.mode) === -1) { p.push('El modo de La escoba es inválido.'); return; }
    if (!texto(j.goalText, 40)) p.push('Escribí cómo se muestra el objetivo (hasta 40 caracteres).');
    var objetivoOk = j.mode === 'numero' ? Boolean(leerNumero(j.target)) : j.target === '0';
    if (!objetivoOk) p.push(j.mode === 'numero' ? 'El objetivo tiene que ser un número: entero, fracción (3/4) o decimal con coma (0,5).' : 'En este modo el objetivo es 0.');
    if (!Array.isArray(j.rounds) || j.rounds.length < LIMITES.rondasMin || j.rounds.length > LIMITES.rondasMax) { p.push('Tiene que haber entre ' + LIMITES.rondasMin + ' y ' + LIMITES.rondasMax + ' rondas.'); return; }
    j.rounds.forEach(function(r, i){
      var n = 'Ronda ' + (i + 1);
      if (!claves(r, ['hand', 'table'])) { p.push(n + ': tiene que traer la carta de la mano y las de la mesa.'); return; }
      var ok = true;
      [r.hand].concat(Array.isArray(r.table) ? r.table : []).forEach(function(c, k){
        var esMano = k === 0, ck = clavesCarta(j.mode, esMano), nombre = esMano ? n + ', carta de la mano' : n + ', carta ' + k + ' de la mesa';
        if (!claves(c, ck[0], ck[1]) || !texto(c.text, 24)) { p.push(nombre + ': escribí lo que dice la carta (hasta 24 caracteres).'); ok = false; return; }
        if (valorCarta(j.mode, c, esMano) === null) { p.push(nombre + ': su valor es inválido.'); ok = false; }
        if (c.label !== undefined && !texto(c.label, 24)) { p.push(nombre + ': la etiqueta es inválida.'); ok = false; }
      });
      if (!Array.isArray(r.table) || r.table.length < LIMITES.mesaMin || r.table.length > LIMITES.mesaMax) { p.push(n + ': la mesa tiene que tener entre ' + LIMITES.mesaMin + ' y ' + LIMITES.mesaMax + ' cartas.'); return; }
      if (ok && objetivoOk && !hayEscoba(j, r)) p.push(n + ': ninguna combinación de la mesa llega justo al objetivo. Cambiá alguna carta.');
    });
  }


  // ---------- El invernadero ----------
  var GRILLA = Object.freeze({ancho: 14, alto: 8});
  function hayPiedra(nivel, r){
    return (nivel.rocks || []).some(function(p){ return p[0] >= r.r0 && p[0] <= r.r1 && p[1] >= r.c0 && p[1] <= r.c1; });
  }
  function rectangulos(nivel){
    var out = [];
    for (var h = 1; h <= GRILLA.alto; h += 1) for (var w = 1; w <= GRILLA.ancho; w += 1)
      for (var r0 = 0; r0 + h <= GRILLA.alto; r0 += 1) for (var c0 = 0; c0 + w <= GRILLA.ancho; c0 += 1) {
        var r = {r0: r0, c0: c0, r1: r0 + h - 1, c1: c0 + w - 1};
        if (!hayPiedra(nivel, r)) { out.push({w: w, h: h}); break; }
      }
    return out;
  }
  // Superficie más grande que se puede encerrar con el caño (sin piedras en el medio).
  function areaMaxima(nivel){
    return rectangulos(nivel).filter(function(x){ return 2 * (x.w + x.h) <= nivel.stock; }).reduce(function(m, x){ return Math.max(m, x.w * x.h); }, 0);
  }
  function evaluarInvernadero(nivel, rect){
    if (!rect) return {ok: false, aviso: 'Primero marcá el invernadero en el terreno.'};
    if (hayPiedra(nivel, rect)) return {ok: false, aviso: 'Ese invernadero tapa una piedra. Movelo o cambiá la forma.'};
    var w = rect.c1 - rect.c0 + 1, h = rect.r1 - rect.r0 + 1, area = w * h, per = 2 * (w + h);
    var base = {w: w, h: h, area: area, per: per};
    if (per > nivel.stock) return Object.assign(base, {ok: false, titulo: '¡No alcanzó el caño!',
      cuenta: 'La vuelta: ' + w + ' + ' + h + ' + ' + w + ' + ' + h + ' = ' + per + ' m · hay ' + nivel.stock + ' m',
      texto: nivel.plans ? 'La superficie estaba bien, pero ese borde es muy largo. Probá con el otro plano.' : nivel.area !== null && area === nivel.area ? 'La superficie estaba bien (' + area + ' m²). Buscá otra forma con la misma superficie que tenga menos borde.' : 'Probá una forma con menos borde.'});
    if (nivel.area === null) {
      var max = areaMaxima(nivel);
      if (area < max) return Object.assign(base, {ok: false, titulo: 'Entra, pero se puede más grande', cuenta: w + ' × ' + h + ' = ' + area + ' m² · caño: ' + per + ' m de ' + nivel.stock,
        texto: 'Con los mismos ' + nivel.stock + ' m de caño se puede encerrar más superficie. ¿Qué forma probarías?'});
    } else if (area !== nivel.area) {
      return Object.assign(base, {ok: false, titulo: 'No es la superficie que pidió', cuenta: w + ' × ' + h + ' = ' + area + ' m² · se necesitan ' + nivel.area + ' m²',
        texto: area < nivel.area ? 'Quedó chico: faltan ' + (nivel.area - area) + ' m².' : 'Quedó grande: sobran ' + (area - nivel.area) + ' m². El calefactor no llega a todo.'});
    }
    return Object.assign(base, {ok: true, titulo: '¡Invernadero en marcha!', cuenta: w + ' × ' + h + ' = ' + area + ' m²  ·  caño: ' + per + ' m de ' + nivel.stock});
  }
  function validarInvernadero(j, p){
    if (!claves(j, ['levels'])) { p.push('El juego tiene que traer solo la lista de niveles.'); return; }
    if (!Array.isArray(j.levels) || j.levels.length < 1 || j.levels.length > 6) { p.push('Tiene que haber entre 1 y 6 niveles.'); return; }
    j.levels.forEach(function(n, i){
      var t = 'Nivel ' + (i + 1);
      if (!claves(n, ['name', 'goal', 'area', 'stock', 'rocks', 'plans', 'lesson'], ['name', 'goal', 'area', 'stock', 'rocks'])) { p.push(t + ': tiene datos de más o de menos.'); return; }
      if (!texto(n.name, 30)) p.push(t + ': escribí el nombre del nivel (hasta 30 caracteres).');
      if (!texto(n.goal, 160)) p.push(t + ': escribí qué pide el nivel (hasta 160 caracteres).');
      if (n.lesson !== undefined && !texto(n.lesson, LIMITES.porque)) p.push(t + ': lo que se aprende al ganar es inválido.');
      if (!(n.area === null || (Number.isInteger(n.area) && n.area >= 1 && n.area <= GRILLA.ancho * GRILLA.alto))) { p.push(t + ': la superficie pedida va de 1 a ' + GRILLA.ancho * GRILLA.alto + ' m² (o vacía para "el más grande").'); return; }
      if (!Number.isInteger(n.stock) || n.stock < 4 || n.stock > 2 * (GRILLA.ancho + GRILLA.alto)) { p.push(t + ': los metros de caño van de 4 a ' + 2 * (GRILLA.ancho + GRILLA.alto) + '.'); return; }
      if (!Array.isArray(n.rocks) || n.rocks.length > 40 || n.rocks.some(function(r){ return !Array.isArray(r) || r.length !== 2 || !Number.isInteger(r[0]) || !Number.isInteger(r[1]) || r[0] < 0 || r[0] >= GRILLA.alto || r[1] < 0 || r[1] >= GRILLA.ancho; })) { p.push(t + ': hay piedras fuera del terreno (o más de 40).'); return; }
      if (n.plans !== undefined) {
        if (!Array.isArray(n.plans) || n.plans.length !== 2 || n.area === null) { p.push(t + ': para elegir entre planos hacen falta exactamente 2 planos y una superficie pedida.'); return; }
        var buenos = 0, ok = true;
        n.plans.forEach(function(pl, k){
          if (!claves(pl, ['id', 'who', 'r0', 'c0', 'r1', 'c1']) || !texto(pl.id, 3) || !texto(pl.who, 20) || ![pl.r0, pl.r1].every(function(x){ return Number.isInteger(x) && x >= 0 && x < GRILLA.alto; }) || ![pl.c0, pl.c1].every(function(x){ return Number.isInteger(x) && x >= 0 && x < GRILLA.ancho; }) || pl.r0 > pl.r1 || pl.c0 > pl.c1) { p.push(t + ', plano ' + (k + 1) + ': revisá su nombre, quién lo dibujó y sus esquinas.'); ok = false; return; }
          var ev = evaluarInvernadero(n, pl);
          if (ev.ok) buenos += 1;
          if ((pl.c1 - pl.c0 + 1) * (pl.r1 - pl.r0 + 1) !== n.area) { p.push(t + ', plano ' + (k + 1) + ': tiene que tener la superficie pedida; lo que cambia es el borde.'); ok = false; }
        });
        if (ok && buenos !== 1) p.push(t + ': exactamente uno de los dos planos tiene que alcanzar con el caño.');
        return;
      }
      var posibles = rectangulos(n);
      if (n.area === null) { if (!areaMaxima(n)) p.push(t + ': con ese caño no entra ningún invernadero.'); }
      else if (!posibles.some(function(x){ return x.w * x.h === n.area && 2 * (x.w + x.h) <= n.stock; })) p.push(t + ': no hay ninguna forma con ' + n.area + ' m² cuyo borde alcance con ' + n.stock + ' m de caño. Subí el caño o cambiá la superficie.');
    });
  }

  // ---------- Víveres a la cumbre ----------
  var LANZADOR = Object.freeze({bMin: 1, bMax: 14, xMax: 12});
  function aciertaViveres(nivel, b){
    if (nivel.kind === 'hut') return b === nivel.target;
    if (nivel.kind === 'drone') return b === 2 * nivel.target;
    return b === 2 * nivel.target;
  }
  function evaluarViveres(nivel, b){
    if (aciertaViveres(nivel, b)) return {ok: true};
    if (nivel.kind === 'hut') return {ok: false, titulo: b < nivel.target ? 'Se quedó corta' : 'Se pasó',
      texto: 'Con ' + b + ' en el lanzador, la caja cayó en x = ' + b + '. El refugio está en x = ' + nivel.target + '. ¿Notás algo entre los dos números?'};
    var cima = b / 2, cimaTxt = String(cima).replace('.', ',');
    if (nivel.kind === 'drone') return {ok: false, titulo: cima < nivel.target ? 'Pasó antes del dron' : 'Pasó después del dron',
      texto: 'Lo más alto del vuelo quedó en x = ' + cimaTxt + ', a ' + String(b * b / 4).replace('.', ',') + ' m. El dron está en x = ' + nivel.target + '. La cima siempre queda a mitad de camino.'};
    return {ok: false, titulo: 'Casi', texto: 'Cayó en x = ' + b + ' y su cima quedó en x = ' + cimaTxt + '. El refugio está en x = ' + 2 * nivel.target + ' y el dron en x = ' + nivel.target + ': necesitás las dos cosas a la vez.'};
  }
  var VIVERES_TRUCO = 'La caja vuelve al suelo cuando −x² + bx = 0, o sea x · (b − x) = 0: cae en x = b. Y lo más alto queda en la mitad, en x = b ÷ 2.';
  function validarViveres(j, p){
    if (!claves(j, ['levels'])) { p.push('El juego tiene que traer solo la lista de niveles.'); return; }
    if (!Array.isArray(j.levels) || j.levels.length < 1 || j.levels.length > 6) { p.push('Tiene que haber entre 1 y 6 niveles.'); return; }
    j.levels.forEach(function(n, i){
      var t = 'Nivel ' + (i + 1);
      if (!claves(n, ['name', 'goal', 'kind', 'target', 'crates', 'lesson'], ['name', 'goal', 'kind', 'target', 'crates'])) { p.push(t + ': tiene datos de más o de menos.'); return; }
      if (!texto(n.name, 30)) p.push(t + ': escribí el nombre del nivel (hasta 30 caracteres).');
      if (!texto(n.goal, 160)) p.push(t + ': escribí qué pide el nivel (hasta 160 caracteres).');
      if (n.lesson !== undefined && !texto(n.lesson, LIMITES.porque)) p.push(t + ': lo que se aprende al ganar es inválido.');
      if (['hut', 'drone', 'both'].indexOf(n.kind) === -1) { p.push(t + ': elegí el objetivo: refugio, dron o los dos.'); return; }
      if (n.kind === 'hut' && !(Number.isInteger(n.target) && n.target >= 2 && n.target <= LANZADOR.xMax)) p.push(t + ': el refugio va de x = 2 a x = ' + LANZADOR.xMax + '.');
      if (n.kind !== 'hut' && !(Number.isInteger(n.target) && n.target >= 1 && n.target <= LANZADOR.xMax / 2)) p.push(t + ': el dron va de x = 1 a x = ' + LANZADOR.xMax / 2 + ' (el refugio queda al doble).');
      if (!Number.isInteger(n.crates) || n.crates < 1 || n.crates > 5) p.push(t + ': las cajas por intento van de 1 a 5.');
    });
  }

  function validar(formato, juego){
    var p = [];
    if (formato === 'ordenar') validarOrdenar(juego, p);
    else if (formato === 'repartir') validarRepartir(juego, p);
    else if (formato === 'escoba') validarEscoba(juego, p);
    else if (formato === 'invernadero') validarInvernadero(juego, p);
    else if (formato === 'viveres') validarViveres(juego, p);
    else p.push('Formato desconocido.');
    return p;
  }

  // ---------- La escoba: evaluar una jugada ----------
  // Devuelve {ok, texto}: texto es la explicación del cartel (acierto o error).
  function evaluarEscoba(j, ronda, elegidas){
    var mesa = elegidas.map(function(i){ return ronda.table[i]; });
    if (!mesa.length) return {ok: false, vacio: true, texto: 'Elegí al menos una carta de la mesa para juntar con la tuya.'};
    if (j.mode === 'numero') {
      var todas = [ronda.hand].concat(mesa);
      var total = todas.reduce(function(s, c){ return sumar(s, leerNumero(c.value)); }, frac(0));
      var obj = leerNumero(j.target), dif = sumar(obj, [-total[0], total[1]]);
      if (dif[0] > 0) return {ok: false, texto: 'Te dio ' + verFraccion(total) + ': te falta ' + verFraccion(dif) + ' para llegar a ' + verFraccion(obj) + '.' + (total[1] !== 1 || obj[1] !== 1 ? ' Pasá las cartas a un mismo denominador para comparar.' : '')};
      if (dif[0] < 0) return {ok: false, texto: 'Te dio ' + verFraccion(total) + ': te pasaste por ' + verFraccion([-dif[0], dif[1]]) + '. Sacá alguna carta o cambiala por una más chica.'};
      return {ok: true, texto: todas.map(function(c){ return c.text; }).join(' + ') + ' = ' + verFraccion(obj) + '.'};
    }
    if (j.mode === 'ion') {
      var iones = [ronda.hand].concat(mesa), carga = 0, cat = {}, an = {};
      iones.forEach(function(c){ carga += c.value; var b = c.value > 0 ? cat : an; b[c.symbol] = (b[c.symbol] || 0) + 1; });
      var cn = Object.keys(cat), anl = Object.keys(an);
      if (carga > 0) return {ok: false, texto: 'La carga total quedó +' + carga + ': sobra carga positiva. Falta sumar aniones, que tienen carga negativa.'};
      if (carga < 0) return {ok: false, texto: 'La carga total quedó −' + (-carga) + ': sobra carga negativa. Sacá algún anión o sumá un catión.'};
      if (!anl.length || !cn.length) return {ok: false, texto: 'Un compuesto iónico necesita un catión y un anión.'};
      if (anl.length > 1) return {ok: false, texto: 'La carga da 0, pero mezclaste dos aniones distintos (' + anl.join(' y ') + '). En estos compuestos binarios va un solo tipo de anión.'};
      if (cn.length > 1) return {ok: false, texto: 'La carga da 0, pero mezclaste dos cationes distintos (' + cn.join(' y ') + '). En estos compuestos binarios va un solo tipo de catión.'};
      return {ok: true, texto: 'Se formó ' + cn[0] + subindice(cat[cn[0]]) + anl[0] + subindice(an[anl[0]]) + ': ' + iones.map(function(c){ return c.text; }).join(' + ') + ' da carga 0.'};
    }
    if (j.mode === 'vector') {
      var vs = [ronda.hand].concat(mesa), x = 0, y = 0;
      vs.forEach(function(c){ x += c.value[0]; y += c.value[1]; });
      if (x || y) {
        var parte = function(eje, n, pos, neg){ if (!n) return 'en ' + eje + ' quedó 0'; var a = Math.abs(n); return 'en ' + eje + ' ' + (a === 1 ? 'sobra ' : 'sobran ') + a + ' N hacia ' + (n > 0 ? pos : neg); };
        var neg = function(n){ return n < 0 ? '−' + (-n) : String(n); };
        return {ok: false, texto: 'La fuerza neta quedó (' + neg(x) + '; ' + neg(y) + '): ' + parte('x', x, 'la derecha', 'la izquierda') + ' y ' + parte('y', y, 'arriba', 'abajo') + '. Cada componente tiene que dar 0 por separado.'};
      }
      return {ok: true, texto: vs.map(function(c){ return c.text; }).join(' + ') + ' = (0; 0): queda en equilibrio.'};
    }
    // energia
    var arriba = ronda.hand.value, abajo = mesa.reduce(function(s, c){ return s + c.value; }, 0);
    var ecs = mesa.filter(function(c){ return c.kind === 'ec'; });
    if (ecs.length > 1) return {ok: false, texto: 'Elegiste dos velocidades para abajo (' + ecs.map(function(c){ return c.text; }).join(' y ') + '): llega con una sola.'};
    if (!ecs.length) return {ok: false, texto: 'Falta decir con qué velocidad llega abajo: elegí una carta de velocidad.'};
    if (abajo < arriba) return {ok: false, texto: 'Abajo contaste ' + abajo + ' J, pero arriba había ' + arriba + ' J: faltan ' + (arriba - abajo) + ' J. La energía no desaparece: ¿adónde fue el resto?'};
    if (abajo > arriba) return {ok: false, texto: 'Abajo contaste ' + abajo + ' J, pero arriba había solo ' + arriba + ' J: sobran ' + (abajo - arriba) + ' J. No se puede crear energía.'};
    return {ok: true, texto: 'Arriba: ' + arriba + ' J. Abajo: ' + mesa.map(function(c){ return c.value + ' J ' + (c.kind === 'ec' ? 'de cinética (' + c.text + ')' : 'de calor por roce'); }).join(' + ') + ' = ' + abajo + ' J. La energía se conservó.'};
  }
  function hayEscoba(j, ronda){
    var n = ronda.table.length;
    for (var mask = 1; mask < (1 << n); mask += 1) {
      var elegidas = [];
      for (var i = 0; i < n; i += 1) if (mask & (1 << i)) elegidas.push(i);
      if (evaluarEscoba(j, ronda, elegidas).ok) return true;
    }
    return false;
  }

  // ---------- Ordená y Repartí: evaluar ----------
  // Ordená: secuencia de índices (en el orden correcto, el paso i es el índice i).
  function primerPasoMal(secuencia){ for (var i = 0; i < secuencia.length; i += 1) if (secuencia[i] !== i) return i; return -1; }
  function malUbicadas(juego, ubicacion){ return juego.items.map(function(_, i){ return i; }).filter(function(i){ return ubicacion[i] !== undefined && ubicacion[i] !== juego.items[i].bin; }); }

  // ---------- Generar y armar el contenido ----------
  function barajar(n, random){
    var orden = [];
    for (var i = 0; i < n; i += 1) orden.push(i);
    for (var k = n - 1; k > 0; k -= 1) {
      var s = random();
      if (!(s >= 0 && s < 1)) throw new Error('RNG must return a finite value in [0, 1).');
      var r = Math.floor(s * (k + 1)), t = orden[k]; orden[k] = orden[r]; orden[r] = t;
    }
    // Nunca mostrar los pasos ya ordenados: si salió así, se rota uno.
    if (orden.every(function(v, i){ return v === i; }) && n > 1) orden.push(orden.shift());
    return orden;
  }
  // Valores generados para cada variante (el orden en que se muestran las cosas).
  function generar(formato, juego, random){
    if (formato === 'ordenar') return {order: barajar(juego.steps.length, random)};
    if (formato === 'repartir') return {order: barajar(juego.items.length, random)};
    if (formato === 'invernadero' || formato === 'viveres') return {};
    return {tables: juego.rounds.map(function(r){ return barajar(r.table.length, random); })};
  }
  function esperado(formato, juego){
    if (formato === 'ordenar') return juego.steps.length;
    if (formato === 'repartir') return juego.items.length;
    if (formato === 'invernadero' || formato === 'viveres') return juego.levels.length;
    return juego.rounds.length;
  }
  function copia(v){ return JSON.parse(JSON.stringify(v)); }
  // content.game que recibe la vista del alumno.
  function contenidoJuego(formato, juego, presentacion, valores){
    var base = {kind: KIND[formato], instructions: presentacion.instructions, statement: presentacion.statement};
    if (formato === 'ordenar') { base.steps = copia(juego.steps); base.order = valores.order.slice(); return base; }
    if (formato === 'repartir') { base.bins = copia(juego.bins); base.items = copia(juego.items); base.order = valores.order.slice(); return base; }
    if (formato === 'invernadero' || formato === 'viveres') { base.levels = copia(juego.levels); return base; }
    base.mode = juego.mode; base.target = juego.target; base.goalText = juego.goalText;
    base.rounds = juego.rounds.map(function(r, i){
      var orden = valores.tables && valores.tables[i] ? valores.tables[i] : r.table.map(function(_, k){ return k; });
      return {hand: copia(r.hand), table: orden.map(function(k){ return copia(r.table[k]); })};
    });
    return base;
  }
  function formatoDeKind(kind){ return Object.keys(KIND).filter(function(f){ return KIND[f] === kind; })[0] || null; }

  root.CRIOS_BASE_GAMES_LOGIC = Object.freeze({
    FORMATOS: FORMATOS, KIND: KIND, MODOS: MODOS, LIMITES: LIMITES,
    validar: validar, generar: generar, esperado: esperado, contenidoJuego: contenidoJuego, formatoDeKind: formatoDeKind,
    evaluarEscoba: evaluarEscoba, hayEscoba: hayEscoba,
    GRILLA: GRILLA, LANZADOR: LANZADOR, evaluarInvernadero: evaluarInvernadero, areaMaxima: areaMaxima, evaluarViveres: evaluarViveres, aciertaViveres: aciertaViveres, VIVERES_TRUCO: VIVERES_TRUCO, primerPasoMal: primerPasoMal, malUbicadas: malUbicadas,
    leerNumero: leerNumero, verFraccion: verFraccion
  });
})(typeof window !== 'undefined' ? window : this);

;
/* ---- js/runtime/missions/base-games-handler.js ---- */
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

;
/* ---- js/runtime/minigames/base-games-view.js ---- */
/* CRIOS — vista de los juegos de la base: Ordená y ejecutá, Repartí en la base y La escoba
 *
 * mount(host, game, {onWin, onEvent}) dibuja el juego que indique game.kind
 * (base-sequence, base-sort, base-escoba, base-greenhouse o base-launcher) y devuelve {engine, destroy}.
 * Arriba van las instrucciones, después A.R.I.A. (que cambia de frase y se
 * mueve mientras habla) y debajo el tablero. Cada error muestra un cartel que
 * explica qué pasó; al terminar se llama onWin(cantidad) con la cantidad de
 * pasos, cosas o rondas, que es la respuesta esperada de la misión.
 *
 * createEngine(game) es la lógica sin DOM, para las pruebas.
 */
(function(root){
  'use strict';
  var L = root.CRIOS_BASE_GAMES_LOGIC;

  // ---------- Motores ----------
  function sequenceEngine(game){
    var state;
    function reset(){ state = {program: [], locked: 0, tries: 0, won: false}; }
    reset();
    return {
      get state(){ return state; },
      pending: function(){ return game.order.filter(function(i){ return state.program.indexOf(i) === -1; }); },
      add: function(i){ if (state.won || state.program.indexOf(i) !== -1 || !game.steps[i]) return false; state.program.push(i); return true; },
      remove: function(pos){ if (state.won || pos < state.locked || pos >= state.program.length) return false; state.program.splice(pos, 1); return true; },
      run: function(){
        if (state.won) return {type: 'ignored'};
        if (state.program.length < game.steps.length) return {type: 'incomplete', missing: game.steps.length - state.program.length};
        state.tries += 1;
        var bad = L.primerPasoMal(state.program);
        if (bad === -1) { state.locked = state.program.length; state.won = true; return {type: 'won'}; }
        var wrong = state.program[bad];
        state.locked = bad;
        state.program = state.program.slice(0, bad);
        return {type: 'wrong', position: bad, step: game.steps[wrong], expected: game.steps[bad]};
      },
      reset: reset
    };
  }
  function sortEngine(game){
    var state;
    function reset(){ state = {placed: {}, locked: {}, tries: 0, won: false}; }
    reset();
    return {
      get state(){ return state; },
      put: function(i, bin){ if (state.won || state.locked[i] || !game.items[i] || !game.bins.some(function(b){ return b.key === bin; })) return false; state.placed[i] = bin; return true; },
      takeBack: function(i){ if (state.won || state.locked[i]) return false; delete state.placed[i]; return true; },
      check: function(){
        if (state.won) return {type: 'ignored'};
        var missing = game.items.length - Object.keys(state.placed).length;
        if (missing) return {type: 'incomplete', missing: missing};
        state.tries += 1;
        var wrong = L.malUbicadas(game, state.placed);
        game.items.forEach(function(_, i){ if (wrong.indexOf(i) === -1) state.locked[i] = true; });
        if (!wrong.length) { state.won = true; return {type: 'won'}; }
        var first = wrong[0];
        var label = function(key){ return game.bins.filter(function(b){ return b.key === key; })[0].label; };
        var result = {type: 'wrong', count: wrong.length, item: game.items[first], putIn: label(state.placed[first]), belongs: label(game.items[first].bin)};
        wrong.forEach(function(i){ delete state.placed[i]; });
        return result;
      },
      reset: reset
    };
  }
  function escobaEngine(game){
    var state;
    function reset(){ state = {round: 0, chosen: [], tries: 0, won: false, done: []}; }
    reset();
    return {
      get state(){ return state; },
      current: function(){ return game.rounds[state.round] || null; },
      toggle: function(i){
        var r = game.rounds[state.round];
        if (state.won || !r || !r.table[i]) return false;
        var at = state.chosen.indexOf(i);
        if (at === -1) state.chosen.push(i); else state.chosen.splice(at, 1);
        state.chosen.sort(function(a, b){ return a - b; });
        return true;
      },
      play: function(){
        if (state.won) return {type: 'ignored'};
        var r = game.rounds[state.round];
        var res = L.evaluarEscoba(game, r, state.chosen);
        if (res.vacio) return {type: 'incomplete', text: res.texto};
        state.tries += 1;
        if (!res.ok) return {type: 'wrong', text: res.texto};
        state.done.push(res.texto);
        state.round += 1; state.chosen = [];
        if (state.round >= game.rounds.length) { state.won = true; return {type: 'won', text: res.texto}; }
        return {type: 'right', text: res.texto};
      },
      reset: reset
    };
  }

  function greenhouseEngine(game){
    var state;
    function reset(){ state = {level: 0, a: null, b: null, phase: 'aim', tries: 0, won: false, last: null}; }
    reset();
    function nivel(){ return game.levels[state.level]; }
    function rect(){
      var n = nivel();
      if (state.a && state.b) return {r0: Math.min(state.a[0], state.b[0]), r1: Math.max(state.a[0], state.b[0]), c0: Math.min(state.a[1], state.b[1]), c1: Math.max(state.a[1], state.b[1])};
      if (n.plans && state.plan !== undefined && state.plan !== null) { var pl = n.plans[state.plan]; return {r0: pl.r0, r1: pl.r1, c0: pl.c0, c1: pl.c1}; }
      return null;
    }
    return {
      get state(){ return state; }, nivel: nivel, rect: rect,
      tap: function(r, c){
        var n = nivel();
        if (state.won || state.phase === 'levelWin') return {type: 'ignored'};
        if (n.plans) return {type: 'note', text: 'En este nivel no se dibuja: elegí uno de los dos planos.'};
        if ((n.rocks || []).some(function(p){ return p[0] === r && p[1] === c; })) return {type: 'note', text: 'Ahí hay una piedra.'};
        state.phase = 'aim';
        if (!state.a || state.b) { state.a = [r, c]; state.b = null; return {type: 'corner', first: true}; }
        state.b = [r, c]; return {type: 'corner', first: false};
      },
      choosePlan: function(i){ var n = nivel(); if (!n.plans || !n.plans[i] || state.won || state.phase === 'levelWin') return false; state.plan = i; state.phase = 'aim'; return true; },
      clear: function(){ if (state.phase === 'levelWin' || state.won) return; state.a = null; state.b = null; state.plan = null; state.phase = 'aim'; },
      build: function(){
        if (state.won || state.phase === 'levelWin') return {type: 'ignored'};
        var r = rect();
        if (!r) return {type: 'note', text: nivel().plans ? 'Primero elegí un plano.' : (state.a ? 'Falta la esquina opuesta.' : 'Primero marcá el invernadero en el terreno.')};
        var ev = L.evaluarInvernadero(nivel(), r);
        if (ev.aviso) return {type: 'note', text: ev.aviso};
        state.tries += 1; state.last = ev;
        if (!ev.ok) { state.phase = 'done'; return {type: 'wrong', result: ev}; }
        if (state.level >= game.levels.length - 1) { state.won = true; state.phase = 'won'; return {type: 'won', result: ev}; }
        state.phase = 'levelWin'; return {type: 'level', result: ev};
      },
      next: function(){ if (state.phase !== 'levelWin') return false; state.level += 1; state.a = null; state.b = null; state.plan = null; state.phase = 'aim'; state.last = null; return true; },
      reset: reset
    };
  }
  function launcherEngine(game){
    var state;
    function reset(){ state = {level: 0, b: 4, used: 0, ghosts: [], phase: 'aim', tries: 0, won: false, last: null}; }
    reset();
    function nivel(){ return game.levels[state.level]; }
    return {
      get state(){ return state; }, nivel: nivel,
      setB: function(delta){
        if (state.won || state.phase === 'levelWin') return false;
        if (state.phase === 'out') { state.used = 0; state.ghosts = []; }
        state.b = Math.max(L.LANZADOR.bMin, Math.min(L.LANZADOR.bMax, state.b + delta)); state.phase = 'aim'; return true;
      },
      launch: function(){
        if (state.won || state.phase === 'levelWin') return {type: 'ignored'};
        if (state.phase === 'out') { state.used = 0; state.ghosts = []; }
        var n = nivel(), ev = L.evaluarViveres(n, state.b);
        state.tries += 1; state.used += 1; state.last = {b: state.b, result: ev};
        if (ev.ok) {
          if (state.level >= game.levels.length - 1) { state.won = true; state.phase = 'won'; return {type: 'won', b: state.b}; }
          state.phase = 'levelWin'; return {type: 'level', b: state.b};
        }
        state.ghosts.push(state.b);
        if (state.used >= n.crates) { state.phase = 'out'; return {type: 'out', b: state.b, result: ev}; }
        state.phase = 'miss'; return {type: 'wrong', b: state.b, result: ev};
      },
      next: function(){ if (state.phase !== 'levelWin') return false; state.level += 1; state.used = 0; state.ghosts = []; state.phase = 'aim'; state.last = null; return true; },
      reset: reset
    };
  }
  function createEngine(game){
    if (game.kind === 'base-sequence') return sequenceEngine(game);
    if (game.kind === 'base-sort') return sortEngine(game);
    if (game.kind === 'base-escoba') return escobaEngine(game);
    if (game.kind === 'base-greenhouse') return greenhouseEngine(game);
    if (game.kind === 'base-launcher') return launcherEngine(game);
    throw new Error('Unknown base game: ' + game.kind);
  }
  function total(game){
    if (game.kind === 'base-sequence') return game.steps.length;
    if (game.kind === 'base-sort') return game.items.length;
    if (game.kind === 'base-greenhouse' || game.kind === 'base-launcher') return game.levels.length;
    return game.rounds.length;
  }

  // ---------- Frases de A.R.I.A. ----------
  var LINES = {
    'base-sequence': {
      start: ['Los pasos se mezclaron. Tocalos en el orden en que hay que hacerlos y después ejecutá.', 'Armá el programa de abajo hacia la máquina: el primer paso que toques es el primero que corre.', 'Pensá qué tiene que pasar antes de qué. Si te equivocás, la máquina se traba y te digo dónde.'],
      add: ['Va quedando. ¿Cuál sigue?', 'Bien, agregado. Fijate qué necesita estar hecho antes del próximo.', 'Si te arrepentís, tocá un paso del programa y vuelve a la mesa.', 'Un paso más. No hay apuro.'],
      wrong: ['Uy, se trabó. Mirá el cartel: ahí está el motivo.', 'Los pasos de antes quedaron bien y se guardaron. Seguí desde ahí.', 'No pasa nada, así se depura un programa: paso por paso.', 'Leé por qué no iba ahí y probá de nuevo.'],
      incomplete: ['Todavía faltan pasos en el programa.', 'Para ejecutar tienen que estar todos los pasos.'],
      win: ['¡Corrió entero! Módulo recuperado.', '¡Impecable! Todos los pasos en orden.', '¡Listo! La secuencia funcionó de punta a punta.']
    },
    'base-sort': {
      start: ['Hay que repartir todo en los módulos. Elegí una cosa y después tocá su módulo.', 'Cada módulo tiene su regla escrita. Leela antes de mandar algo ahí.', 'Cuando esté todo repartido, cerrá las escotillas y reviso.'],
      put: ['Anotado. ¿Qué sigue?', 'Bien, va para ahí. Si dudás, releé la regla del módulo.', 'Si te equivocaste, tocá la cosa en el módulo y vuelve a la mesa.', 'Seguimos repartiendo.'],
      wrong: ['Algo quedó mal ubicado y volvió a la mesa. Mirá el cartel.', 'Lo que estaba bien quedó trabado en su lugar. Revisá lo que volvió.', 'Casi. Leé por qué no iba ahí y probá otra vez.', 'Las escotillas no cierran si hay algo fuera de lugar.'],
      incomplete: ['Todavía quedan cosas en la mesa.', 'Repartí todo antes de cerrar las escotillas.'],
      win: ['¡Escotillas cerradas! Todo en su módulo.', '¡Perfecto! La base quedó ordenada.', '¡Listo! Cada cosa está donde tiene que estar.']
    },
    'base-escoba': {
      start: ['Tu carta tiene que llegar justo al objetivo juntándola con cartas de la mesa.', 'Elegí una o varias cartas de la mesa y cantá ¡Escoba! cuando creas que llega justo.', 'No te muestro la suma: hacela vos. Si no llega, te digo cuánto falta o cuánto sobra.'],
      toggle: ['Bien, ¿llega justo?', 'Pensalo antes de cantar.', 'Podés sacar una carta tocándola de nuevo.', 'Fijate el objetivo de arriba.'],
      wrong: ['No llegó justo. Mirá el cartel.', 'Casi. El cartel te dice qué falta o qué sobra.', 'Probá cambiando una sola carta.', 'Respirá y hacé la cuenta de nuevo.'],
      right: ['¡Escoba! Vamos con la próxima mano.', '¡Justo! Nueva mano.', '¡Bien ahí! Seguimos.'],
      incomplete: ['Elegí al menos una carta de la mesa.'],
      win: ['¡Todas las manos hechas! Módulo recuperado.', '¡Escoba en todas! Excelente.', '¡Listo! Llegaste justo en todas las rondas.']
    },
    'base-greenhouse': {
      start: ['Tocá una casilla del terreno: va a ser una esquina. Después tocá la esquina opuesta.', 'Cada casilla es 1 m por 1 m. Pensá qué largo por qué ancho da la superficie pedida.', 'Dos cuentas: la superficie (largo por ancho) y la vuelta del caño (los cuatro lados).'],
      corner1: ['Ahora tocá la esquina opuesta, en diagonal.', 'Mové el mouse y mirá la sombra: así queda tu invernadero.', 'Falta la esquina de enfrente.'],
      corner2: ['Antes de construir: ¿da la superficie? ¿Alcanza el caño para dar la vuelta?', 'Si no te convence, tocá Borrar y probá otra forma.', 'Sumá los cuatro lados, no solo dos.'],
      planStart: ['Hay dos planos con la misma superficie, pero a uno no le alcanza el caño. Elegí el que se puede construir.', 'Lo que cambia entre los dos planos es el borde. Elegí uno y revisalo.'],
      plan: ['Sumá la vuelta completa de ese plano: ¿alcanza el caño?', 'Los dos tienen la misma superficie. Lo que cambia es el borde.', 'Contá lado por lado antes de construir.'],
      note: ['Ojo: leé el cartel.', 'Probá en otro lugar.'],
      wrong: ['No pasa nada, así se aprende. Leé el cartel y probá otra forma.', 'Casi. El cartel te dice qué cuenta no dio.', 'Probá cambiando el largo y el ancho, sin cambiar la superficie.', 'Los ingenieros también prueban varias veces.'],
      level: ['¡Invernadero en marcha! Leé el cartel y pasá al siguiente nivel.', '¡Bien ahí! La Dra. Sosa ya está plantando.', '¡Funcionó! Hay algo para pensar en el cartel.'],
      win: ['¡Todos los invernaderos funcionando! Módulo recuperado.', '¡Excelente! La base tiene verduras para todo el invierno.', '¡Lo lograste en todos los niveles!']
    },
    'base-launcher': {
      start: ['El número amarillo controla el lanzador. Cambialo con − y + y ¡lanzá!', 'La primera caja es para mirar qué pasa. Cada tiro deja una línea punteada.', 'h(x) = −x² + b·x: vos elegís b.'],
      setB: ['Cuando quieras, ¡lanzá!', 'Un número más grande manda la caja más lejos y más alto.', 'Compará con tu tiro anterior: ¿te faltó o te pasaste?'],
      wrong: ['Mirá el cartel: ahí te cuento qué pasó.', 'Casi. Ajustá el número.', 'Cada tiro errado es un dato: ¿qué relación ves entre el número y dónde cae?', 'Mirá dónde cayó y con qué número la tiraste.'],
      out: ['Se terminaron las cajas, pero te explico el truco. Te llegan cajas nuevas.', 'Leé el truco del cartel y probá de nuevo.'],
      level: ['¡Entrega completa! Leé el cartel y pasá al siguiente nivel.', '¡Justo! Ahí está el truco: leé el cartel.', '¡Bien ahí! El refugio tiene víveres.'],
      win: ['¡Todas las entregas hechas! Módulo recuperado.', '¡Excelente! Llegaron todos los víveres.', '¡Lo lograste en todos los niveles!']
    }
  };

  // ---------- DOM ----------
  function el(tag, cls, text){ var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function btn(cls, text, onClick){ var b = el('button', 'btn ' + (cls || ''), text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
  function arrow(v){
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), len = Math.sqrt(v[0] * v[0] + v[1] * v[1]) || 1;
    var ux = v[0] / len, uy = -v[1] / len, x = ux * 16, y = uy * 16, bx = x - ux * 7, by = y - uy * 7;
    s.setAttribute('viewBox', '-20 -20 40 40'); s.setAttribute('class', 'bg-arrow'); s.setAttribute('aria-hidden', 'true');
    var line = document.createElementNS(NS, 'line'), head = document.createElementNS(NS, 'polygon');
    line.setAttribute('x1', String(-x)); line.setAttribute('y1', String(-y)); line.setAttribute('x2', String(bx)); line.setAttribute('y2', String(by));
    head.setAttribute('points', [x, y, bx - uy * 5, by + ux * 5, bx + uy * 5, by - ux * 5].map(function(n){ return n.toFixed(1); }).join(' '));
    s.appendChild(line); s.appendChild(head); return s;
  }

  function mount(container, game, options){
    var opts = options || {};
    var engine = createEngine(game);
    var lines = LINES[game.kind], talk = 0, timer = 0;
    container.replaceChildren();
    var box = el('div', 'bg-game bg-' + game.kind);
    var instructions = el('div', 'bg-instructions', game.instructions || '');
    var aria = el('div', 'bg-aria');
    var face = el('div', 'bg-aria-face', 'A');
    var say = el('div', 'bg-aria-bubble');
    aria.appendChild(face); aria.appendChild(say);
    var board = el('div', 'bg-board');
    var banner = el('div', 'bg-banner'); banner.setAttribute('role', 'status');
    box.appendChild(instructions); box.appendChild(aria); box.appendChild(banner); box.appendChild(board);
    container.appendChild(box);

    function speak(kind){
      var arr = lines[kind] || lines.start;
      say.textContent = arr[talk % arr.length]; talk += 1;
      aria.classList.remove('is-talking'); void aria.offsetWidth; aria.classList.add('is-talking');
      clearTimeout(timer); timer = setTimeout(function(){ aria.classList.remove('is-talking'); }, 1600);
    }
    function show(text, kind){ banner.textContent = text || ''; banner.className = 'bg-banner' + (text ? ' show ' + (kind || '') : ''); }
    function emit(result){ if (typeof opts.onEvent === 'function') opts.onEvent(result, engine.state); }
    function win(){ if (typeof opts.onWin === 'function') opts.onWin(total(game)); }

    // ----- Ordená y ejecutá -----
    function renderSequence(){
      var s = engine.state;
      board.replaceChildren();
      var program = el('ol', 'bg-program');
      for (var p = 0; p < game.steps.length; p += 1) {
        var idx = s.program[p];
        var slot = el('li', 'bg-slot' + (p < s.locked ? ' is-locked' : '') + (idx === undefined ? ' is-empty' : ''));
        slot.appendChild(el('span', 'bg-slot-n', String(p + 1)));
        if (idx !== undefined) {
          var t = el('span', 'bg-slot-text', game.steps[idx].text);
          slot.appendChild(t);
          if (p < s.locked && game.steps[idx].reveal) slot.appendChild(el('span', 'bg-reveal', game.steps[idx].reveal));
          if (p >= s.locked && !s.won) (function(pos){ slot.tabIndex = 0; slot.setAttribute('role', 'button'); slot.title = 'Sacar del programa'; slot.addEventListener('click', function(){ if (engine.remove(pos)) { speak('add'); renderSequence(); } }); })(p);
        }
        program.appendChild(slot);
      }
      var pool = el('div', 'bg-pool');
      engine.pending().forEach(function(i){
        pool.appendChild(btn('secondary bg-card', game.steps[i].text, function(){ if (engine.add(i)) { show(''); speak('add'); renderSequence(); } }));
      });
      board.appendChild(el('div', 'bg-label', 'PROGRAMA'));
      board.appendChild(program);
      if (!s.won) { board.appendChild(el('div', 'bg-label', 'PASOS EN LA MESA · tocalos en orden')); board.appendChild(pool); }
      var run = btn('bg-go', s.won ? 'Ejecutado' : '▶ Ejecutar', function(){
        var r = engine.run(); emit(r);
        if (r.type === 'incomplete') { show('Faltan ' + r.missing + (r.missing === 1 ? ' paso' : ' pasos') + ' en el programa.', 'warn'); speak('incomplete'); }
        if (r.type === 'wrong') { show('Se trabó en el paso ' + (r.position + 1) + ': «' + r.step.text + '» no va ahí. En ese lugar va el paso que cumple esto: ' + r.expected.why, 'bad'); speak('wrong'); }
        if (r.type === 'won') { show('¡La secuencia corrió entera!', 'ok'); speak('win'); win(); }
        renderSequence();
      });
      run.disabled = s.won;
      board.appendChild(run);
    }

    // ----- Repartí en la base -----
    var selected = null;
    function renderSort(){
      var s = engine.state;
      board.replaceChildren();
      var pool = el('div', 'bg-pool');
      game.order.forEach(function(i){
        if (s.placed[i] !== undefined) return;
        var b = btn('secondary bg-card' + (selected === i ? ' is-selected' : ''), game.items[i].text, function(){ selected = selected === i ? null : i; renderSort(); });
        b.setAttribute('aria-pressed', String(selected === i));
        pool.appendChild(b);
      });
      var bins = el('div', 'bg-bins');
      game.bins.forEach(function(bin){
        var mod = el('div', 'bg-bin' + (selected !== null ? ' is-target' : ''));
        var head = btn('bg-bin-head', bin.label, function(){
          if (selected === null) { show('Primero elegí una cosa de la mesa.', 'warn'); return; }
          if (engine.put(selected, bin.key)) { selected = null; show(''); speak('put'); renderSort(); }
        });
        mod.appendChild(head);
        mod.appendChild(el('div', 'bg-bin-rule', bin.rule));
        var list = el('div', 'bg-bin-items');
        game.order.forEach(function(i){
          if (s.placed[i] !== bin.key) return;
          var chip = el('span', 'bg-chip' + (s.locked[i] ? ' is-locked' : ''), game.items[i].text);
          if (!s.locked[i] && !s.won) { chip.tabIndex = 0; chip.setAttribute('role', 'button'); chip.title = 'Devolver a la mesa'; chip.addEventListener('click', function(){ if (engine.takeBack(i)) { speak('put'); renderSort(); } }); }
          list.appendChild(chip);
        });
        mod.appendChild(list);
        bins.appendChild(mod);
      });
      if (!s.won && pool.childNodes.length) { board.appendChild(el('div', 'bg-label', 'EN LA MESA · elegí una y tocá su módulo')); board.appendChild(pool); }
      board.appendChild(bins);
      var check = btn('bg-go', s.won ? 'Escotillas cerradas' : '🔒 Cerrar escotillas', function(){
        var r = engine.check(); emit(r);
        if (r.type === 'incomplete') { show('Quedan ' + r.missing + (r.missing === 1 ? ' cosa' : ' cosas') + ' en la mesa.', 'warn'); speak('incomplete'); }
        if (r.type === 'wrong') { show((r.count === 1 ? 'Una cosa quedó mal ubicada y volvió a la mesa: «' : r.count + ' cosas quedaron mal ubicadas y volvieron a la mesa. Por ejemplo: «') + r.item.text + '» no va en ' + r.putIn + '. ' + r.item.why, 'bad'); speak('wrong'); }
        if (r.type === 'won') { show('¡Todo en su módulo!', 'ok'); speak('win'); win(); }
        renderSort();
      });
      check.disabled = s.won;
      board.appendChild(check);
    }

    // ----- La escoba -----
    function card(c, cls){
      var b = el('span', 'bg-escoba-card ' + (cls || ''));
      var label = c.label || (game.mode === 'energia' && c.kind ? (c.kind === 'ec' ? 'LLEGA ABAJO A' : 'SE PIERDE EN ROCE') : '');
      if (label) b.appendChild(el('span', 'bg-escoba-label', label));
      b.appendChild(el('span', 'bg-escoba-text', c.text));
      if (game.mode === 'vector' && Array.isArray(c.value)) b.appendChild(arrow(c.value));
      return b;
    }
    function renderEscoba(){
      var s = engine.state, r = engine.current();
      board.replaceChildren();
      var goal = el('div', 'bg-goal');
      goal.appendChild(el('span', 'bg-goal-k', 'OBJETIVO'));
      goal.appendChild(el('span', 'bg-goal-v', game.goalText));
      goal.appendChild(el('span', 'bg-goal-r', 'Mano ' + Math.min(s.round + 1, game.rounds.length) + ' de ' + game.rounds.length));
      board.appendChild(goal);
      if (!r) { board.appendChild(el('ul', 'bg-done')); s.done.forEach(function(t){ board.lastChild.appendChild(el('li', '', t)); }); return; }
      board.appendChild(el('div', 'bg-label', game.mode === 'energia' ? 'ARRIBA, EL TRINEO' : 'TU CARTA · siempre entra'));
      board.appendChild(card(r.hand, 'is-hand'));
      board.appendChild(el('div', 'bg-label', game.mode === 'energia' ? 'ABAJO · elegí una velocidad y el calor por roce' : 'LA MESA · elegí las que juntás con tu carta'));
      var table = el('div', 'bg-table');
      r.table.forEach(function(c, i){
        var on = s.chosen.indexOf(i) !== -1;
        var b = el('button', 'bg-escoba-pick' + (on ? ' is-on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
        b.appendChild(card(c));
        b.addEventListener('click', function(){ if (engine.toggle(i)) { speak('toggle'); renderEscoba(); } });
        table.appendChild(b);
      });
      board.appendChild(table);
      board.appendChild(btn('bg-go', '🧹 ¡Escoba!', function(){
        var res = engine.play(); emit(res);
        if (res.type === 'incomplete') { show(res.text, 'warn'); speak('incomplete'); }
        if (res.type === 'wrong') { show(res.text, 'bad'); speak('wrong'); }
        if (res.type === 'right') { show('¡Escoba! ' + res.text, 'ok'); speak('right'); }
        if (res.type === 'won') { show('¡Escoba! ' + res.text, 'ok'); speak('win'); win(); }
        renderEscoba();
      }));
    }


    // ----- El invernadero -----
    var hov = null;
    function renderGreenhouse(){
      var s = engine.state, n = engine.nivel(), G = L.GRILLA, r = engine.rect();
      board.replaceChildren();
      var head = el('div', 'bg-goal');
      head.appendChild(el('span', 'bg-goal-k', 'NIVEL ' + (s.level + 1) + ' DE ' + game.levels.length));
      head.appendChild(el('span', 'bg-goal-v bg-goal-name', n.name));
      head.appendChild(el('span', 'bg-goal-r', 'Caño: ' + n.stock + ' m' + (n.area !== null ? ' · Pide: ' + n.area + ' m²' : '')));
      board.appendChild(head);
      board.appendChild(el('p', 'bg-level-goal', n.goal));
      var preview = r;
      if (!preview && s.a && hov && !n.plans) preview = {r0: Math.min(s.a[0], hov[0]), r1: Math.max(s.a[0], hov[0]), c0: Math.min(s.a[1], hov[1]), c1: Math.max(s.a[1], hov[1])};
      var grid = el('div', 'bg-grid'); grid.setAttribute('role', 'grid'); grid.setAttribute('aria-label', 'Terreno de ' + G.ancho + ' por ' + G.alto + ' metros. Cada casilla es 1 m por 1 m');
      var ok = s.phase === 'levelWin' || s.phase === 'won';
      for (var y = 0; y < G.alto; y += 1) for (var x = 0; x < G.ancho; x += 1) (function(row, col){
        var rock = (n.rocks || []).some(function(p){ return p[0] === row && p[1] === col; });
        var inR = preview && row >= preview.r0 && row <= preview.r1 && col >= preview.c0 && col <= preview.c1;
        var first = s.a && !s.b && s.a[0] === row && s.a[1] === col;
        var cell = el('button', 'bg-cell' + (rock ? ' is-rock' : '') + (inR ? (r ? ' is-in' : ' is-shade') : '') + (inR && ok ? ' is-plant' : '') + (first ? ' is-first' : ''), rock ? '●' : (inR && ok ? '♣' : ''));
        cell.type = 'button'; cell.setAttribute('aria-label', 'Fila ' + (row + 1) + ', columna ' + (col + 1) + (rock ? ', piedra' : ''));
        cell.addEventListener('click', function(){ var res = engine.tap(row, col); hov = null; if (res.type === 'note') { show(res.text, 'warn'); speak('note'); } else if (res.type === 'corner') { show(''); speak(res.first ? 'corner1' : 'corner2'); } renderGreenhouse(); });
        cell.addEventListener('mouseenter', function(){ if (s.a && !s.b && !n.plans) { hov = [row, col]; renderGreenhouseShade(); } });
        grid.appendChild(cell);
      })(y, x);
      board.appendChild(grid);
      var dims = r ? (r.c1 - r.c0 + 1) + ' × ' + (r.r1 - r.r0 + 1) + ' m' : (preview ? (preview.c1 - preview.c0 + 1) + ' × ' + (preview.r1 - preview.r0 + 1) + ' m' : '— × —');
      var bar = el('div', 'bg-bar');
      bar.appendChild(el('span', 'bg-dims', 'Tu plano: ' + dims));
      if (n.plans) n.plans.forEach(function(pl, i){
        var b = btn('secondary' + (s.plan === i ? ' is-selected' : ''), 'Plano ' + pl.id + ' · de ' + pl.who, function(){ if (engine.choosePlan(i)) { show(''); speak('plan'); renderGreenhouse(); } });
        bar.appendChild(b);
      });
      else bar.appendChild(btn('secondary', 'Borrar', function(){ engine.clear(); hov = null; show(''); renderGreenhouse(); }));
      if (s.phase === 'levelWin') bar.appendChild(btn('bg-go', 'Siguiente nivel ›', function(){ engine.next(); show(''); speak(engine.nivel().plans ? 'planStart' : 'start'); renderGreenhouse(); }));
      else {
        var go = btn('bg-go', '¡Construir!', function(){
          var res = engine.build(); emit(res);
          if (res.type === 'note') { show(res.text, 'warn'); speak('note'); }
          if (res.type === 'wrong') { show(res.result.titulo + ' ' + res.result.cuenta + '. ' + res.result.texto, 'bad'); speak('wrong'); }
          if (res.type === 'level' || res.type === 'won') {
            var lesson = engine.nivel().lesson ? ' ' + engine.nivel().lesson : '';
            show(res.result.titulo + ' ' + res.result.cuenta + '.' + lesson, 'ok'); speak(res.type === 'won' ? 'win' : 'level');
            if (res.type === 'won') win();
          }
          renderGreenhouse();
        });
        go.disabled = s.won;
        bar.appendChild(go);
      }
      board.appendChild(bar);
    }
    // Solo la sombra al mover el mouse, sin rearmar todo (si no, se pierde el hover).
    function renderGreenhouseShade(){
      var s = engine.state, G = L.GRILLA, cells = board.querySelectorAll('.bg-cell');
      var pv = s.a && hov ? {r0: Math.min(s.a[0], hov[0]), r1: Math.max(s.a[0], hov[0]), c0: Math.min(s.a[1], hov[1]), c1: Math.max(s.a[1], hov[1])} : null;
      Array.prototype.forEach.call(cells, function(cell, i){
        var row = Math.floor(i / G.ancho), col = i % G.ancho;
        cell.classList.toggle('is-shade', Boolean(pv && row >= pv.r0 && row <= pv.r1 && col >= pv.c0 && col <= pv.c1));
      });
      var d = board.querySelector('.bg-dims');
      if (d && pv) d.textContent = 'Tu plano: ' + (pv.c1 - pv.c0 + 1) + ' × ' + (pv.r1 - pv.r0 + 1) + ' m';
    }

    // ----- Víveres a la cumbre -----
    var flying = 0;
    function curvePath(b, upto){
      var pts = [];
      for (var i = 0; i <= 40; i += 1) { var x = upto * i / 40; pts.push(sx(x).toFixed(1) + ' ' + sy(x * (b - x)).toFixed(1)); }
      return 'M ' + pts.join(' L ');
    }
    function sx(x){ return 30 + x * 40; }
    function sy(h){ return 250 - h * 4.6; }
    function svgEl(tag, attrs){ var n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(attrs).forEach(function(k){ n.setAttribute(k, String(attrs[k])); }); return n; }
    function renderLauncher(flyB, progress){
      var s = engine.state, n = engine.nivel();
      board.replaceChildren();
      var head = el('div', 'bg-goal');
      head.appendChild(el('span', 'bg-goal-k', 'NIVEL ' + (s.level + 1) + ' DE ' + game.levels.length));
      head.appendChild(el('span', 'bg-goal-v bg-goal-name', n.name));
      head.appendChild(el('span', 'bg-goal-r', 'Cajas: ' + Math.max(0, n.crates - (s.phase === 'out' ? n.crates : s.used)) + ' de ' + n.crates));
      board.appendChild(head);
      board.appendChild(el('p', 'bg-level-goal', n.goal));
      var svg = svgEl('svg', {viewBox: '0 0 540 280', class: 'bg-sky', role: 'img', 'aria-label': 'Campo de tiro de 0 a 12 metros'});
      svg.appendChild(svgEl('rect', {x: 0, y: 250, width: 540, height: 30, class: 'bg-ground'}));
      [10, 20, 30].forEach(function(h){ svg.appendChild(svgEl('line', {x1: 0, y1: sy(h), x2: 540, y2: sy(h), class: 'bg-hline'})); var ht = svgEl('text', {x: 4, y: sy(h) - 3, class: 'bg-ghost-t bg-hline-t'}); ht.textContent = h + ' m'; svg.appendChild(ht); });
      for (var x = 0; x <= 12; x += 1) { svg.appendChild(svgEl('line', {x1: sx(x), y1: 250, x2: sx(x), y2: 256, class: 'bg-tick'})); var t = svgEl('text', {x: sx(x), y: 272, class: 'bg-tick-t'}); t.textContent = String(x); svg.appendChild(t); }
      var hutX = n.kind === 'hut' ? n.target : (n.kind === 'both' ? 2 * n.target : null);
      if (hutX !== null) { svg.appendChild(svgEl('rect', {x: sx(hutX) - 13, y: 232, width: 26, height: 18, class: 'bg-hut'})); svg.appendChild(svgEl('polygon', {points: (sx(hutX) - 17) + ',232 ' + sx(hutX) + ',218 ' + (sx(hutX) + 17) + ',232', class: 'bg-roof'})); }
      if (n.kind !== 'hut') { var dy = sy(n.target * n.target); svg.appendChild(svgEl('circle', {cx: sx(n.target), cy: dy, r: 14, class: 'bg-drone-ring'})); svg.appendChild(svgEl('rect', {x: sx(n.target) - 10, y: dy - 5, width: 20, height: 10, rx: 3, class: 'bg-drone'})); }
      s.ghosts.forEach(function(g){ svg.appendChild(svgEl('path', {d: curvePath(g, g), class: 'bg-ghost'})); var gt = svgEl('text', {x: sx(Math.min(g, 12.5)), y: 244, class: 'bg-ghost-t'}); gt.textContent = String(g); svg.appendChild(gt); });
      if (flyB !== undefined) {
        var upto = flyB * progress, hx = upto * (flyB - upto);
        svg.appendChild(svgEl('path', {d: curvePath(flyB, upto), class: 'bg-trail'}));
        svg.appendChild(svgEl('rect', {x: sx(upto) - 7, y: sy(hx) - 7, width: 14, height: 14, rx: 2, class: 'bg-crate'}));
      } else if (s.last && (s.phase === 'levelWin' || s.phase === 'won')) svg.appendChild(svgEl('path', {d: curvePath(s.last.b, s.last.b), class: 'bg-trail'}));
      svg.appendChild(svgEl('rect', {x: 14, y: 238, width: 22, height: 12, rx: 3, class: 'bg-cannon'}));
      board.appendChild(svg);
      var bar = el('div', 'bg-bar bg-formula');
      bar.appendChild(el('span', 'bg-formula-t', 'h(x) = −x² +'));
      var busy = flyB !== undefined;
      var dec = btn('secondary', '−', function(){ if (engine.setB(-1)) { show(''); speak('setB'); renderLauncher(); } }); dec.setAttribute('aria-label', 'Bajar el número del lanzador'); dec.disabled = busy || s.won || s.phase === 'levelWin';
      var out = el('output', 'bg-formula-b', String(s.b)); out.setAttribute('aria-label', 'Número del lanzador');
      var inc = btn('secondary', '+', function(){ if (engine.setB(1)) { show(''); speak('setB'); renderLauncher(); } }); inc.setAttribute('aria-label', 'Subir el número del lanzador'); inc.disabled = dec.disabled;
      bar.appendChild(dec); bar.appendChild(out); bar.appendChild(inc); bar.appendChild(el('span', 'bg-formula-t', '· x'));
      if (s.phase === 'levelWin') bar.appendChild(btn('bg-go', 'Siguiente nivel ›', function(){ engine.next(); show(''); speak('start'); renderLauncher(); }));
      else {
        var go = btn('bg-go', '¡Lanzar!', function(){
          if (flying) return;
          var b = s.b, t0 = 0, reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
          function done(){
            flying = 0;
            var res = engine.launch(); emit(res);
            if (res.type === 'wrong') { show(res.result.titulo + '. ' + res.result.texto, 'bad'); speak('wrong'); }
            if (res.type === 'out') { show(res.result.titulo + '. ' + res.result.texto + ' Se terminaron las cajas: ' + L.VIVERES_TRUCO + ' Te llegan cajas nuevas.', 'bad'); speak('out'); }
            if (res.type === 'level' || res.type === 'won') {
              var lesson = engine.nivel().lesson ? ' ' + engine.nivel().lesson : '';
              show('¡Entrega completa! Con b = ' + res.b + ' la caja cae en x = ' + res.b + ' y su cima queda en x = ' + String(res.b / 2).replace('.', ',') + '.' + lesson, 'ok');
              speak(res.type === 'won' ? 'win' : 'level');
              if (res.type === 'won') win();
            }
            renderLauncher();
          }
          if (reduce) { done(); return; }
          function step(now){
            if (!t0) t0 = now;
            var pgr = Math.min(1, (now - t0) / 900);
            renderLauncher(b, pgr);
            if (pgr < 1) flying = requestAnimationFrame(step); else done();
          }
          flying = requestAnimationFrame(step);
        });
        go.disabled = busy || s.won;
        bar.appendChild(go);
      }
      board.appendChild(bar);
    }
    var render = game.kind === 'base-sequence' ? renderSequence : game.kind === 'base-sort' ? renderSort : game.kind === 'base-greenhouse' ? renderGreenhouse : game.kind === 'base-launcher' ? function(){ renderLauncher(); } : renderEscoba;
    speak(game.kind === 'base-greenhouse' && game.levels[0].plans ? 'planStart' : 'start');
    render();
    return {engine: engine, destroy: function(){ clearTimeout(timer); if (flying) cancelAnimationFrame(flying); flying = 0; container.replaceChildren(); }};
  }

  root.CRIOS_BASE_GAMES = Object.freeze({mount: mount, createEngine: createEngine, total: total, KINDS: Object.freeze(['base-sequence', 'base-sort', 'base-escoba', 'base-greenhouse', 'base-launcher'])});
})(typeof window !== 'undefined' ? window : this);

;
/* ---- js/runtime/missions/mission-materializer.js ---- */
/* CRIOS Runtime Missions - mission materializer */
(function(){
  'use strict';
  var internal=window.__CRIOS_RUNTIME_MISSION_INTERNAL__;if(!internal)throw new Error('Mission modules must load first.');var E=internal.constants.errorCodes;
  var MATERIALIZED_KEYS=['clasificacion','contenido','duracionEstimadaMinutos','ejemploProcedimiento','etiquetas','generar','handlerId','handlerVersion','id','mapa','mensajeAria','narrativa','nombreCorto','numero','tipoActividad','titulo','unidad'];
  function isMaterializedRuntimeMission(value){return internal.isPlainObject(value)&&internal.exactKeys(value,MATERIALIZED_KEYS)&&typeof value.id==='string'&&value.id.trim()&&typeof value.handlerId==='string'&&typeof value.handlerVersion==='string'&&typeof value.generar==='function'&&typeof value.contenido==='function'&&Object.isFrozen(value);}
  function createMissionMaterializer(options){
    var registry=options&&options.registry;if(!registry||typeof registry.get!=='function')throw new Error('A handler registry is required.');
    function validate(spec){var base=internal.validatePublishedMissionSpec(spec);if(!base.valid)return base;var handler=registry.get(spec.handlerId,spec.handlerVersion);if(!handler){var code=registry.list().some(function(item){return item.handlerId===spec.handlerId;})?E.MISSION_HANDLER_VERSION_UNSUPPORTED:E.MISSION_HANDLER_NOT_FOUND;return internal.validationResult([internal.issue(code,'$.handlerId','Exact handler is unavailable.')]);}return handler.validateSpec(spec);}
    function materialize(spec,context){
      var validation=validate(spec);if(!validation.valid)return internal.deepFreeze({success:false,mission:null,error:validation.issues[0],validation:validation});
      var before=JSON.stringify(spec);var handler=registry.get(spec.handlerId,spec.handlerVersion);var mission;
      try{mission=handler.materialize(spec,context||{});}catch(error){return internal.deepFreeze({success:false,mission:null,error:{code:error.code||E.MISSION_MATERIALIZATION_FAILED,severity:'ERROR',path:'$',message:String(error.message||error)},validation:validation});}
      if(JSON.stringify(spec)!==before)return internal.deepFreeze({success:false,mission:null,error:internal.issue(E.MISSION_MATERIALIZATION_FAILED,'$','Handler mutated the spec.'),validation:validation});
      if(!isMaterializedRuntimeMission(mission)||mission.id!==spec.missionId||mission.handlerId!==spec.handlerId||mission.handlerVersion!==spec.handlerVersion)return internal.deepFreeze({success:false,mission:null,error:internal.issue(E.MATERIALIZED_MISSION_INVALID,'$','Materialized mission contract is invalid.'),validation:validation});
      return internal.deepFreeze({success:true,mission:mission,error:null,validation:validation});
    }
    return Object.freeze({validate:validate,materialize:materialize});
  }
  internal.isMaterializedRuntimeMission=isMaterializedRuntimeMission;internal.createMissionMaterializer=createMissionMaterializer;
})();

;
/* ---- js/runtime/missions/mission-handlers-api.js ---- */
/* CRIOS Runtime Missions - public API */
(function(){
  'use strict';
  var internal=window.__CRIOS_RUNTIME_MISSION_INTERNAL__;
  if(!internal||typeof internal.createMissionMaterializer!=='function')throw new Error('Mission materializer must load before API.');
  var defaultRegistry=internal.createRuntimeMissionHandlerRegistry();
  defaultRegistry.register(internal.createDeclarativeAreaHandler());
  if(typeof internal.createDeclarativeChoiceHandler==='function')defaultRegistry.register(internal.createDeclarativeChoiceHandler());
  if(typeof internal.createPenguinColoniesHandler==='function')defaultRegistry.register(internal.createPenguinColoniesHandler());
  if(typeof internal.createBaseGameHandlers==='function')internal.createBaseGameHandlers().forEach(function(h){defaultRegistry.register(h);});
  defaultRegistry.seal();
  function createMissionMaterializer(options){var opts=options&&typeof options==='object'?options:{};return internal.createMissionMaterializer({registry:opts.registry||defaultRegistry});}
  var api={version:'1.0.0',constants:internal.constants,createPublishedMissionSpec:internal.createPublishedMissionSpec,validatePublishedMissionSpec:internal.validatePublishedMissionSpec,isPublishedMissionSpec:internal.isPublishedMissionSpec,createRuntimeMissionHandlerRegistry:internal.createRuntimeMissionHandlerRegistry,createMissionMaterializer:createMissionMaterializer,evaluateExpression:internal.evaluateExpression,isMaterializedRuntimeMission:internal.isMaterializedRuntimeMission,has:function(id,version){return defaultRegistry.has(id,version);},get:function(id,version){return defaultRegistry.get(id,version);},list:function(){return defaultRegistry.list();}};
  window.CRIOS_RUNTIME_MISSION_HANDLERS=internal.deepFreeze(api);
  try{delete window.__CRIOS_RUNTIME_MISSION_INTERNAL__;}catch(ignore){}
})();

;
/* ---- js/base/base-layout-model.js ---- */
/* CRIOS Base Layout — pure model of modules, zones and exercises */
(function(){
  'use strict';

  // A base layout organizes the exercises of a campaign as a tree:
  //   layout -> modules -> zones -> exerciseIds
  // exerciseIds are the missionIds already published in missionOrder, so the
  // flat order keeps working for every existing layer (runtime, live room,
  // results) while new layers can read the tree.
  //
  // Zones open when every zone listed in `requires` is completed. Zones with
  // no requirements are open from the start. A zone is completed when all of
  // its exercises are completed; a module when all of its zones are.

  const VERSION = '1.0.0';
  const SCHEMA_VERSION = '1.0';
  const MAX_ID_LENGTH = 160;
  const MAX_TITLE_LENGTH = 120;
  const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
  const LAYOUT_KEYS = Object.freeze(['schemaVersion', 'modules']);
  const MODULE_KEYS = Object.freeze(['moduleId', 'title', 'zones']);
  const ZONE_KEYS = Object.freeze(['zoneId', 'title', 'exerciseIds', 'requires']);
  const ZONE_STATUS = Object.freeze({LOCKED: 'LOCKED', OPEN: 'OPEN', COMPLETED: 'COMPLETED'});

  function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || Object.getPrototypeOf(prototype) === null;
  }

  function exactKeys(value, expected, label) {
    if (!isPlainObject(value)) throw new Error(label + ' debe ser un objeto plano.');
    const actual = Object.keys(value).sort();
    const wanted = expected.slice().sort();
    if (actual.length !== wanted.length || actual.some((key, index) => key !== wanted[index])) {
      throw new Error(label + ' contiene una forma no permitida.');
    }
  }

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach((key) => freeze(value[key]));
    return Object.freeze(value);
  }

  function normalizedId(value, label) {
    if (typeof value !== 'string' || value !== value.trim() || !value || value.length > MAX_ID_LENGTH || !ID_PATTERN.test(value)) {
      throw new Error(label + ' no es un ID válido.');
    }
    return value;
  }

  function normalizedTitle(value, label) {
    if (typeof value !== 'string' || !value.trim() || value.length > MAX_TITLE_LENGTH) {
      throw new Error(label + ' debe ser un título no vacío de hasta ' + MAX_TITLE_LENGTH + ' caracteres.');
    }
    return value;
  }

  function stringArray(value, label) {
    if (!Array.isArray(value)) throw new Error(label + ' debe ser un arreglo.');
    return value;
  }

  // Throws when the layout is invalid. When missionOrder is given, every
  // exercise must be published and every published mission must appear in
  // exactly one zone.
  function validateBaseLayout(layout, missionOrder) {
    exactKeys(layout, LAYOUT_KEYS, 'BaseLayout');
    if (layout.schemaVersion !== SCHEMA_VERSION) throw new Error('BaseLayout.schemaVersion no es compatible.');
    stringArray(layout.modules, 'BaseLayout.modules');
    if (!layout.modules.length) throw new Error('BaseLayout necesita al menos un módulo.');

    const moduleIds = new Set();
    const zoneIds = new Set();
    const exerciseIds = new Set();

    layout.modules.forEach((module, moduleIndex) => {
      const modulePath = 'modules[' + moduleIndex + ']';
      exactKeys(module, MODULE_KEYS, modulePath);
      normalizedId(module.moduleId, modulePath + '.moduleId');
      normalizedTitle(module.title, modulePath + '.title');
      if (moduleIds.has(module.moduleId)) throw new Error('moduleId duplicado: ' + module.moduleId);
      moduleIds.add(module.moduleId);
      stringArray(module.zones, modulePath + '.zones');
      if (!module.zones.length) throw new Error(modulePath + ' necesita al menos una zona.');

      const localZones = new Set();
      module.zones.forEach((zone, zoneIndex) => {
        const zonePath = modulePath + '.zones[' + zoneIndex + ']';
        exactKeys(zone, ZONE_KEYS, zonePath);
        normalizedId(zone.zoneId, zonePath + '.zoneId');
        normalizedTitle(zone.title, zonePath + '.title');
        if (zoneIds.has(zone.zoneId)) throw new Error('zoneId duplicado: ' + zone.zoneId);
        zoneIds.add(zone.zoneId);
        localZones.add(zone.zoneId);
        stringArray(zone.exerciseIds, zonePath + '.exerciseIds');
        if (!zone.exerciseIds.length) throw new Error(zonePath + ' necesita al menos un ejercicio.');
        zone.exerciseIds.forEach((exerciseId, exerciseIndex) => {
          normalizedId(exerciseId, zonePath + '.exerciseIds[' + exerciseIndex + ']');
          if (exerciseIds.has(exerciseId)) throw new Error('El ejercicio ' + exerciseId + ' está en más de una zona.');
          exerciseIds.add(exerciseId);
        });
        stringArray(zone.requires, zonePath + '.requires');
      });

      // requires: same module, earlier-declared or not, but never itself and acyclic.
      module.zones.forEach((zone, zoneIndex) => {
        const zonePath = modulePath + '.zones[' + zoneIndex + ']';
        const seen = new Set();
        zone.requires.forEach((required) => {
          if (required === zone.zoneId) throw new Error(zonePath + ' no puede requerirse a sí misma.');
          if (!localZones.has(required)) throw new Error(zonePath + ' requiere una zona de otro módulo o inexistente: ' + required);
          if (seen.has(required)) throw new Error(zonePath + ' repite un requisito: ' + required);
          seen.add(required);
        });
      });
      assertAcyclic(module);
      if (!module.zones.some((zone) => zone.requires.length === 0)) {
        throw new Error(modulePath + ' necesita al menos una zona inicial sin requisitos.');
      }
    });

    if (missionOrder !== undefined) {
      stringArray(missionOrder, 'missionOrder');
      const published = new Set(missionOrder);
      exerciseIds.forEach((exerciseId) => {
        if (!published.has(exerciseId)) throw new Error('El ejercicio ' + exerciseId + ' no está publicado en missionOrder.');
      });
      missionOrder.forEach((missionId) => {
        if (!exerciseIds.has(missionId)) throw new Error('La misión publicada ' + missionId + ' no está en ninguna zona.');
      });
    }
    return layout;
  }

  function assertAcyclic(module) {
    const byId = new Map(module.zones.map((zone) => [zone.zoneId, zone]));
    const state = new Map();
    function visit(zoneId) {
      const mark = state.get(zoneId);
      if (mark === 'done') return;
      if (mark === 'visiting') throw new Error('Los requisitos de zonas de ' + module.moduleId + ' forman un ciclo.');
      state.set(zoneId, 'visiting');
      byId.get(zoneId).requires.forEach(visit);
      state.set(zoneId, 'done');
    }
    module.zones.forEach((zone) => visit(zone.zoneId));
  }

  function createBaseLayout(input, missionOrder) {
    const copy = JSON.parse(JSON.stringify(input));
    validateBaseLayout(copy, missionOrder);
    return freeze(copy);
  }

  // Flat exercise order implied by the tree: module order, then zone order,
  // then exercise order. Studio uses it to build missionOrder.
  function flattenExerciseOrder(layout) {
    validateBaseLayout(layout);
    const order = [];
    layout.modules.forEach((module) => module.zones.forEach((zone) => zone.exerciseIds.forEach((id) => order.push(id))));
    return freeze(order);
  }

  // Compatibility for campaigns published before base layouts existed:
  // every mission becomes its own module with a single zone.
  function createLegacyBaseLayout(missionOrder, titles) {
    stringArray(missionOrder, 'missionOrder');
    const names = isPlainObject(titles) ? titles : {};
    const layout = {
      schemaVersion: SCHEMA_VERSION,
      modules: missionOrder.map((missionId) => {
        const title = typeof names[missionId] === 'string' && names[missionId].trim() ? names[missionId].slice(0, MAX_TITLE_LENGTH) : missionId;
        return {
          moduleId: missionId,
          title: title,
          zones: [{zoneId: missionId + '.zona-1', title: title, exerciseIds: [missionId], requires: []}]
        };
      })
    };
    return createBaseLayout(layout, missionOrder);
  }

  // Reads the layout from published content, falling back to the legacy one.
  function resolveBaseLayout(content) {
    const source = isPlainObject(content) ? content : {};
    const manifest = isPlainObject(source.runtimeExecutionManifest) ? source.runtimeExecutionManifest : null;
    const missionOrder = manifest && Array.isArray(manifest.missionOrder) ? manifest.missionOrder : [];
    if (source.baseLayout !== undefined) return createBaseLayout(source.baseLayout, missionOrder);
    const titles = {};
    (Array.isArray(source.missionSpecs) ? source.missionSpecs : []).forEach((spec) => {
      const meta = spec && spec.payload && spec.payload.metadata;
      if (spec && typeof spec.missionId === 'string' && meta && typeof meta.title === 'string') titles[spec.missionId] = meta.title;
    });
    return createLegacyBaseLayout(missionOrder, titles);
  }

  function findModule(layout, moduleId) {
    const module = layout.modules.find((item) => item.moduleId === moduleId);
    if (!module) throw new Error('Módulo inexistente: ' + moduleId);
    return module;
  }

  // Progress of one module given the exercises the group already solved.
  function computeModuleProgress(layout, moduleId, completedExerciseIds) {
    validateBaseLayout(layout);
    stringArray(completedExerciseIds, 'completedExerciseIds');
    const module = findModule(layout, moduleId);
    const solved = new Set(completedExerciseIds);
    const completedZones = new Set();
    module.zones.forEach((zone) => {
      if (zone.exerciseIds.every((id) => solved.has(id))) completedZones.add(zone.zoneId);
    });
    const zones = module.zones.map((zone) => {
      const requirementsMet = zone.requires.every((required) => completedZones.has(required));
      let status = ZONE_STATUS.LOCKED;
      if (requirementsMet) status = completedZones.has(zone.zoneId) ? ZONE_STATUS.COMPLETED : ZONE_STATUS.OPEN;
      return {
        zoneId: zone.zoneId,
        status: status,
        solvedCount: zone.exerciseIds.filter((id) => solved.has(id)).length,
        exerciseCount: zone.exerciseIds.length
      };
    });
    const openExerciseIds = [];
    module.zones.forEach((zone, index) => {
      if (zones[index].status === ZONE_STATUS.OPEN) zone.exerciseIds.forEach((id) => { if (!solved.has(id)) openExerciseIds.push(id); });
    });
    return freeze({
      moduleId: moduleId,
      completed: zones.every((zone) => zone.status === ZONE_STATUS.COMPLETED),
      zones: zones,
      openExerciseIds: openExerciseIds
    });
  }

  // True when the exercise belongs to an open zone of the module, so the
  // player may submit it.
  function isExerciseAvailable(layout, moduleId, exerciseId, completedExerciseIds) {
    return computeModuleProgress(layout, moduleId, completedExerciseIds).openExerciseIds.indexOf(exerciseId) >= 0;
  }

  window.CRIOS_BASE_LAYOUT_MODEL = Object.freeze({
    VERSION,
    SCHEMA_VERSION,
    ZONE_STATUS,
    validateBaseLayout,
    createBaseLayout,
    flattenExerciseOrder,
    createLegacyBaseLayout,
    resolveBaseLayout,
    computeModuleProgress,
    isExerciseAvailable
  });
})();

;
/* ---- js/runtime/publication/runtime-publication-model.js ---- */
/* CRIOS Runtime Executable Publication - model and primitives */
(function(){
  'use strict';

  var internal=window.__CRIOS_RUNTIME_EXECUTABLE_PUBLICATION_INTERNAL__=window.__CRIOS_RUNTIME_EXECUTABLE_PUBLICATION_INTERNAL__||{};
  var ERROR_CODES=Object.freeze({
    INVALID_CAMPAIGN_ID:'INVALID_CAMPAIGN_ID',
    ACTIVE_REFERENCE_NOT_FOUND:'ACTIVE_REFERENCE_NOT_FOUND',
    ACTIVE_REFERENCE_MISMATCH:'ACTIVE_REFERENCE_MISMATCH',
    PUBLICATION_NOT_FOUND:'PUBLICATION_NOT_FOUND',
    PUBLICATION_IDENTITY_MISMATCH:'PUBLICATION_IDENTITY_MISMATCH',
    CONTENT_HASH_MISMATCH:'CONTENT_HASH_MISMATCH',
    UNSUPPORTED_RUNTIME_CONTRACT:'UNSUPPORTED_RUNTIME_CONTRACT',
    INVALID_EXECUTION_MANIFEST:'INVALID_EXECUTION_MANIFEST',
    MISSION_COUNT_MISMATCH:'MISSION_COUNT_MISMATCH',
    MISSION_ORDER_MISMATCH:'MISSION_ORDER_MISMATCH',
    DUPLICATE_MISSION_ID:'DUPLICATE_MISSION_ID',
    INVALID_MISSION_SPEC:'INVALID_MISSION_SPEC',
    HANDLER_NOT_AVAILABLE:'HANDLER_NOT_AVAILABLE',
    HANDLER_VERSION_NOT_AVAILABLE:'HANDLER_VERSION_NOT_AVAILABLE',
    MISSION_MATERIALIZATION_FAILED:'MISSION_MATERIALIZATION_FAILED',
    INVALID_FINAL_EVALUATION:'INVALID_FINAL_EVALUATION',
    INVALID_RESOLVED_CAMPAIGN:'INVALID_RESOLVED_CAMPAIGN',
    INVALID_BASE_LAYOUT:'INVALID_BASE_LAYOUT',
    RUNTIME_PUBLICATION_RESOLUTION_ERROR:'RUNTIME_PUBLICATION_RESOLUTION_ERROR'
  });
  var CONSTANTS=Object.freeze({
    VERSION:'1.0.0',
    RUNTIME_CONTRACT_VERSION:'1.0.0',
    RNG_POLICY:'INJECTED_PER_MISSION_V1',
    errorCodes:ERROR_CODES
  });
  var CAMPAIGN_KEYS=['campaignId','contentHash','finalEvaluation','missionOrder','missions','publicationId','publicationVersion','requiredHandlers','resolutionMetadata','runtimeContractVersion'];
  var MISSION_KEYS=['handlerId','handlerVersion','materialization','missionId','missionIndex','publishedSpec'];
  var MATERIALIZATION_KEYS=['content','generatedState','mission'];
  var METADATA_KEYS=['handlerCount','missionCount','rngPolicy'];

  function isPlainObject(value){if(!value||typeof value!=='object'||Array.isArray(value))return false;var prototype=Object.getPrototypeOf(value);return prototype===Object.prototype||prototype===null;}
  function exactKeys(value,expected){if(!isPlainObject(value))return false;var actual=Object.keys(value).sort();var sorted=expected.slice().sort();return actual.length===sorted.length&&actual.every(function(key,index){return key===sorted[index];});}
  function clone(value,seen,path){
    var type=typeof value;
    if(value===null||type==='string'||type==='boolean')return value;
    if(type==='number'){if(!Number.isFinite(value))throw new Error('Non-finite number at '+path+'.');return value;}
    if(type!=='object')throw new Error('Non-serializable value at '+path+'.');
    if(seen.indexOf(value)>=0)throw new Error('Circular value at '+path+'.');
    if(!Array.isArray(value)&&!isPlainObject(value))throw new Error('Only plain objects are supported at '+path+'.');
    seen.push(value);var output=Array.isArray(value)?[]:{};
    Object.keys(value).forEach(function(key){output[key]=clone(value[key],seen,path+(Array.isArray(value)?'['+key+']':'.'+key));});
    seen.pop();return output;
  }
  function deepClone(value){return clone(value,[],'$');}
  function deepFreeze(value){if(!value||typeof value!=='object'||Object.isFrozen(value))return value;Object.keys(value).forEach(function(key){deepFreeze(value[key]);});return Object.freeze(value);}
  function frozenDeep(value){if(!value||typeof value!=='object')return true;return Object.isFrozen(value)&&Object.keys(value).every(function(key){return frozenDeep(value[key]);});}
  function frozenCopy(value){return deepFreeze(deepClone(value));}
  function nonEmpty(value){return typeof value==='string'&&value.trim()!=='';}
  function issue(code,message,path,metadata){return deepFreeze({code:String(code),message:String(message||code),path:String(path||'$'),metadata:metadata==null?null:deepClone(metadata)});}
  function result(success,campaign,error){return deepFreeze({success:Boolean(success),campaign:campaign==null?null:deepClone(campaign),error:error==null?null:deepClone(error)});}
  function validation(valid,issues){return deepFreeze({valid:Boolean(valid),issues:deepClone(issues||[])});}
  function serializable(value){try{deepClone(value);return true;}catch(ignore){return false;}}

  function isResolvedMission(value,index,order){
    if(!exactKeys(value,MISSION_KEYS)||value.missionIndex!==index||value.missionId!==order[index]||!nonEmpty(value.handlerId)||!nonEmpty(value.handlerVersion))return false;
    if(!exactKeys(value.publishedSpec,['handlerId','handlerVersion','missionId','payload']))return false;
    if(value.publishedSpec.missionId!==value.missionId||value.publishedSpec.handlerId!==value.handlerId||value.publishedSpec.handlerVersion!==value.handlerVersion)return false;
    if(!exactKeys(value.materialization,MATERIALIZATION_KEYS)||!isPlainObject(value.materialization.mission)||!isPlainObject(value.materialization.generatedState)||!isPlainObject(value.materialization.content))return false;
    if(value.materialization.mission.id!==value.missionId||value.materialization.mission.handlerId!==value.handlerId||value.materialization.mission.handlerVersion!==value.handlerVersion)return false;
    return serializable(value);
  }
  function isResolvedRuntimeCampaign(value){
    if(!exactKeys(value,CAMPAIGN_KEYS)||!nonEmpty(value.campaignId)||!nonEmpty(value.publicationId)||!Number.isInteger(value.publicationVersion)||value.publicationVersion<=0||!/^[0-9a-f]{64}$/.test(value.contentHash)||value.runtimeContractVersion!==CONSTANTS.RUNTIME_CONTRACT_VERSION)return false;
    if(!Array.isArray(value.requiredHandlers)||!Array.isArray(value.missionOrder)||!Array.isArray(value.missions)||value.missionOrder.length!==value.missions.length)return false;
    var handlerKeys={};for(var handlerIndex=0;handlerIndex<value.requiredHandlers.length;handlerIndex+=1){var handler=value.requiredHandlers[handlerIndex];if(!exactKeys(handler,['handlerId','handlerVersion'])||!nonEmpty(handler.handlerId)||!nonEmpty(handler.handlerVersion))return false;var handlerKey=handler.handlerId+'@'+handler.handlerVersion;if(handlerKeys[handlerKey])return false;handlerKeys[handlerKey]=true;}
    var missionIds={};for(var orderIndex=0;orderIndex<value.missionOrder.length;orderIndex+=1){if(!nonEmpty(value.missionOrder[orderIndex])||missionIds[value.missionOrder[orderIndex]])return false;missionIds[value.missionOrder[orderIndex]]=true;}
    if(!exactKeys(value.resolutionMetadata,METADATA_KEYS)||value.resolutionMetadata.missionCount!==value.missions.length||value.resolutionMetadata.handlerCount!==value.requiredHandlers.length||value.resolutionMetadata.rngPolicy!==CONSTANTS.RNG_POLICY)return false;
    if(!isPlainObject(value.finalEvaluation)||!serializable(value))return false;
    var usedHandlerKeys={};for(var index=0;index<value.missions.length;index+=1){if(!isResolvedMission(value.missions[index],index,value.missionOrder)||!handlerKeys[value.missions[index].handlerId+'@'+value.missions[index].handlerVersion])return false;usedHandlerKeys[value.missions[index].handlerId+'@'+value.missions[index].handlerVersion]=true;}
    if(Object.keys(usedHandlerKeys).length!==Object.keys(handlerKeys).length)return false;
    return frozenDeep(value);
  }

  internal.constants=CONSTANTS;
  internal.isPlainObject=isPlainObject;
  internal.exactKeys=exactKeys;
  internal.deepClone=deepClone;
  internal.deepFreeze=deepFreeze;
  internal.frozenDeep=frozenDeep;
  internal.frozenCopy=frozenCopy;
  internal.nonEmpty=nonEmpty;
  internal.issue=issue;
  internal.result=result;
  internal.validation=validation;
  internal.isResolvedRuntimeCampaign=isResolvedRuntimeCampaign;
})();

;
/* ---- js/runtime/publication/runtime-publication-validator.js ---- */
/* CRIOS Runtime Executable Publication - contract validation */
(function(){
  'use strict';
  var internal=window.__CRIOS_RUNTIME_EXECUTABLE_PUBLICATION_INTERNAL__;
  if(!internal||!internal.constants)throw new Error('Runtime publication model must load before validator.');
  var C=internal.constants;var E=C.errorCodes;

  function finalEvaluationIssues(value){
    var issues=[];
    if(!internal.exactKeys(value,['adjustments','instruction','responseType','rngPolicy','unit']))return[internal.issue(E.INVALID_FINAL_EVALUATION,'Final evaluation shape is invalid.','$.content.finalEvaluation',null)];
    if(value.responseType!=='NUMERIC_WITH_PROCEDURE'||value.rngPolicy!=='SEEDED_SEQUENCE_V1'||!internal.nonEmpty(value.unit)||!internal.nonEmpty(value.instruction))issues.push(internal.issue(E.INVALID_FINAL_EVALUATION,'Final evaluation values are invalid.','$.content.finalEvaluation',null));
    if(!Array.isArray(value.adjustments)||value.adjustments.length!==2){issues.push(internal.issue(E.INVALID_FINAL_EVALUATION,'Exactly two final adjustments are required.','$.content.finalEvaluation.adjustments',null));return issues;}
    var names={};value.adjustments.forEach(function(adjustment,index){var path='$.content.finalEvaluation.adjustments['+index+']';if(!internal.exactKeys(adjustment,['name','operation','values'])||!internal.nonEmpty(adjustment.name)||names[adjustment.name]||['add','subtract'].indexOf(adjustment.operation)<0||!Array.isArray(adjustment.values)||!adjustment.values.length||adjustment.values.some(function(item){return!Number.isFinite(item);}))issues.push(internal.issue(E.INVALID_FINAL_EVALUATION,'Final adjustment is invalid.',path,null));else names[adjustment.name]=true;});
    return issues;
  }
  // Optional tree of modules and zones. Old publications have none and stay valid.
  function baseLayoutIssue(content,missionOrder){
    if(!Object.prototype.hasOwnProperty.call(content,'baseLayout'))return null;
    var model=window.CRIOS_BASE_LAYOUT_MODEL;
    if(!model||typeof model.validateBaseLayout!=='function')return internal.issue(E.INVALID_BASE_LAYOUT,'Base layout model is unavailable.','$.content.baseLayout',null);
    try{model.validateBaseLayout(content.baseLayout,missionOrder);}catch(error){return internal.issue(E.INVALID_BASE_LAYOUT,String(error&&error.message||error),'$.content.baseLayout',null);}
    return null;
  }
  function handlerIssue(api,spec,index){
    if(api.has(spec.handlerId,spec.handlerVersion))return null;
    var idExists=api.list().some(function(handler){return handler.handlerId===spec.handlerId;});
    return internal.issue(idExists?E.HANDLER_VERSION_NOT_AVAILABLE:E.HANDLER_NOT_AVAILABLE,'Exact mission handler is unavailable.','$.content.missionSpecs['+index+'].'+(idExists?'handlerVersion':'handlerId'),{handlerId:spec.handlerId,handlerVersion:spec.handlerVersion});
  }
  async function validateExecutablePublication(publication,options){
    var opts=options&&typeof options==='object'?options:{};var core=opts.publicationCore;var handlers=opts.missionHandlersApi;var issues=[];
    if(!core||typeof core.isPublishedCampaign!=='function'||typeof core.buildCanonicalContent!=='function'||typeof core.calculateContentHash!=='function')return internal.validation(false,[internal.issue(E.RUNTIME_PUBLICATION_RESOLUTION_ERROR,'Publication core dependency is invalid.','$',null)]);
    if(!handlers||typeof handlers.validatePublishedMissionSpec!=='function'||typeof handlers.createMissionMaterializer!=='function'||typeof handlers.has!=='function'||typeof handlers.list!=='function')return internal.validation(false,[internal.issue(E.RUNTIME_PUBLICATION_RESOLUTION_ERROR,'Mission handlers dependency is invalid.','$',null)]);
    if(!core.isPublishedCampaign(publication))return internal.validation(false,[internal.issue(E.PUBLICATION_IDENTITY_MISMATCH,'PublishedCampaign contract is invalid.','$',null)]);
    var canonical;var calculatedHash;
    try{canonical=core.buildCanonicalContent({schemaVersion:publication.schemaVersion,content:publication.content});calculatedHash=await core.calculateContentHash(canonical);}catch(error){return internal.validation(false,[internal.issue(E.RUNTIME_PUBLICATION_RESOLUTION_ERROR,'Publication integrity could not be calculated.','$',{causeCode:error&&error.code?String(error.code):null})]);}
    if(calculatedHash!==publication.contentHash)return internal.validation(false,[internal.issue(E.CONTENT_HASH_MISMATCH,'Published content hash does not match.','$.contentHash',{expected:publication.contentHash,actual:calculatedHash})]);
    var content=publication.content;var manifest=content&&content.runtimeExecutionManifest;var specs=content&&content.missionSpecs;
    if(!internal.exactKeys(manifest,['missionCount','missionOrder','requiredHandlers','runtimeContractVersion']))return internal.validation(false,[internal.issue(E.INVALID_EXECUTION_MANIFEST,'Execution manifest shape is invalid.','$.content.runtimeExecutionManifest',null)]);
    if(manifest.runtimeContractVersion!==C.RUNTIME_CONTRACT_VERSION)issues.push(internal.issue(E.UNSUPPORTED_RUNTIME_CONTRACT,'Runtime contract version is unsupported.','$.content.runtimeExecutionManifest.runtimeContractVersion',{actual:manifest.runtimeContractVersion}));
    if(!Array.isArray(manifest.requiredHandlers)||manifest.requiredHandlers.some(function(handler){return!internal.exactKeys(handler,['handlerId','handlerVersion'])||!internal.nonEmpty(handler.handlerId)||!internal.nonEmpty(handler.handlerVersion);}))issues.push(internal.issue(E.INVALID_EXECUTION_MANIFEST,'requiredHandlers is invalid.','$.content.runtimeExecutionManifest.requiredHandlers',null));
    if(!Number.isInteger(manifest.missionCount)||manifest.missionCount<0||!Array.isArray(specs)||manifest.missionCount!==specs.length)issues.push(internal.issue(E.MISSION_COUNT_MISMATCH,'Mission count does not match published specs.','$.content.runtimeExecutionManifest.missionCount',{manifestCount:manifest.missionCount,specCount:Array.isArray(specs)?specs.length:null}));
    if(!Array.isArray(manifest.missionOrder)||manifest.missionOrder.length!==manifest.missionCount||manifest.missionOrder.some(function(id){return!internal.nonEmpty(id);}))issues.push(internal.issue(E.MISSION_ORDER_MISMATCH,'Mission order is invalid.','$.content.runtimeExecutionManifest.missionOrder',null));
    if(issues.length)return internal.validation(false,issues);
    var ids={};var required=[];var requiredSeen={};var materializer=handlers.createMissionMaterializer();
    specs.forEach(function(spec,index){
      var path='$.content.missionSpecs['+index+']';var structural=handlers.validatePublishedMissionSpec(spec);
      if(!structural.valid){issues.push(internal.issue(E.INVALID_MISSION_SPEC,structural.issues[0].message,path+structural.issues[0].path.slice(1),{causeCode:structural.issues[0].code}));return;}
      if(ids[spec.missionId])issues.push(internal.issue(E.DUPLICATE_MISSION_ID,'Mission id is duplicated.',path+'.missionId',{missionId:spec.missionId}));ids[spec.missionId]=true;
      if(manifest.missionOrder[index]!==spec.missionId)issues.push(internal.issue(E.MISSION_ORDER_MISMATCH,'Mission spec does not match missionOrder.',path+'.missionId',{expected:manifest.missionOrder[index],actual:spec.missionId}));
      var unavailable=handlerIssue(handlers,spec,index);if(unavailable)issues.push(unavailable);
      var payloadValidation=materializer.validate(spec);if(!payloadValidation.valid)issues.push(internal.issue(E.INVALID_MISSION_SPEC,payloadValidation.issues[0].message,path+payloadValidation.issues[0].path.slice(1),{causeCode:payloadValidation.issues[0].code}));
      var key=spec.handlerId+'@'+spec.handlerVersion;if(!requiredSeen[key]){requiredSeen[key]=true;required.push({handlerId:spec.handlerId,handlerVersion:spec.handlerVersion});}
    });
    if(JSON.stringify(required)!==JSON.stringify(manifest.requiredHandlers))issues.push(internal.issue(E.INVALID_EXECUTION_MANIFEST,'requiredHandlers does not match mission specs.','$.content.runtimeExecutionManifest.requiredHandlers',{expected:required,actual:manifest.requiredHandlers}));
    Array.prototype.push.apply(issues,finalEvaluationIssues(content.finalEvaluation));
    var layoutIssue=baseLayoutIssue(content,manifest.missionOrder);if(layoutIssue)issues.push(layoutIssue);
    return internal.validation(issues.length===0,issues);
  }
  internal.validateFinalEvaluation=finalEvaluationIssues;
  internal.validateExecutablePublication=validateExecutablePublication;
})();

;
/* ---- js/runtime/publication/runtime-publication-resolver.js ---- */
/* CRIOS Runtime Executable Publication - atomic resolver */
(function(){
  'use strict';
  var internal=window.__CRIOS_RUNTIME_EXECUTABLE_PUBLICATION_INTERNAL__;
  if(!internal||typeof internal.validateExecutablePublication!=='function')throw new Error('Runtime publication validator must load before resolver.');
  var C=internal.constants;var E=C.errorCodes;
  function knownCode(code){return Object.keys(E).some(function(key){return E[key]===code;});}
  function failure(code,message,path,metadata){return internal.result(false,null,internal.issue(code,message,path,metadata));}
  function missionSnapshot(mission){var snapshot={};Object.keys(mission).forEach(function(key){if(key!=='generar'&&key!=='contenido')snapshot[key]=internal.deepClone(mission[key]);});return snapshot;}
  function validateDependencies(options){return options&&typeof options.activeReferenceReader==='function'&&typeof options.publicationReader==='function'&&options.publicationCore&&options.missionHandlersApi;}
  function createRuntimePublicationResolver(options){
    if(!validateDependencies(options))throw new Error('activeReferenceReader, publicationReader, publicationCore and missionHandlersApi are required.');
    var activeReferenceReader=options.activeReferenceReader;var publicationReader=options.publicationReader;var publicationCore=options.publicationCore;var handlers=options.missionHandlersApi;var defaultRngFactory=options.rngFactory;
    async function resolveActiveCampaign(campaignId,resolveOptions){
      var id=typeof campaignId==='string'?campaignId.trim():'';if(!id)return failure(E.INVALID_CAMPAIGN_ID,'campaignId is required.','$.campaignId',null);
      try{
        var reference=await activeReferenceReader(id);if(!reference)return failure(E.ACTIVE_REFERENCE_NOT_FOUND,'Active publication reference was not found.','$.activeReference',{campaignId:id});
        if(reference.campaignId!==id)return failure(E.ACTIVE_REFERENCE_MISMATCH,'Active reference belongs to another campaign.','$.activeReference.campaignId',{expected:id,actual:reference.campaignId});
        var publication=await publicationReader(reference.publicationId,id);if(!publication)return failure(E.PUBLICATION_NOT_FOUND,'Active publication was not found.','$.publication',{publicationId:reference.publicationId});
        if(publication.campaignId!==id||publication.publicationId!==reference.publicationId||publication.version!==reference.version||publication.contentHash!==reference.contentHash)return failure(E.PUBLICATION_IDENTITY_MISMATCH,'Publication identity does not match active reference.','$.publication',{campaignId:publication.campaignId,publicationId:publication.publicationId,version:publication.version});
        var validation=await internal.validateExecutablePublication(publication,{publicationCore:publicationCore,missionHandlersApi:handlers});if(!validation.valid)return internal.result(false,null,validation.issues[0]);
        var rngFactory=resolveOptions&&typeof resolveOptions.rngFactory==='function'?resolveOptions.rngFactory:defaultRngFactory;if(typeof rngFactory!=='function')return failure(E.MISSION_MATERIALIZATION_FAILED,'An explicit rngFactory is required.','$.rngFactory',null);
        var manifest=publication.content.runtimeExecutionManifest;var specs=publication.content.missionSpecs;var materializer=handlers.createMissionMaterializer();var missions=[];
        for(var index=0;index<specs.length;index+=1){
          var spec=specs[index];var materialized=materializer.materialize(spec,{});if(!materialized.success)return failure(E.MISSION_MATERIALIZATION_FAILED,'Mission materialization failed.','$.content.missionSpecs['+index+']',{missionId:spec.missionId,causeCode:materialized.error&&materialized.error.code||null});
          var rng=rngFactory(spec.missionId,index,internal.frozenCopy(publication));if(typeof rng!=='function')return failure(E.MISSION_MATERIALIZATION_FAILED,'rngFactory must return a function.','$.rngFactory',{missionId:spec.missionId,missionIndex:index});
          var generated;var content;try{generated=materialized.mission.generar(rng,index);content=materialized.mission.contenido(generated);}catch(error){return failure(E.MISSION_MATERIALIZATION_FAILED,'Mission generation failed.','$.content.missionSpecs['+index+']',{missionId:spec.missionId,causeCode:error&&error.code?String(error.code):null});}
          missions.push({missionId:spec.missionId,handlerId:spec.handlerId,handlerVersion:spec.handlerVersion,missionIndex:index,publishedSpec:internal.deepClone(spec),materialization:{mission:missionSnapshot(materialized.mission),generatedState:internal.deepClone(generated),content:internal.deepClone(content)}});
        }
        var campaign=internal.deepFreeze({campaignId:publication.campaignId,publicationId:publication.publicationId,publicationVersion:publication.version,contentHash:publication.contentHash,runtimeContractVersion:manifest.runtimeContractVersion,requiredHandlers:internal.deepClone(manifest.requiredHandlers),missionOrder:internal.deepClone(manifest.missionOrder),missions:missions,finalEvaluation:internal.deepClone(publication.content.finalEvaluation),resolutionMetadata:{missionCount:missions.length,handlerCount:manifest.requiredHandlers.length,rngPolicy:C.RNG_POLICY}});
        if(!internal.isResolvedRuntimeCampaign(campaign))return failure(E.INVALID_RESOLVED_CAMPAIGN,'Resolved campaign contract is invalid.','$',null);
        return internal.result(true,campaign,null);
      }catch(error){var code=error&&knownCode(error.code)?error.code:E.RUNTIME_PUBLICATION_RESOLUTION_ERROR;return failure(code,'Runtime publication resolution failed.','$',{causeCode:error&&error.code?String(error.code):null,message:error&&error.message?String(error.message):null});}
    }
    return Object.freeze({resolveActiveCampaign:resolveActiveCampaign});
  }
  internal.createRuntimePublicationResolver=createRuntimePublicationResolver;
})();

;
/* ---- js/runtime/publication/runtime-publication-api.js ---- */
/* CRIOS Runtime Executable Publication - public API */
(function(){
  'use strict';
  var internal=window.__CRIOS_RUNTIME_EXECUTABLE_PUBLICATION_INTERNAL__;
  if(!internal||typeof internal.createRuntimePublicationResolver!=='function')throw new Error('Runtime publication resolver must load before API.');
  var api={version:'1.0.0',constants:internal.constants,validateExecutablePublication:internal.validateExecutablePublication,createRuntimePublicationResolver:internal.createRuntimePublicationResolver,isResolvedRuntimeCampaign:internal.isResolvedRuntimeCampaign};
  window.CRIOS_RUNTIME_EXECUTABLE_PUBLICATION=internal.deepFreeze(api);
  try{delete window.__CRIOS_RUNTIME_EXECUTABLE_PUBLICATION_INTERNAL__;}catch(ignore){}
})();

;
/* ---- js/runtime/publication/runtime-remote-publication-readers.js ---- */
/* CRIOS Runtime - remote publication reader adapter */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var ERROR_CODES = Object.freeze({
    INVALID_OPTIONS: 'RUNTIME_REMOTE_READERS_INVALID_OPTIONS',
    REMOTE_UNAVAILABLE: 'RUNTIME_PUBLICATION_RESOLUTION_ERROR',
    PUBLICATION_UNAVAILABLE: 'PUBLICATION_NOT_FOUND',
    IDENTITY_MISMATCH: 'PUBLICATION_IDENTITY_MISMATCH',
    ACTIVE_REFERENCE_MISMATCH: 'ACTIVE_REFERENCE_MISMATCH'
  });

  function text(value) {
    return value == null ? '' : String(value).trim();
  }

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(clone);
    var output = {};
    Object.keys(value).forEach(function(key){ output[key] = clone(value[key]); });
    return output;
  }

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  function frozen(value) {
    return freeze(clone(value));
  }

  function exactKeys(value, expected) {
    if (!isObject(value)) return false;
    var actual = Object.keys(value).sort();
    var wanted = expected.slice().sort();
    return actual.length === wanted.length && actual.every(function(key, index){ return key === wanted[index]; });
  }

  function validHash(value) {
    return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
  }

  function validPublication(value) {
    return exactKeys(value, ['campaignId', 'publicationId', 'version', 'schemaVersion', 'contentHash', 'content']) &&
      text(value.campaignId) === value.campaignId &&
      text(value.publicationId) === value.publicationId &&
      Number.isInteger(value.version) && value.version > 0 &&
      text(value.schemaVersion) === value.schemaVersion &&
      validHash(value.contentHash) &&
      isObject(value.content);
  }

  function validReference(value) {
    return exactKeys(value, ['campaignId', 'publicationId', 'version', 'contentHash', 'activatedAt']) &&
      text(value.campaignId) === value.campaignId &&
      text(value.publicationId) === value.publicationId &&
      Number.isInteger(value.version) && value.version > 0 &&
      validHash(value.contentHash) &&
      text(value.activatedAt) === value.activatedAt;
  }

  function readerError(code, message, metadata) {
    var error = new Error(String(message || code || 'Runtime remote publication read failed.'));
    error.code = String(code || ERROR_CODES.REMOTE_UNAVAILABLE);
    error.metadata = metadata && typeof metadata === 'object' ? frozen(metadata) : null;
    return error;
  }

  function mapRemoteFailure(result) {
    var remoteCode = result && result.error && text(result.error.code);
    if (remoteCode === 'PUBLICATION_UNAVAILABLE') {
      return readerError(
        ERROR_CODES.PUBLICATION_UNAVAILABLE,
        'Requested publication is unavailable.',
        { remoteCode: remoteCode }
      );
    }
    if (remoteCode === 'REMOTE_IDENTITY_MISMATCH' || remoteCode === 'REMOTE_RESPONSE_INVALID') {
      return readerError(
        ERROR_CODES.IDENTITY_MISMATCH,
        'Remote publication identity failed validation.',
        { remoteCode: remoteCode }
      );
    }
    return readerError(
      ERROR_CODES.REMOTE_UNAVAILABLE,
      'Remote publication transport is unavailable.',
      { remoteCode: remoteCode || null }
    );
  }

  function createRemotePublicationReaders(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var remoteClient = opts.remoteClient || null;
    var campaignId = text(opts.campaignId);
    var publicationId = text(opts.publicationId);

    if (!remoteClient || typeof remoteClient.getPublication !== 'function' || !campaignId || !publicationId) {
      throw readerError(ERROR_CODES.INVALID_OPTIONS, 'remoteClient, campaignId and publicationId are required.', null);
    }

    var snapshotPromise = null;

    async function loadSnapshot() {
      if (!snapshotPromise) {
        snapshotPromise = (async function(){
          var result;
          try {
            result = await remoteClient.getPublication(campaignId, publicationId);
          } catch (cause) {
            throw readerError(
              ERROR_CODES.REMOTE_UNAVAILABLE,
              'Remote publication transport threw unexpectedly.',
              { message: String(cause && cause.message || cause || '') }
            );
          }

          if (!result || result.success !== true) throw mapRemoteFailure(result);

          var data = result.data;
          if (!exactKeys(data, ['publication', 'activeReference']) ||
              !validPublication(data.publication) ||
              !validReference(data.activeReference)) {
            throw readerError(ERROR_CODES.IDENTITY_MISMATCH, 'Remote publication response shape is invalid.', null);
          }

          var publication = data.publication;
          var reference = data.activeReference;
          if (publication.campaignId !== campaignId ||
              publication.publicationId !== publicationId ||
              reference.campaignId !== campaignId ||
              reference.publicationId !== publicationId ||
              reference.version !== publication.version ||
              reference.contentHash !== publication.contentHash) {
            throw readerError(
              ERROR_CODES.IDENTITY_MISMATCH,
              'Remote publication response does not match requested launch identity.',
              {
                campaignId: publication.campaignId,
                publicationId: publication.publicationId
              }
            );
          }

          return frozen({ publication: publication, activeReference: reference });
        })();
      }
      return snapshotPromise;
    }

    async function activeReferenceReader(requestedCampaignId) {
      if (text(requestedCampaignId) !== campaignId) {
        throw readerError(
          ERROR_CODES.ACTIVE_REFERENCE_MISMATCH,
          'Requested campaign does not match the remote reader identity.',
          { expected: campaignId, actual: text(requestedCampaignId) }
        );
      }
      var snapshot = await loadSnapshot();
      return frozen(snapshot.activeReference);
    }

    async function publicationReader(requestedPublicationId, requestedCampaignId) {
      if (text(requestedPublicationId) !== publicationId ||
          requestedCampaignId != null && text(requestedCampaignId) !== campaignId) {
        throw readerError(
          ERROR_CODES.IDENTITY_MISMATCH,
          'Requested publication does not match the remote reader identity.',
          {
            expectedCampaignId: campaignId,
            expectedPublicationId: publicationId,
            actualCampaignId: requestedCampaignId == null ? null : text(requestedCampaignId),
            actualPublicationId: text(requestedPublicationId)
          }
        );
      }
      var snapshot = await loadSnapshot();
      return frozen(snapshot.publication);
    }

    return Object.freeze({
      activeReferenceReader: activeReferenceReader,
      publicationReader: publicationReader
    });
  }

  window.CRIOS_RUNTIME_REMOTE_PUBLICATION_READERS = Object.freeze({
    version: VERSION,
    errorCodes: ERROR_CODES,
    createRemotePublicationReaders: createRemotePublicationReaders
  });
})();

;
/* ---- js/runtime/publication/runtime-remote-publication-bootstrap.js ---- */
/* CRIOS Runtime - remote publication reader composition */
(function(){
  'use strict';

  var VERSION = '1.0.0';
  var CONFIG_GLOBAL = 'CRIOS_RUNTIME_REMOTE_PUBLICATION_CONFIG';
  var ALLOWED_CONFIG_KEYS = Object.freeze(['endpoint', 'timeoutMs']);

  function text(value) {
    return value == null ? '' : String(value).trim();
  }

  function hasOwn(value, key) {
    return Boolean(value && Object.prototype.hasOwnProperty.call(value, key));
  }

  function frozenError(code, message, metadata) {
    return Object.freeze({
      code: String(code || 'RUNTIME_REMOTE_PUBLICATION_BOOTSTRAP_FAILED'),
      message: String(message || code || 'Runtime remote publication bootstrap failed.'),
      metadata: metadata && typeof metadata === 'object'
        ? Object.freeze(Object.assign({}, metadata))
        : null
    });
  }

  function selection(configured, readers, client, error) {
    return Object.freeze({
      configured: Boolean(configured),
      readers: readers || null,
      client: client || null,
      error: error || null
    });
  }

  function resolveConfig(options) {
    if (hasOwn(options, 'config')) return { present: true, value: options.config };
    if (hasOwn(window, CONFIG_GLOBAL)) return { present: true, value: window[CONFIG_GLOBAL] };
    return { present: false, value: null };
  }

  function validateConfig(config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      return frozenError('RUNTIME_REMOTE_PUBLICATION_CONFIG_INVALID', 'Runtime remote publication configuration must be an object.', null);
    }

    if (hasOwn(config, 'writeToken') || hasOwn(config, 'writeTokenProvider')) {
      return frozenError(
        'RUNTIME_REMOTE_PUBLICATION_SECRET_NOT_ALLOWED',
        'Runtime remote publication configuration is read-only and must not contain teacher authorization.',
        null
      );
    }

    var keys = Object.keys(config);
    var unknown = keys.filter(function(key){ return ALLOWED_CONFIG_KEYS.indexOf(key) < 0; });
    if (unknown.length) {
      return frozenError(
        'RUNTIME_REMOTE_PUBLICATION_CONFIG_INVALID',
        'Runtime remote publication configuration contains unsupported keys.',
        { keys: unknown.slice().sort().join(',') }
      );
    }

    if (!text(config.endpoint)) {
      return frozenError('RUNTIME_REMOTE_PUBLICATION_ENDPOINT_REQUIRED', 'Runtime remote publication endpoint is required.', null);
    }

    if (hasOwn(config, 'timeoutMs')) {
      var timeoutMs = Number(config.timeoutMs);
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        return frozenError('RUNTIME_REMOTE_PUBLICATION_CONFIG_INVALID', 'timeoutMs must be a positive finite number.', null);
      }
    }

    return null;
  }

  function validReaders(value) {
    return Boolean(value &&
      typeof value.activeReferenceReader === 'function' &&
      typeof value.publicationReader === 'function');
  }

  function createReaderSelection(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var configState = resolveConfig(opts);

    if (!configState.present) return selection(false, null, null, null);

    var configError = validateConfig(configState.value);
    if (configError) return selection(true, null, null, configError);

    var campaignId = text(opts.campaignId);
    var publicationId = text(opts.publicationId);
    if (!campaignId || !publicationId) {
      return selection(
        true,
        null,
        null,
        frozenError(
          'RUNTIME_REMOTE_PUBLICATION_IDENTITY_INVALID',
          'campaignId and publicationId are required for remote Runtime publication reads.',
          null
        )
      );
    }

    var contract = opts.contract || window.CRIOS_REMOTE_PUBLICATION_CONTRACT || null;
    var clientFactory = opts.clientFactory || window.CRIOS_REMOTE_PUBLICATION_CLIENT || null;
    var readersFactory = opts.readersFactory || window.CRIOS_RUNTIME_REMOTE_PUBLICATION_READERS || null;

    if (!contract ||
        !clientFactory || typeof clientFactory.createClient !== 'function' ||
        !readersFactory || typeof readersFactory.createRemotePublicationReaders !== 'function') {
      return selection(
        true,
        null,
        null,
        frozenError(
          'RUNTIME_REMOTE_PUBLICATION_MODULE_UNAVAILABLE',
          'Runtime remote publication modules are not available.',
          null
        )
      );
    }

    var client;
    try {
      client = clientFactory.createClient({
        contract: contract,
        endpoint: text(configState.value.endpoint),
        timeoutMs: hasOwn(configState.value, 'timeoutMs') ? Number(configState.value.timeoutMs) : undefined
      });
    } catch (clientError) {
      return selection(
        true,
        null,
        null,
        frozenError(
          'RUNTIME_REMOTE_PUBLICATION_CLIENT_CREATE_FAILED',
          String(clientError && clientError.message || clientError || 'Runtime remote publication client creation failed.'),
          null
        )
      );
    }

    var readers;
    try {
      readers = readersFactory.createRemotePublicationReaders({
        remoteClient: client,
        campaignId: campaignId,
        publicationId: publicationId
      });
    } catch (readersError) {
      return selection(
        true,
        null,
        client,
        frozenError(
          'RUNTIME_REMOTE_PUBLICATION_READERS_CREATE_FAILED',
          String(readersError && readersError.message || readersError || 'Runtime remote publication readers creation failed.'),
          null
        )
      );
    }

    if (!validReaders(readers)) {
      return selection(
        true,
        null,
        client,
        frozenError(
          'RUNTIME_REMOTE_PUBLICATION_READERS_INVALID',
          'Runtime remote publication readers do not expose the required interface.',
          null
        )
      );
    }

    return selection(true, readers, client, null);
  }

  window.CRIOS_RUNTIME_REMOTE_PUBLICATION_BOOTSTRAP = Object.freeze({
    version: VERSION,
    configGlobal: CONFIG_GLOBAL,
    createReaderSelection: createReaderSelection
  });
})();

/* CRIOS bundle runtime-domain (sloppy), generado por tools/build-runtime-bundles.js. No editar a mano.
 * Primer archivo: js/runtime/trace-core.js */
