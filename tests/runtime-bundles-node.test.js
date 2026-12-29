'use strict';

// The student page groups its scripts into generated bundles. This test keeps them honest:
// bundles must be fresh, preserve the original load order and never mix strict and sloppy files.
const fs = require('fs');
const path = require('path');
const {spawnSync} = require('child_process');

const repo = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const tool = require(path.join(repo, 'tools', 'build-runtime-bundles.js'));
let total = 0;
let failed = 0;
function check(value, message) { total += 1; if (!value) { failed += 1; console.error('FAIL ' + message); } }
function equal(actual, expected, message) { check(JSON.stringify(actual) === JSON.stringify(expected), message + ' actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected)); }

// Load order of the student page before bundling (index.html at 9e42410, without the Firebase CDN tags).
const PINNED_ORDER = [
  'js/config.js',
  'js/live-room/live-room-model.js',
  'js/live-room/live-room-game-state-model.js',
  'js/live-room/live-room-game-state-outbox.js',
  'js/live-room/live-room-game-state-reconciliation.js',
  'js/live-room/remote/live-room-contract.js',
  'js/live-room/remote/live-room-game-state-contract.js',
  'js/live-room/remote/live-room-client.js',
  'js/live-room/remote/live-room-game-state-client.js',
  'js/live-room/remote/live-room-groups-client.js',
  'js/live-room/remote/live-room-browser-bootstrap.js',
  'js/live-room/realtime/live-room-realtime-transport.js',
  'js/live-room/realtime/firebase-live-room-realtime-provider.js',
  'js/runtime/launch/runtime-launch-contract.js',
  'js/runtime/launch/runtime-launch-selection.js',
  'js/datos/taxonomia.js',
  'js/datos/campanas.js',
  'js/curriculum/anep-curriculum-catalog.js',
  'js/nucleo/registro-misiones.js',
  'js/misiones/matematica/geometria/areas/centro-energia.js',
  'js/misiones/matematica/geometria/areas/invernadero.js',
  'js/misiones/matematica/geometria/areas/banco-hielo.js',
  'js/misiones/matematica/geometria/areas/hangar-perforacion.js',
  'js/runtime/trace-core.js',
  'js/publication/publication-model.js',
  'js/publication/publication-normalizer.js',
  'js/publication/publication-validator.js',
  'js/publication/publication-canonicalizer.js',
  'js/publication/publication-hash.js',
  'js/publication/publication-memory-store.js',
  'js/publication/publication-service.js',
  'js/publication/publication-api.js',
  'js/publication/remote/remote-publication-contract.js',
  'js/publication/remote/remote-publication-client.js',
  'js/publication/remote/remote-publication-deployment-config.js',
  'js/publication/activation/activation-model.js',
  'js/publication/activation/activation-store.js',
  'js/publication/activation/activation-service.js',
  'js/publication/activation/activation-api.js',
  'js/publication/persistence/persistence-model.js',
  'js/publication/persistence/persistence-storage-adapter.js',
  'js/publication/persistence/persistent-publication-store.js',
  'js/publication/persistence/persistent-activation-store.js',
  'js/publication/persistence/persistence-coordinator.js',
  'js/publication/persistence/persistence-api.js',
  'js/runtime/missions/published-mission-spec.js',
  'js/runtime/missions/safe-expression.js',
  'js/runtime/missions/mission-handler-registry.js',
  'js/runtime/missions/declarative-area-handler.js',
  'js/runtime/missions/declarative-choice-handler.js',
  'js/runtime/missions/penguin-colonies-handler.js',
  'js/runtime/minigames/penguin-colonies-game.js',
  'js/runtime/minigames/base-games-logic.js',
  'js/runtime/missions/base-games-handler.js',
  'js/runtime/minigames/base-games-view.js',
  'js/runtime/missions/mission-materializer.js',
  'js/runtime/missions/mission-handlers-api.js',
  'js/base/base-layout-model.js',
  'js/runtime/publication/runtime-publication-model.js',
  'js/runtime/publication/runtime-publication-validator.js',
  'js/runtime/publication/runtime-publication-resolver.js',
  'js/runtime/publication/runtime-publication-api.js',
  'js/runtime/publication/runtime-remote-publication-readers.js',
  'js/runtime/publication/runtime-remote-publication-bootstrap.js',
  'js/crios.js',
  'js/runtime/live-room/runtime-live-room-game-state-coordinator.js',
  'js/runtime/live-room/runtime-live-room-player.js',
  'js/base/base-module-catalog.js',
  'js/runtime/live-room/runtime-live-room-identity.js',
  'js/runtime/live-room/runtime-live-room-module-view.js',
];

const flattened = [];
tool.RUNTIME_LAYOUT.forEach(entry => flattened.push(...(entry.file ? [entry.file] : entry.files)));
equal(flattened, PINNED_ORDER, 'bundled layout keeps the exact original script order');
equal(new Set(flattened).size, flattened.length, 'every script is loaded exactly once');
flattened.forEach(file => check(fs.existsSync(path.join(repo, file)), 'source exists ' + file));

const freshness = spawnSync(process.execPath, [path.join(repo, 'tools', 'build-runtime-bundles.js'), '--check'], {encoding: 'utf8'});
check(freshness.status === 0, 'bundles and index.html are up to date (run node tools/build-runtime-bundles.js) ' + (freshness.stderr || '').trim());

const html = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
const regionStart = html.indexOf(tool.START_MARKER);
const regionEnd = html.indexOf(tool.END_MARKER);
check(regionStart > 0 && regionEnd > regionStart, 'index.html keeps the generated script region');
const region = html.slice(regionStart, regionEnd);
const regionSrcs = Array.from(region.matchAll(/<script src="([^"]+)"><\/script>/g)).map(match => match[1]);
equal(regionSrcs.length, tool.RUNTIME_LAYOUT.length, 'one tag per layout entry');
check(html.includes('<script src="js/config.js"></script>'), 'config.js keeps its own exact tag for test harnesses');
check(html.includes('<script src="js/crios.js"></script>'), 'crios.js keeps its own exact tag for test harnesses');
const outside = html.slice(0, regionStart) + html.slice(regionEnd);
flattened.forEach(file => check(!outside.includes('src="' + file), 'no duplicate tag outside the region for ' + file));

tool.RUNTIME_LAYOUT.filter(entry => entry.bundle).forEach(entry => {
  const bundlePath = path.join(repo, 'js', 'dist', entry.bundle + '.bundle.js');
  const content = fs.readFileSync(bundlePath, 'utf8');
  const modes = entry.files.map(file => tool.startsStrict(fs.readFileSync(path.join(repo, file), 'utf8')));
  check(modes.every(mode => mode === modes[0]), entry.bundle + ' does not mix strict and sloppy files');
  equal(tool.startsStrict(content), modes[0], entry.bundle + ' keeps the strict mode of its files');
  let cursor = 0;
  entry.files.forEach(file => {
    const source = fs.readFileSync(path.join(repo, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\s*$/, '\n');
    const found = content.indexOf(source, cursor);
    check(found >= cursor, entry.bundle + ' contains ' + file + ' verbatim and in order');
    if (found >= cursor) cursor = found + source.length;
  });
  const tag = regionSrcs.find(src => src.startsWith('js/dist/' + entry.bundle + '.bundle.js?v='));
  check(Boolean(tag), entry.bundle + ' is referenced with a content version');
});

check(tool.startsStrict("/* c */\n// d\n'use strict';\nvar a;"), 'strict detector skips comments');
check(!tool.startsStrict("(function(){ 'use strict'; })();"), 'function-level strict is not file-level strict');

console.log('RUNTIME_BUNDLES_TEST_TOTAL=' + total);
console.log('RUNTIME_BUNDLES_TEST_FAILED=' + failed);
console.log('RUNTIME_BUNDLES_TEST_STATUS=' + (failed ? 'FAIL' : 'PASS'));
if (failed) process.exit(1);
