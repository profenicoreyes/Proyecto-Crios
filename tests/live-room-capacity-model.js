'use strict';

const VERSION = '1.0.0';
const MAX_PLAYERS = 30;
const MAX_GLOBAL_RECOVERIES = 1;
const OPERATION_CATEGORIES = deepFreeze([
  'create',
  'getLiveRoom',
  'join',
  'heartbeat',
  'rosterRead',
  'gameStateRead',
  'missionCompletion',
  'reconciliationAfterUncertainResult'
]);

const APPROVED_TRANCHES = deepFreeze({
  T1: { id: 'T1', players: 5, durationMinutes: 10, burstCompletions: 1 },
  T2: { id: 'T2', players: 10, durationMinutes: 15, burstCompletions: 2 },
  T3: { id: 'T3', players: 20, durationMinutes: 15, burstCompletions: 3 },
  T4: { id: 'T4', players: 30, durationMinutes: 20, burstCompletions: 4 }
});

const ORACLES = deepFreeze({
  T1: { appsScriptExpectedTotal: 112, appsScriptCeilingTotal: 143, hardLimit: 144, requestRowsExpected: 34, requestRowsCeiling: 40, presenceWritesExpected: 32, presenceWritesCeiling: 38, burstCallbacks: 6 },
  T2: { appsScriptExpectedTotal: 259, appsScriptCeilingTotal: 337, hardLimit: 338, requestRowsExpected: 93, requestRowsCeiling: 104, presenceWritesExpected: 90, presenceWritesCeiling: 101, burstCallbacks: 22 },
  T3: { appsScriptExpectedTotal: 460, appsScriptCeilingTotal: 608, hardLimit: 609, requestRowsExpected: 174, requestRowsCeiling: 195, presenceWritesExpected: 170, presenceWritesCeiling: 191, burstCallbacks: 63 },
  T4: { appsScriptExpectedTotal: 857, appsScriptCeilingTotal: 1106, hardLimit: 1107, requestRowsExpected: 317, requestRowsCeiling: 348, presenceWritesExpected: 312, presenceWritesCeiling: 343, burstCallbacks: 124 }
});

function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.prototype.toString.call(value) === '[object Object]');
}

function clone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(clone);
  const copy = {};
  Object.keys(value).forEach((key) => { copy[key] = clone(value[key]); });
  return copy;
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.keys(value).forEach((key) => { deepFreeze(value[key]); });
  return Object.freeze(value);
}

function integer(value, name, minimum) {
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(name + ' must be an integer >= ' + minimum + '.');
  }
  return value;
}

function validateTrancheDefinition(input) {
  if (!isPlainObject(input)) throw new Error('Tranche definition must be a plain object.');
  const keys = Object.keys(input).sort();
  const expected = ['burstCompletions', 'durationMinutes', 'id', 'players'].sort();
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    throw new Error('Tranche definition shape is invalid.');
  }
  const id = typeof input.id === 'string' ? input.id.trim() : '';
  if (!Object.prototype.hasOwnProperty.call(APPROVED_TRANCHES, id)) throw new Error('Unknown tranche id.');
  const players = integer(input.players, 'players', 0);
  const durationMinutes = integer(input.durationMinutes, 'durationMinutes', 1);
  const burstCompletions = integer(input.burstCompletions, 'burstCompletions', 1);
  if (players > MAX_PLAYERS) throw new Error('players exceeds local T0 maximum of 30.');
  const approved = APPROVED_TRANCHES[id];
  if (players !== approved.players || durationMinutes !== approved.durationMinutes || burstCompletions !== approved.burstCompletions) {
    throw new Error('Tranche definition does not match the approved plan.');
  }
  return deepFreeze({ id, players, durationMinutes, burstCompletions });
}

function scenario(id) {
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(APPROVED_TRANCHES, id.trim())) {
    throw new Error('Unknown tranche id.');
  }
  return validateTrancheDefinition(clone(APPROVED_TRANCHES[id.trim()]));
}

function subscribersCount(tranche) {
  return validateTrancheDefinition(tranche).players + 1;
}

function p120(durationMinutes) {
  return Math.floor(((integer(durationMinutes, 'durationMinutes', 1) * 60) - 1) / 120);
}

function p30(durationMinutes) {
  return (integer(durationMinutes, 'durationMinutes', 1) * 2) - 1;
}

function p90(durationMinutes) {
  return Math.floor(((integer(durationMinutes, 'durationMinutes', 1) * 60) - 1) / 90);
}

function deriveExpected(tranche) {
  const normalized = validateTrancheDefinition(tranche);
  const subscribers = subscribersCount(normalized);
  const heartbeat = 1 + (subscribers * p120(normalized.durationMinutes)) + 2;
  const roster = 2 + p30(normalized.durationMinutes) + 1;
  const gameStateReads = (subscribers * (1 + p90(normalized.durationMinutes))) + subscribers + 2;
  const appsScript = deepFreeze({
    create: 1,
    getLiveRoom: subscribers,
    join: normalized.players,
    heartbeat,
    rosterRead: roster,
    gameStateRead: gameStateReads,
    missionCompletion: normalized.burstCompletions,
    reconciliationAfterUncertainResult: 0,
    retries: 0,
    total: 1 + subscribers + normalized.players + heartbeat + roster + gameStateReads + normalized.burstCompletions
  });
  const firebase = deepFreeze({
    anonymousAuthSignIns: subscribers,
    presenceWrites: normalized.players + heartbeat,
    gameStateChangeWrites: normalized.burstCompletions,
    burstCallbacks: normalized.burstCompletions * subscribers,
    presenceCallbacksHardLimit: null,
    errors: 0
  });
  const residues = deepFreeze({
    rooms: 1,
    presences: subscribers,
    gameStates: 1,
    rtdbNodesPerRoomMax: subscribers,
    requestRows: 1 + normalized.players + heartbeat + normalized.burstCompletions
  });
  return deepFreeze({
    timing: deepFreeze({ subscribers, p120: p120(normalized.durationMinutes), p30: p30(normalized.durationMinutes), p90: p90(normalized.durationMinutes) }),
    appsScript,
    firebase,
    residues
  });
}

function deriveCeiling(tranche) {
  const normalized = validateTrancheDefinition(tranche);
  const subscribers = subscribersCount(normalized);
  const heartbeat = 1 + (subscribers * Math.ceil(normalized.durationMinutes / 2)) + 2;
  const roster = 2 + (2 * normalized.durationMinutes) + 1;
  const gameStateReads = (subscribers * (normalized.durationMinutes + 2)) + 2;
  const appsScript = deepFreeze({
    create: 1,
    getLiveRoom: subscribers,
    join: normalized.players,
    heartbeat,
    rosterRead: roster,
    gameStateRead: gameStateReads,
    missionCompletion: normalized.burstCompletions,
    reconciliationAfterUncertainResult: 0,
    retries: 0,
    total: 1 + subscribers + normalized.players + heartbeat + roster + gameStateReads + normalized.burstCompletions
  });
  const firebase = deepFreeze({
    anonymousAuthSignIns: subscribers,
    presenceWrites: normalized.players + heartbeat,
    gameStateChangeWrites: normalized.burstCompletions,
    burstCallbacks: normalized.burstCompletions * subscribers,
    presenceCallbacksHardLimit: (normalized.players + heartbeat) * subscribers,
    errors: 1
  });
  const residues = deepFreeze({
    rooms: 1,
    presences: subscribers,
    gameStates: 1,
    rtdbNodesPerRoomMax: subscribers,
    requestRows: 1 + normalized.players + heartbeat + normalized.burstCompletions
  });
  return deepFreeze({
    timing: deepFreeze({ subscribers }),
    appsScript,
    firebase,
    residues,
    hardLimit: appsScript.total + MAX_GLOBAL_RECOVERIES
  });
}

function emptyOperationCounts() {
  const counts = { total: 0 };
  OPERATION_CATEGORIES.forEach((category) => { counts[category] = 0; });
  return counts;
}

function recoveryBudgetState() {
  let consumed = 0;
  let aborted = false;
  return Object.freeze({
    get consumed() { return consumed; },
    get aborted() { return aborted; },
    consume() {
      if (aborted) return false;
      consumed += 1;
      if (consumed > MAX_GLOBAL_RECOVERIES) {
        aborted = true;
        return false;
      }
      return true;
    }
  });
}

function operationBudgetState(hardLimit) {
  if (!isPlainObject(hardLimit)) throw new Error('operationBudgetState configuration must be a plain object.');
  const keys = Object.keys(hardLimit).sort();
  const expectedKeys = ['baseCategoryCeilings', 'baseTotalLimit', 'hardLimit', 'maxAutomaticRecoveries'].sort();
  if (keys.length !== expectedKeys.length || keys.some((key, index) => key !== expectedKeys[index])) {
    throw new Error('operationBudgetState configuration shape is invalid.');
  }
  const limit = integer(hardLimit.hardLimit, 'hardLimit', 1);
  const baseTotalLimit = integer(hardLimit.baseTotalLimit, 'baseTotalLimit', 1);
  const maxAutomaticRecoveries = integer(hardLimit.maxAutomaticRecoveries, 'maxAutomaticRecoveries', 0);
  if (maxAutomaticRecoveries !== MAX_GLOBAL_RECOVERIES) {
    throw new Error('maxAutomaticRecoveries must equal MAX_GLOBAL_RECOVERIES.');
  }
  if (limit !== baseTotalLimit + MAX_GLOBAL_RECOVERIES) {
    throw new Error('hardLimit must equal baseTotalLimit + MAX_GLOBAL_RECOVERIES.');
  }
  if (!isPlainObject(hardLimit.baseCategoryCeilings)) throw new Error('baseCategoryCeilings must be a plain object.');
  const categoryKeys = Object.keys(hardLimit.baseCategoryCeilings).sort();
  const expectedCategoryKeys = OPERATION_CATEGORIES.slice().sort();
  if (categoryKeys.length !== expectedCategoryKeys.length || categoryKeys.some((key, index) => key !== expectedCategoryKeys[index])) {
    throw new Error('baseCategoryCeilings shape is invalid.');
  }
  const baseCategoryCeilings = {};
  let baseCeilingsTotal = 0;
  expectedCategoryKeys.forEach((category) => {
    baseCategoryCeilings[category] = integer(hardLimit.baseCategoryCeilings[category], category, 0);
    baseCeilingsTotal += baseCategoryCeilings[category];
  });
  if (baseCategoryCeilings.reconciliationAfterUncertainResult !== 0) {
    throw new Error('reconciliationAfterUncertainResult base ceiling must be exactly 0.');
  }
  if (baseCeilingsTotal !== baseTotalLimit) {
    throw new Error('sum of baseCategoryCeilings must equal baseTotalLimit.');
  }
  let aborted = false;
  const baseCounts = emptyOperationCounts();
  const recoveryCounts = emptyOperationCounts();
  let automaticRecoveries = 0;

  function snapshotAggregated() {
    const aggregate = { total: baseCounts.total + recoveryCounts.total };
    OPERATION_CATEGORIES.forEach((category) => {
      aggregate[category] = baseCounts[category] + recoveryCounts[category];
    });
    return deepFreeze(aggregate);
  }

  function snapshotBase() {
    return deepFreeze(clone(baseCounts));
  }

  function snapshotRecovery() {
    return deepFreeze(clone(recoveryCounts));
  }

  function isRecoveryOptions(options) {
    if (options == null) return false;
    if (!isPlainObject(options)) throw new Error('operationBudgetState consume options must be a plain object.');
    const keys = Object.keys(options).sort();
    const expected = ['automaticRecovery'];
    if (keys.length !== expected.length || keys[0] !== expected[0]) {
      throw new Error('operationBudgetState consume options shape is invalid.');
    }
    if (typeof options.automaticRecovery !== 'boolean') {
      throw new Error('operationBudgetState automaticRecovery flag must be boolean.');
    }
    return options.automaticRecovery;
  }

  return Object.freeze({
    get baseTotalLimit() { return baseTotalLimit; },
    get hardLimit() { return limit; },
    get maxAutomaticRecoveries() { return maxAutomaticRecoveries; },
    get baseCategoryCeilings() { return deepFreeze(clone(baseCategoryCeilings)); },
    get aborted() { return aborted; },
    get automaticRecoveries() { return automaticRecoveries; },
    get baseCounts() { return snapshotBase(); },
    get recoveryCounts() { return snapshotRecovery(); },
    get counts() { return snapshotAggregated(); },
    consume(category, options) {
      const normalized = typeof category === 'string' ? category.trim() : '';
      if (OPERATION_CATEGORIES.indexOf(normalized) < 0) {
        throw new Error('Unknown Apps Script operation category.');
      }
      if (aborted) return false;
      const automaticRecovery = isRecoveryOptions(options);
      const nextBaseCategoryCount = baseCounts[normalized] + 1;
      const nextBaseTotalCount = baseCounts.total + 1;
      const nextRecoveryCategoryCount = recoveryCounts[normalized] + 1;
      const nextRecoveryTotalCount = recoveryCounts.total + 1;
      const nextTotalCount = baseCounts.total + recoveryCounts.total + 1;
      if (!automaticRecovery) {
        if (nextBaseCategoryCount > baseCategoryCeilings[normalized] || nextBaseTotalCount > baseTotalLimit) {
          aborted = true;
          return false;
        }
      } else {
        if (nextRecoveryTotalCount > maxAutomaticRecoveries || nextTotalCount > limit) {
          aborted = true;
          return false;
        }
        if (normalized === 'reconciliationAfterUncertainResult') {
          if (nextRecoveryCategoryCount !== 1) {
            aborted = true;
            return false;
          }
        } else {
          if (baseCounts[normalized] < 1 || nextRecoveryCategoryCount > 1) {
            aborted = true;
            return false;
          }
        }
      }
      if (nextTotalCount > limit) {
        aborted = true;
        return false;
      }
      if (!automaticRecovery) {
        baseCounts[normalized] += 1;
        baseCounts.total += 1;
      } else {
        recoveryCounts[normalized] += 1;
        recoveryCounts.total += 1;
        automaticRecoveries += 1;
      }
      return true;
    }
  });
}

function singleFlightState() {
  let currentToken = null;
  let currentOperation = null;
  let sequence = 0;
  return Object.freeze({
    get busy() { return currentToken !== null; },
    get activeTokenId() { return currentToken ? currentToken.id : null; },
    acquire(factory) {
      if (currentToken) return currentOperation;
      if (typeof factory !== 'function') throw new Error('singleFlight factory must be a function.');
      sequence += 1;
      const token = Object.freeze({ id: sequence });
      const operation = factory(token);
      currentToken = token;
      currentOperation = Object.freeze({ token, value: operation });
      return currentOperation;
    },
    release(token) {
      if (!currentToken || !token || token.id !== currentToken.id) return false;
      currentToken = null;
      currentOperation = null;
      return true;
    }
  });
}

function summarize(id) {
  const tranche = scenario(id);
  const expected = deriveExpected(tranche);
  const ceiling = deriveCeiling(tranche);
  const oracle = ORACLES[id];
  return deepFreeze({ id, tranche, expected, ceiling, oracle: deepFreeze(clone(oracle)) });
}

function accumulatedResidues(ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw new Error('ids must be a non-empty array.');
  const totals = { rooms: 0, presences: 0, gameStates: 0, rtdbNodes: 0, requestRowsExpected: 0, requestRowsCeiling: 0 };
  ids.forEach((id) => {
    const tranche = scenario(id);
    const expected = deriveExpected(tranche);
    const ceiling = deriveCeiling(tranche);
    totals.rooms += expected.residues.rooms;
    totals.presences += expected.residues.presences;
    totals.gameStates += expected.residues.gameStates;
    totals.rtdbNodes += expected.residues.rtdbNodesPerRoomMax;
    totals.requestRowsExpected += expected.residues.requestRows;
    totals.requestRowsCeiling += ceiling.residues.requestRows;
  });
  totals.firebaseAnonymousProfilePoolMax = 31;
  return deepFreeze(totals);
}

module.exports = deepFreeze({
  version: VERSION,
  maxPlayers: MAX_PLAYERS,
  maxGlobalRecoveries: MAX_GLOBAL_RECOVERIES,
  operationCategories: OPERATION_CATEGORIES,
  approvedTranches: APPROVED_TRANCHES,
  oracles: ORACLES,
  scenario,
  validateTrancheDefinition,
  subscribersCount,
  p120,
  p30,
  p90,
  deriveExpected,
  deriveCeiling,
  recoveryBudgetState,
  operationBudgetState,
  singleFlightState,
  summarize,
  accumulatedResidues
});