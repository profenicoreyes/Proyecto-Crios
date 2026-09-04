const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
const model = require(path.join(repo, 'tests', 'live-room-capacity-model.js'));

let total = 0;
let failed = 0;
function check(condition, message) {
  total += 1;
  if (!condition) {
    failed += 1;
    console.error('FAIL ' + message);
  }
}
function equal(actual, expected, message) {
  check(actual === expected, (message || 'values differ') + ' expected=' + expected + ' actual=' + actual);
}
function deepEqual(actual, expected, message) {
  check(JSON.stringify(actual) === JSON.stringify(expected), (message || 'values differ') + ' expected=' + JSON.stringify(expected) + ' actual=' + JSON.stringify(actual));
}
function throws(fn, pattern, message) {
  let error = null;
  try { fn(); } catch (current) { error = current; }
  check(Boolean(error), message || 'expected error');
  if (pattern) check(pattern.test(String(error && error.message || error)), 'unexpected error message: ' + String(error && error.message || error));
}

function createFetchPoison() {
  let calls = 0;
  const poison = function fetchPoison() {
    calls += 1;
    throw new Error('REAL_NETWORK_FORBIDDEN');
  };
  poison.calls = function() { return calls; };
  return poison;
}

function withFetchPoison(run) {
  const original = globalThis.fetch;
  const poison = createFetchPoison();
  globalThis.fetch = poison;
  try {
    equal(globalThis.fetch, poison, 'global fetch poisoned during simulation');
    const result = run(poison);
    equal(globalThis.fetch, poison, 'global fetch remains poisoned during simulation body');
    return result;
  } finally {
    globalThis.fetch = original;
  }
}

function createVirtualClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now() { return now; },
    setTimeout(callback, ms) {
      const id = nextId += 1;
      timers.set(id, { id, at: now + ms, callback, interval: false, delay: ms });
      return id;
    },
    setInterval(callback, ms) {
      const id = nextId += 1;
      timers.set(id, { id, at: now + ms, callback, interval: true, delay: ms });
      return id;
    },
    clear(id) { timers.delete(id); },
    runUntil(limit) {
      while (true) {
        const due = Array.from(timers.values())
          .filter((timer) => timer.at < limit)
          .sort((left, right) => left.at - right.at || left.id - right.id)[0];
        if (!due) break;
        now = due.at;
        timers.delete(due.id);
        due.callback();
        if (due.interval) timers.set(due.id, { id: due.id, at: now + due.delay, callback: due.callback, interval: true, delay: due.delay });
      }
      now = limit;
    },
    pendingAt(at) {
      return Array.from(timers.values()).filter((timer) => timer.at === at).length;
    },
    pendingCount() {
      return timers.size;
    }
  };
}

function createPrng(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function createFakeRealtimeTransport() {
  const subscribers = new Map();
  const calls = { subscribe: 0, publish: 0, callbacks: 0 };
  return {
    subscribe(uid, callback) {
      subscribers.set(uid, callback);
      calls.subscribe += 1;
    },
    publish(signal) {
      calls.publish += 1;
      subscribers.forEach((callback) => {
        calls.callbacks += 1;
        callback(signal);
      });
    },
    subscriberCount() { return subscribers.size; },
    calls
  };
}

function createFakeClients(fetchPoison) {
  const calls = { create: 0, getLiveRoom: 0, join: 0, heartbeat: 0, rosterRead: 0, gameStateRead: 0, missionCompletion: 0 };
  return {
    createRoom() { calls.create += 1; return { roomId: 'room-1' }; },
    getLiveRoom() { calls.getLiveRoom += 1; return { roomId: 'room-1' }; },
    join() { calls.join += 1; return { roomId: 'room-1' }; },
    heartbeat() { calls.heartbeat += 1; return { roomId: 'room-1' }; },
    rosterRead() { calls.rosterRead += 1; return { registeredParticipantCount: 0 }; },
    gameStateRead() { calls.gameStateRead += 1; return { revision: calls.gameStateRead }; },
    missionCompletion() { calls.missionCompletion += 1; return { changed: true }; },
    fetchPoison,
    calls
  };
}

function loadBrowserApi(sourcePath, contextExtras) {
  const source = fs.readFileSync(sourcePath, 'utf8');
  const documentStub = {
    readyState: 'loading',
    visibilityState: 'visible',
    addEventListener() {},
    getElementById() { return null; },
    createElement() { return {}; },
    body: { appendChild() {} }
  };
  const windowStub = Object.assign({
    document: documentStub,
    location: { href: 'https://example.test/' },
    setInterval() { return 1; },
    clearInterval() {},
    setTimeout() { return 1; },
    clearTimeout() {},
    addEventListener() {},
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    crypto: {
      randomUUID() { return '00000000-0000-4000-8000-000000000001'; },
      getRandomValues(bytes) { for (let index = 0; index < bytes.length; index += 1) bytes[index] = index; return bytes; }
    }
  }, contextExtras && contextExtras.window || {});
  const context = Object.assign({
    window: windowStub,
    document: documentStub,
    URL,
    URLSearchParams,
    Uint8Array,
    Object,
    Array,
    String,
    Number,
    Boolean,
    JSON,
    Math,
    Date,
    Promise,
    Map,
    Set,
    console
  }, contextExtras && contextExtras.globals || {});
  windowStub.window = windowStub;
  vm.createContext(context);
  vm.runInContext(source, context, { filename: sourcePath });
  return { window: windowStub, source };
}

function loadProductApis() {
  const runtime = loadBrowserApi(path.join(repo, 'js', 'runtime', 'live-room', 'runtime-live-room-player.js'));
  const studio = loadBrowserApi(path.join(repo, 'js', 'studio', 'live-room', 'studio-live-room-host.js'));
  const host = loadBrowserApi(path.join(repo, 'js', 'host', 'host-console.js'));
  const reconciliation = loadBrowserApi(path.join(repo, 'js', 'live-room', 'live-room-game-state-reconciliation.js'));
  return {
    runtime: runtime.window.CRIOS_RUNTIME_LIVE_ROOM_PLAYER,
    studio: studio.window.CRIOS_STUDIO_LIVE_ROOM_HOST,
    host: host.window.CRIOS_HOST_CONSOLE,
    reconciliation: reconciliation.window.CRIOS_LIVE_ROOM_GAME_STATE_RECONCILIATION,
    sources: [runtime.source, studio.source, host.source, reconciliation.source].join('\n')
  };
}

function createIndependentSimulator(summary, dependencies) {
  const tranche = summary.tranche;
  const subscribers = tranche.players + 1;
  const durationMs = tranche.durationMinutes * 60 * 1000;
  const clock = dependencies.clock;
  const clients = dependencies.clients;
  const transport = dependencies.transport;
  const budget = dependencies.operationBudget;
  const signalDelayMs = Number.isInteger(dependencies.signalDelayMs) ? dependencies.signalDelayMs : 300;
  const periodicDelayFactory = typeof dependencies.periodicDelayFactory === 'function' ? dependencies.periodicDelayFactory : function() { return 90000; };
  const counters = {
    create: 0,
    getLiveRoom: 0,
    join: 0,
    heartbeat: 0,
    rosterRead: 0,
    gameStateRead: 0,
    missionCompletion: 0,
    presenceWrites: 0,
    gameStateChangeWrites: 0,
    burstCallbacks: 0,
    requestRows: 0,
    foregroundRecoveries: 0,
    boundaryEvents: 0,
    burstRefreshRequests: 0,
    burstRefreshExecuted: 0
  };
  const gameReadBySubscriber = new Map();
  const lastGameReadAt = new Map();
  const pendingBurstRefreshBySubscriber = new Map();
  const ids = ['host-console'];
  for (let index = 1; index <= tranche.players; index += 1) ids.push('player-' + index);

  function consume(category, work) {
    if (!budget.consume(category)) return false;
    work();
    return true;
  }

  function requestRow(kind) {
    if (kind === 'create' || kind === 'join' || kind === 'heartbeat' || kind === 'missionCompletion') counters.requestRows += 1;
  }

  function readGameState(subscriberId) {
    return consume('gameStateRead', function() {
      clients.gameStateRead();
      counters.gameStateRead += 1;
      lastGameReadAt.set(subscriberId, clock.now());
      gameReadBySubscriber.set(subscriberId, (gameReadBySubscriber.get(subscriberId) || 0) + 1);
    });
  }

  function writePresence() { counters.presenceWrites += 1; }
  function heartbeat() {
    return consume('heartbeat', function() {
      clients.heartbeat();
      counters.heartbeat += 1;
      requestRow('heartbeat');
      writePresence();
    });
  }
  function rosterRead() {
    return consume('rosterRead', function() {
      clients.rosterRead();
      counters.rosterRead += 1;
    });
  }
  function getLiveRoom() {
    return consume('getLiveRoom', function() {
      clients.getLiveRoom();
      counters.getLiveRoom += 1;
    });
  }
  function join() {
    return consume('join', function() {
      clients.join();
      counters.join += 1;
      requestRow('join');
      writePresence();
    });
  }
  function completeMission() {
    return consume('missionCompletion', function() {
      clients.missionCompletion();
      counters.missionCompletion += 1;
      requestRow('missionCompletion');
      counters.gameStateChangeWrites += 1;
    });
  }

  function requestSignalRefresh(subscriberId) {
    counters.burstRefreshRequests += 1;
    if (pendingBurstRefreshBySubscriber.get(subscriberId)) return pendingBurstRefreshBySubscriber.get(subscriberId);
    const scheduled = Object.freeze({ subscriberId, at: clock.now() + signalDelayMs });
    pendingBurstRefreshBySubscriber.set(subscriberId, scheduled);
    clock.setTimeout(function() {
      const current = pendingBurstRefreshBySubscriber.get(subscriberId);
      if (!current || current.at !== scheduled.at) return;
      pendingBurstRefreshBySubscriber.delete(subscriberId);
      counters.burstRefreshExecuted += 1;
      readGameState(subscriberId);
    }, signalDelayMs);
    return scheduled;
  }

  function scheduleInterval(startMs, intervalMs, callback) {
    for (let at = startMs; at < durationMs; at += intervalMs) {
      clock.setTimeout(callback.bind(null, at), at - clock.now());
    }
  }

  function subscribeAll() {
    ids.forEach((id) => {
      transport.subscribe(id, function(signal) {
        if (signal && signal.type === 'game-state-change') {
          counters.burstCallbacks += 1;
          requestSignalRefresh(id);
        }
      });
    });
  }

  function run() {
    equal(globalThis.fetch, clients.fetchPoison, 'fetch poison visible inside simulator');
    consume('create', function() {
      clients.createRoom();
      counters.create += 1;
      requestRow('create');
    });
    rosterRead();
    subscribeAll();

    getLiveRoom();
    heartbeat('host-console');
    rosterRead();
    readGameState('host-console');

    for (let index = 1; index <= tranche.players; index += 1) {
      getLiveRoom();
      join();
      readGameState('player-' + index);
    }

    scheduleInterval(120000, 120000, function() { heartbeat('host-console'); });
    for (let index = 1; index <= tranche.players; index += 1) scheduleInterval(120000, 120000, function() { heartbeat('player-' + index); });
    scheduleInterval(30000, 30000, function() { rosterRead(); });
    (function schedulePeriodicReads() {
      for (let at = periodicDelayFactory(); at < durationMs; at += periodicDelayFactory()) {
        const scheduledAt = at;
        clock.setTimeout(function() { ids.forEach(readGameState); }, scheduledAt - clock.now());
      }
    })();

    clock.setTimeout(function() {
      counters.foregroundRecoveries += 1;
      heartbeat('host-console');
      rosterRead();
      readGameState('host-console');
    }, 31000);
    clock.setTimeout(function() {
      counters.foregroundRecoveries += 1;
      heartbeat('player-1');
      readGameState('player-1');
    }, 32000);
    clock.setTimeout(function() {
      for (let index = 0; index < tranche.burstCompletions; index += 1) {
        completeMission();
        transport.publish({ type: 'game-state-change', eventId: 'burst-' + index });
      }
    }, 121000);
    clock.setTimeout(function() { counters.boundaryEvents += 1; }, durationMs);

    clock.runUntil(durationMs);
    const countsAtBoundary = budget.counts;
    const boundaryPending = clock.pendingAt(durationMs);
    clock.runUntil(durationMs + 1);
    return {
      counters,
      subscribers,
      perSubscriberGameReads: Object.freeze(Object.fromEntries(gameReadBySubscriber.entries())),
      pendingAtEndBoundary: boundaryPending,
      boundaryCountsSnapshot: countsAtBoundary,
      pendingAfterBoundaryRun: clock.pendingCount()
    };
  }

  return Object.freeze({ run });
}

function createBudgetConfig(summary) {
  return {
    baseTotalLimit: summary.ceiling.appsScript.total,
    hardLimit: summary.ceiling.hardLimit,
    baseCategoryCeilings: {
      create: summary.ceiling.appsScript.create,
      getLiveRoom: summary.ceiling.appsScript.getLiveRoom,
      join: summary.ceiling.appsScript.join,
      heartbeat: summary.ceiling.appsScript.heartbeat,
      rosterRead: summary.ceiling.appsScript.rosterRead,
      gameStateRead: summary.ceiling.appsScript.gameStateRead,
      missionCompletion: summary.ceiling.appsScript.missionCompletion,
      reconciliationAfterUncertainResult: summary.ceiling.appsScript.reconciliationAfterUncertainResult
    },
    maxAutomaticRecoveries: model.maxGlobalRecoveries
  };
}

function invokeBudgetedOperation(budget, category, clientCounter, options) {
  const before = clientCounter.value;
  const accepted = budget.consume(category, options);
  if (accepted) clientCounter.value += 1;
  return { accepted, before, after: clientCounter.value };
}

check(!/require\(['"](http|https|net|tls|undici)['"]\)/.test(fs.readFileSync(__filename, 'utf8')), 'test imports no real transport modules');

{
  const product = loadProductApis();
  equal(product.runtime.heartbeatIntervalMs, 120000, 'runtime heartbeat matches product');
  equal(product.studio.heartbeatIntervalMs, 120000, 'studio heartbeat matches product');
  equal(product.studio.rosterRefreshIntervalMs, 30000, 'studio roster matches product');
  equal(product.host.heartbeatIntervalMs, 120000, 'host heartbeat matches product');
  equal(product.host.rosterRefreshIntervalMs, 30000, 'host roster matches product');
  equal(product.reconciliation.defaultPolicy.periodicBaseMs, 90000, 'reconciliation periodic base matches product');
  equal(product.reconciliation.defaultPolicy.periodicJitterMs, 30000, 'reconciliation periodic jitter matches product');
  equal(product.reconciliation.defaultPolicy.minRefreshIntervalMs, 30000, 'reconciliation min refresh matches product');
  equal(product.reconciliation.defaultPolicy.signalDebounceMs, 300, 'reconciliation debounce matches product');
}

check(Object.isFrozen(model), 'model exported frozen');
equal(model.version, '1.0.0', 'model version exact');
equal(model.maxPlayers, 30, 'max players exact');
equal(model.maxGlobalRecoveries, 1, 'single automatic recovery budget exact');
deepEqual(model.operationCategories, ['create', 'getLiveRoom', 'join', 'heartbeat', 'rosterRead', 'gameStateRead', 'missionCompletion', 'reconciliationAfterUncertainResult'], 'operation categories exact');
deepEqual(Object.keys(model.approvedTranches).sort(), ['T1', 'T2', 'T3', 'T4'], 'approved tranches exact');
deepEqual(model.scenario('T1'), { id: 'T1', players: 5, durationMinutes: 10, burstCompletions: 1 }, 'T1 exact definition');
deepEqual(model.scenario('T4'), { id: 'T4', players: 30, durationMinutes: 20, burstCompletions: 4 }, 'T4 exact definition');

throws(function() { model.scenario('T0'); }, /Unknown tranche id/, 'unknown tranche rejected');
throws(function() { model.validateTrancheDefinition({ id: 'T1', players: 31, durationMinutes: 10, burstCompletions: 1 }); }, /maximum of 30/, 'players > 30 rejected');
throws(function() { model.validateTrancheDefinition({ id: 'T1', players: 5.5, durationMinutes: 10, burstCompletions: 1 }); }, /integer/, 'fractional players rejected');
throws(function() { model.validateTrancheDefinition({ id: 'T1', players: -1, durationMinutes: 10, burstCompletions: 1 }); }, /integer/, 'negative players rejected');
throws(function() { model.validateTrancheDefinition({ id: 'T1', players: 5, durationMinutes: 10 }); }, /shape is invalid/, 'incomplete tranche rejected');

equal(model.p120(10), 4, 'p120 exact for 10 minutes');
equal(model.p30(10), 19, 'p30 exact for 10 minutes');
equal(model.p90(10), 6, 'p90 exact for 10 minutes');
equal(model.p120(15), 7, 'p120 exact for 15 minutes');
equal(model.p90(20), 13, 'p90 exact for 20 minutes');

{
  const budget = model.recoveryBudgetState();
  check(budget.consume(), 'first automatic recovery allowed');
  check(!budget.consume(), 'second automatic recovery aborts');
  check(budget.aborted, 'budget becomes aborted after second recovery');
}

{
  const budget = model.operationBudgetState({
    baseTotalLimit: 2,
    hardLimit: 3,
    baseCategoryCeilings: {
      create: 1,
      getLiveRoom: 0,
      join: 0,
      heartbeat: 1,
      rosterRead: 0,
      gameStateRead: 0,
      missionCompletion: 0,
      reconciliationAfterUncertainResult: 0
    },
    maxAutomaticRecoveries: 1
  });
  check(Object.isFrozen(budget), 'operation budget exported frozen');
  check(budget.consume('create'), 'first budgeted operation accepted');
  check(budget.consume('heartbeat'), 'second budgeted operation accepted');
  check(!budget.consume('heartbeat'), 'category ceiling violation rejected before remote effect');
  check(budget.aborted, 'operation budget aborts after category ceiling exceeded');
  check(!budget.consume('join'), 'operations stay rejected after abort');
  equal(budget.counts.total, 2, 'rejected attempts do not increment totals');
  equal(budget.counts.create, 1, 'accepted create counted once');
  equal(budget.counts.heartbeat, 1, 'accepted heartbeat counted once');
  equal(budget.baseCounts.heartbeat, 1, 'normal counts tracked independently');
  equal(budget.recoveryCounts.heartbeat, 0, 'recovery counts remain independent from normal counts');
}

throws(function() {
  model.operationBudgetState(2);
}, /plain object/, 'scalar operation budget config rejected');
throws(function() {
  model.operationBudgetState({ hardLimit: 1, baseTotalLimit: 1, maxAutomaticRecoveries: 1 });
}, /shape is invalid/, 'incomplete operation budget config rejected');
throws(function() {
  model.operationBudgetState({
    baseTotalLimit: 1,
    hardLimit: 2,
    baseCategoryCeilings: { create: 1 },
    maxAutomaticRecoveries: 1
  });
}, /shape is invalid/, 'partial category ceilings rejected');
throws(function() {
  model.operationBudgetState({
    baseTotalLimit: 2,
    hardLimit: 3,
    baseCategoryCeilings: {
      create: 1,
      getLiveRoom: 1,
      join: 0,
      heartbeat: 0,
      rosterRead: 0,
      gameStateRead: 0,
      missionCompletion: 0,
      reconciliationAfterUncertainResult: 0
    },
    maxAutomaticRecoveries: 2
  });
}, /must equal MAX_GLOBAL_RECOVERIES/, 'maxAutomaticRecoveries different from global single recovery rejected');
throws(function() {
  model.operationBudgetState({
    baseTotalLimit: 2,
    hardLimit: 4,
    baseCategoryCeilings: {
      create: 1,
      getLiveRoom: 1,
      join: 0,
      heartbeat: 0,
      rosterRead: 0,
      gameStateRead: 0,
      missionCompletion: 0,
      reconciliationAfterUncertainResult: 0
    },
    maxAutomaticRecoveries: 1
  });
}, /hardLimit must equal baseTotalLimit/, 'hard limit inconsistency rejected');
throws(function() {
  model.operationBudgetState({
    baseTotalLimit: 3,
    hardLimit: 4,
    baseCategoryCeilings: {
      create: 1,
      getLiveRoom: 1,
      join: 0,
      heartbeat: 0,
      rosterRead: 0,
      gameStateRead: 0,
      missionCompletion: 0,
      reconciliationAfterUncertainResult: 0
    },
    maxAutomaticRecoveries: 1
  });
}, /sum of baseCategoryCeilings must equal baseTotalLimit/, 'sum of category ceilings inconsistency rejected');
throws(function() {
  model.operationBudgetState({
    baseTotalLimit: 4,
    hardLimit: 5,
    baseCategoryCeilings: {
      create: 1,
      getLiveRoom: 1,
      join: 1,
      heartbeat: 0,
      rosterRead: 0,
      gameStateRead: 0,
      missionCompletion: 0,
      reconciliationAfterUncertainResult: 1
    },
    maxAutomaticRecoveries: 1
  });
}, /base ceiling must be exactly 0/, 'reconciliation base ceiling different from zero rejected');

{
  const flight = model.singleFlightState();
  const first = flight.acquire(function(token) { return { tokenId: token.id, requestId: 'req-1' }; });
  const second = flight.acquire(function(token) { return { tokenId: token.id, requestId: 'req-2' }; });
  equal(first.token.id, second.token.id, 'concurrent acquires reuse the same token');
  equal(first.value.requestId, 'req-1', 'concurrent acquires reuse the first operation');
  check(flight.release(first.token), 'current token releases slot');
  check(!flight.busy, 'release clears busy slot');
  const third = flight.acquire(function(token) { return { tokenId: token.id, requestId: 'req-3' }; });
  check(third.token.id !== first.token.id, 'subsequent operation gets new token');
  check(!flight.release(first.token), 'stale token cannot release new slot');
  check(flight.busy, 'stale release leaves new slot busy');
  check(flight.release(third.token), 'new token releases new slot');
}

{
  const seedA = createPrng(123);
  const seedB = createPrng(123);
  const seedC = createPrng(456);
  const valuesA = [seedA(), seedA(), seedA(), seedA()];
  const valuesB = [seedB(), seedB(), seedB(), seedB()];
  const valuesC = [seedC(), seedC(), seedC(), seedC()];
  deepEqual(valuesA, valuesB, 'same seed reproduces deterministic jitter sequence');
  check(JSON.stringify(valuesA) !== JSON.stringify(valuesC), 'different seeds produce different jitter sequence');
}

['T1', 'T2', 'T3', 'T4'].forEach(function(id) {
  const summary = model.summarize(id);
  const expected = summary.expected;
  const ceiling = summary.ceiling;
  const oracle = summary.oracle;
  const result = withFetchPoison(function(fetchPoison) {
    const clock = createVirtualClock();
    const clients = createFakeClients(fetchPoison);
    const transport = createFakeRealtimeTransport();
    const budget = model.operationBudgetState(createBudgetConfig(summary));
    const simulator = createIndependentSimulator(summary, {
      clock,
      clients,
      transport,
      operationBudget: budget,
      signalDelayMs: 300,
      periodicDelayFactory: function() { return 90000; }
    });
    const run = simulator.run();
    equal(fetchPoison.calls(), 0, id + ' normal scenario performs zero real network calls');
    return run;
  });

  equal(result.pendingAtEndBoundary, 1, id + ' leaves exact-boundary timer pending at durationMs');
  equal(result.counters.boundaryEvents, 1, id + ' executes exact-boundary timer only after durationMs + 1');
  equal(result.boundaryCountsSnapshot.total, oracle.appsScriptExpectedTotal, id + ' boundary timer is excluded from tranche counters');
  equal(result.counters.rosterRead >= 2, true, id + ' includes Studio roster initial and Console roster initial');
  equal(result.counters.heartbeat >= 1, true, id + ' includes Console heartbeat initial');
  equal(result.counters.join, summary.tranche.players, id + ' joins exact');
  equal(result.counters.presenceWrites, expected.firebase.presenceWrites, id + ' presence writes match expected simulation');
  equal(result.counters.burstCallbacks, oracle.burstCallbacks, id + ' burst callbacks exact');
  equal(result.counters.requestRows, oracle.requestRowsExpected, id + ' request rows exact');
  equal(result.counters.heartbeat, expected.appsScript.heartbeat, id + ' heartbeat expected exact');
  equal(result.counters.rosterRead, expected.appsScript.rosterRead, id + ' roster expected exact');
  equal(result.counters.gameStateRead, expected.appsScript.gameStateRead, id + ' game-state reads expected exact');
  equal(expected.appsScript.total, oracle.appsScriptExpectedTotal, id + ' expected total exact');
  equal(ceiling.appsScript.total, oracle.appsScriptCeilingTotal, id + ' ceiling total exact');
  equal(ceiling.hardLimit, oracle.hardLimit, id + ' hard limit exact');
  equal(expected.residues.requestRows, oracle.requestRowsExpected, id + ' request row residue exact');
  equal(ceiling.residues.requestRows, oracle.requestRowsCeiling, id + ' request row ceiling exact');
  equal(expected.firebase.presenceWrites, oracle.presenceWritesExpected, id + ' expected presence writes exact');
  equal(ceiling.firebase.presenceWrites, oracle.presenceWritesCeiling, id + ' ceiling presence writes exact');
  equal(ceiling.firebase.presenceCallbacksHardLimit, oracle.presenceWritesCeiling * expected.timing.subscribers, id + ' presence callback hard limit exact');
  equal(expected.firebase.gameStateChangeWrites, summary.tranche.burstCompletions, id + ' game-state change writes equal B');
  equal(expected.firebase.burstCallbacks, oracle.burstCallbacks, id + ' burst callback formula exact');
  equal(expected.residues.rtdbNodesPerRoomMax, expected.timing.subscribers, id + ' RTDB cardinality capped at S per room');
  equal(result.counters.create, 1, id + ' creates one room locally');
  equal(result.counters.getLiveRoom, expected.appsScript.getLiveRoom, id + ' getLiveRoom exact');
  equal(result.counters.missionCompletion, summary.tranche.burstCompletions, id + ' mission completions exact');
  equal(result.counters.foregroundRecoveries, 2, id + ' simulates exactly two visibility recoveries');
  equal(result.counters.burstRefreshExecuted, expected.timing.subscribers, id + ' burst executes exactly one coalesced refresh per subscriber');
  check(result.counters.burstRefreshRequests >= oracle.burstCallbacks, id + ' every burst callback requests coalesced refresh');
  equal(result.perSubscriberGameReads['host-console'] >= 3, true, id + ' host console reads initial, recovery and later events');
  equal(result.perSubscriberGameReads['player-1'] >= 3, true, id + ' player one reads initial, recovery and later events');
  if (summary.tranche.players >= 2) {
    equal(!Object.prototype.hasOwnProperty.call(result.perSubscriberGameReads, 'player-' + (summary.tranche.players + 1)), true, id + ' subscriber set stays bounded');
  }
});

['T1', 'T2', 'T3', 'T4'].forEach(function(id) {
  const summary = model.summarize(id);
  const ceiling = summary.ceiling;
  const prngA = createPrng(20260904);
  const prngB = createPrng(20260904);
  const prngC = createPrng(20260905);
  const delaysA = [];
  const delaysB = [];
  const delaysC = [];
  for (let index = 0; index < 8; index += 1) {
    const a = 60000 + Math.floor(prngA() * 60001);
    const b = 60000 + Math.floor(prngB() * 60001);
    const c = 60000 + Math.floor(prngC() * 60001);
    delaysA.push(a);
    delaysB.push(b);
    delaysC.push(c);
    check(a >= 60000 && a <= 120000, id + ' jittered delay A stays inside approved range');
    check(c >= 60000 && c <= 120000, id + ' jittered delay C stays inside approved range');
  }
  deepEqual(delaysA, delaysB, id + ' jitter sequence reproducible with same seed');
  check(JSON.stringify(delaysA) !== JSON.stringify(delaysC), id + ' jitter sequence differs with different seed');

  const jittered = withFetchPoison(function(fetchPoison) {
    const clock = createVirtualClock();
    const clients = createFakeClients(fetchPoison);
    const transport = createFakeRealtimeTransport();
    const budget = model.operationBudgetState(createBudgetConfig(summary));
    const periodicPrng = createPrng(20260904);
    const simulator = createIndependentSimulator(summary, {
      clock,
      clients,
      transport,
      operationBudget: budget,
      signalDelayMs: 300,
      periodicDelayFactory: function() { return 60000 + Math.floor(periodicPrng() * 60001); }
    });
    const run = simulator.run();
    equal(fetchPoison.calls(), 0, id + ' jittered scenario performs zero real network calls');
    return { run, counts: budget.counts };
  });

  check(jittered.counts.total <= ceiling.appsScript.total, id + ' jittered scenario stays within conservative ceiling');
});

['T1', 'T2', 'T3', 'T4'].forEach(function(id) {
  const summary = model.summarize(id);
  const config = createBudgetConfig(summary);

  {
    const budget = model.operationBudgetState(config);
    const fakeClient = { value: 0 };
    const firstNormal = invokeBudgetedOperation(budget, 'heartbeat', fakeClient);
    check(firstNormal.accepted, id + ' first heartbeat normal accepted before retry');
    const retry = invokeBudgetedOperation(budget, 'heartbeat', fakeClient, { automaticRecovery: true });
    check(retry.accepted, id + ' explicit heartbeat retry accepted');
    for (let count = 0; count < config.baseCategoryCeilings.heartbeat - 1; count += 1) {
      const invoked = invokeBudgetedOperation(budget, 'heartbeat', fakeClient);
      check(invoked.accepted, id + ' remaining normal heartbeat accepted after retry');
    }
    equal(budget.baseCounts.heartbeat, config.baseCategoryCeilings.heartbeat, id + ' normal heartbeat count reaches base ceiling exactly');
    equal(budget.recoveryCounts.heartbeat, 1, id + ' heartbeat recovery count is exactly one');
    equal(budget.counts.heartbeat, config.baseCategoryCeilings.heartbeat + 1, id + ' heartbeat aggregate reaches base+1 only via retry');
    check(!budget.aborted, id + ' budget remains active after one retry plus full normal heartbeat budget');

    model.operationCategories.forEach(function(category) {
      if (category === 'heartbeat') return;
      for (let count = 0; count < config.baseCategoryCeilings[category]; count += 1) {
        const invoked = invokeBudgetedOperation(budget, category, fakeClient);
        check(invoked.accepted, id + ' remaining category filled after heartbeat retry for ' + category);
      }
    });
    equal(budget.baseCounts.total, config.baseTotalLimit, id + ' base total reaches exact ceiling after filling all normal categories');
    equal(budget.counts.total, config.hardLimit, id + ' aggregate total reaches hard limit exactly after single retry');
    check(!budget.aborted, id + ' budget remains non-aborted at exact hard limit');
  }

  model.operationCategories.forEach(function(category) {
    const budget = model.operationBudgetState(config);
    const fakeClient = { value: 0 };
    for (let count = 0; count < config.baseCategoryCeilings[category]; count += 1) {
      const invoked = invokeBudgetedOperation(budget, category, fakeClient);
      check(invoked.accepted, id + ' accepts ' + category + ' up to category ceiling');
    }
    const beforeRejected = fakeClient.value;
    const rejected = invokeBudgetedOperation(budget, category, fakeClient);
    check(!rejected.accepted, id + ' rejects normal operation after category ceiling for ' + category);
    equal(fakeClient.value, beforeRejected, id + ' category rejection creates zero fake client effects for ' + category);
    check(budget.aborted, id + ' category overflow aborts budget for ' + category);
  });

  {
    const budget = model.operationBudgetState(config);
    const fakeClient = { value: 0 };
    const earlyRecovery = invokeBudgetedOperation(budget, 'reconciliationAfterUncertainResult', fakeClient, { automaticRecovery: true });
    check(earlyRecovery.accepted, id + ' early reconciliation recovery accepted');
    model.operationCategories.forEach(function(category) {
      for (let count = 0; count < config.baseCategoryCeilings[category]; count += 1) {
        const invoked = invokeBudgetedOperation(budget, category, fakeClient);
        check(invoked.accepted, id + ' base category fills after early reconciliation for ' + category);
      }
    });
    equal(budget.baseCounts.total, config.baseTotalLimit, id + ' base total remains reachable after early reconciliation');
    equal(budget.recoveryCounts.reconciliationAfterUncertainResult, 1, id + ' reconciliation recovery count is exactly one');
    equal(budget.counts.total, config.hardLimit, id + ' aggregate reaches hard limit with early reconciliation');
    check(!budget.aborted, id + ' early reconciliation does not force abort');
  }

  {
    const budget = model.operationBudgetState(config);
    const fakeClient = { value: 0 };
    model.operationCategories.forEach(function(category) {
      for (let count = 0; count < config.baseCategoryCeilings[category]; count += 1) {
        const invoked = invokeBudgetedOperation(budget, category, fakeClient);
        check(invoked.accepted, id + ' fills category ceiling for ' + category + ' while building base total');
      }
    });
    equal(budget.counts.total, summary.ceiling.appsScript.total, id + ' filled all categories reaches exact base total');
    const recovery = invokeBudgetedOperation(budget, 'reconciliationAfterUncertainResult', fakeClient, { automaticRecovery: true });
    check(recovery.accepted, id + ' explicit recovery accepted at hard limit boundary');
    equal(budget.counts.total, summary.ceiling.hardLimit, id + ' explicit recovery reaches exact hard limit');
    equal(budget.automaticRecoveries, 1, id + ' explicit recovery increments global recovery counter');
    const beforeSecondRecovery = fakeClient.value;
    const secondRecovery = invokeBudgetedOperation(budget, 'heartbeat', fakeClient, { automaticRecovery: true });
    check(!secondRecovery.accepted, id + ' second explicit recovery rejected');
    equal(fakeClient.value, beforeSecondRecovery, id + ' second recovery has zero fake client effects');
    check(budget.aborted, id + ' second recovery aborts budget');
  }

  {
    const budget = model.operationBudgetState(config);
    const fakeClient = { value: 0 };
    const retryWithoutBase = invokeBudgetedOperation(budget, 'heartbeat', fakeClient, { automaticRecovery: true });
    check(!retryWithoutBase.accepted, id + ' retry without prior normal operation is rejected');
    equal(fakeClient.value, 0, id + ' retry without prior normal causes zero fake client effects');
    check(budget.aborted, id + ' retry without prior normal aborts fail-closed');
  }

  {
    const budget = model.operationBudgetState(config);
    throws(function() {
      budget.consume('unknown');
    }, /Unknown Apps Script operation category/, id + ' unknown category fails closed');
    throws(function() {
      budget.consume('heartbeat', true);
    }, /plain object/, id + ' malformed scalar options fail closed');
    throws(function() {
      budget.consume('heartbeat', { automaticRecovery: true, extra: true });
    }, /shape is invalid/, id + ' malformed option shape fails closed');
    throws(function() {
      budget.consume('heartbeat', { automaticRecovery: 'yes' });
    }, /must be boolean/, id + ' malformed automaticRecovery type fails closed');
  }

  if (id === 'T1') {
    const budget = model.operationBudgetState(config);
    const fakeClient = { value: 0 };
    for (let count = 0; count < config.baseCategoryCeilings.heartbeat; count += 1) {
      const invoked = invokeBudgetedOperation(budget, 'heartbeat', fakeClient);
      check(invoked.accepted, 'T1 accepts heartbeat within base ceiling while preventing 144-heartbeat fill');
    }
    const beforeRejected = fakeClient.value;
    const rejected = invokeBudgetedOperation(budget, 'heartbeat', fakeClient);
    check(!rejected.accepted, 'T1 rejects heartbeat above base ceiling and blocks 144-heartbeat fill');
    equal(fakeClient.value, beforeRejected, 'T1 heartbeat overflow causes zero fake client effects');
    check(budget.aborted, 'T1 heartbeat overflow aborts immediately');
  }
});

{
  const accumulated = model.accumulatedResidues(['T1', 'T2', 'T3', 'T4']);
  equal(accumulated.rooms, 4, 'accumulated room residues exact');
  equal(accumulated.presences, 69, 'accumulated presence residues exact');
  equal(accumulated.gameStates, 4, 'accumulated game-state residues exact');
  equal(accumulated.rtdbNodes, 69, 'accumulated RTDB nodes exact');
  equal(accumulated.firebaseAnonymousProfilePoolMax, 31, 'reused anonymous Firebase profile pool exact');
}

console.log('LIVE_ROOM_CAPACITY_MODEL_TEST_TOTAL=' + total);
console.log('LIVE_ROOM_CAPACITY_MODEL_TEST_FAILED=' + failed);
console.log('LIVE_ROOM_CAPACITY_MODEL_TEST_STATUS=' + (failed === 0 ? 'PASS' : 'FAIL'));
process.exitCode = failed === 0 ? 0 : 1;