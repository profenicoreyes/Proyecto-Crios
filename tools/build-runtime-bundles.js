#!/usr/bin/env node
'use strict';
/*
 * CRIOS: agrupa los scripts del juego (index.html) en pocos archivos para que el navegador
 * haga menos pedidos al abrir el juego.
 *
 * Los archivos fuente en js/ siguen siendo la referencia: después de cambiar cualquiera de
 * los listados abajo hay que regenerar los paquetes con
 *
 *     node tools/build-runtime-bundles.js
 *
 * La prueba tests/runtime-bundles-node.test.js falla si un paquete quedó desactualizado.
 * Para sumar un script nuevo al juego, agregalo en RUNTIME_LAYOUT en el lugar que le
 * corresponde (el orden importa) y regenerá.
 *
 * Reglas que respeta el armado:
 * - js/config.js y js/crios.js quedan como etiquetas propias (los arneses de prueba los
 *   reemplazan por nombre).
 * - Un paquete solo junta archivos con el mismo modo: todos con 'use strict' al principio
 *   del archivo, o ninguno. Así cada archivo conserva exactamente su modo original.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = path.join(ROOT, 'index.html');
const DIST_DIR = 'js/dist';
const START_MARKER = '<!-- crios:runtime-scripts:start (generado por tools/build-runtime-bundles.js) -->';
const END_MARKER = '<!-- crios:runtime-scripts:end -->';

const RUNTIME_LAYOUT = Object.freeze([
  {file: 'js/config.js'},
  {bundle: 'runtime-live-room', files: [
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
    'js/runtime/launch/runtime-launch-selection.js'
  ]},
  {bundle: 'runtime-data', files: [
    'js/datos/taxonomia.js',
    'js/datos/campanas.js'
  ]},
  {file: 'js/curriculum/anep-curriculum-catalog.js'},
  {bundle: 'runtime-missions', files: [
    'js/nucleo/registro-misiones.js',
    'js/misiones/matematica/geometria/areas/centro-energia.js',
    'js/misiones/matematica/geometria/areas/invernadero.js',
    'js/misiones/matematica/geometria/areas/banco-hielo.js',
    'js/misiones/matematica/geometria/areas/hangar-perforacion.js'
  ]},
  {bundle: 'runtime-domain', files: [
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
    'js/runtime/publication/runtime-remote-publication-bootstrap.js'
  ]},
  {file: 'js/crios.js'},
  {bundle: 'runtime-live-room-player', files: [
    'js/runtime/live-room/runtime-live-room-game-state-coordinator.js',
    'js/runtime/live-room/runtime-live-room-player.js',
    'js/base/base-module-catalog.js',
    'js/runtime/live-room/runtime-live-room-identity.js',
    'js/runtime/live-room/runtime-live-room-module-view.js'
  ]}
]);

function readSource(file) {
  // Fin de línea normalizado: el paquete sale igual en Windows y en Linux.
  return fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

// true si la primera sentencia del archivo es la directiva 'use strict'.
function startsStrict(source) {
  let rest = source;
  for (;;) {
    rest = rest.replace(/^\s+/, '');
    if (rest.startsWith('//')) { const end = rest.indexOf('\n'); rest = end < 0 ? '' : rest.slice(end + 1); continue; }
    if (rest.startsWith('/*')) { const end = rest.indexOf('*/'); rest = end < 0 ? '' : rest.slice(end + 2); continue; }
    break;
  }
  return /^(['"])use strict\1/.test(rest);
}

function buildBundle(entry) {
  const modes = entry.files.map(file => startsStrict(readSource(file)));
  if (modes.some(mode => mode !== modes[0])) {
    throw new Error('Bundle ' + entry.bundle + ' mixes strict and sloppy files: ' +
      entry.files.map((file, index) => file + '=' + (modes[index] ? 'strict' : 'sloppy')).join(', '));
  }
  // Sin texto antes del primer archivo: si es estricto, su directiva sigue siendo la primera.
  const parts = entry.files.map((file, index) => {
    const source = readSource(file);
    const separator = index === 0 ? '' : '\n;\n/* ---- ' + file + ' ---- */\n';
    return separator + source.replace(/\s*$/, '\n');
  });
  const header = '\n/* CRIOS bundle ' + entry.bundle + ' (' + (modes[0] ? 'strict' : 'sloppy') +
    '), generado por tools/build-runtime-bundles.js. No editar a mano.\n * Primer archivo: ' + entry.files[0] + ' */\n';
  return {strict: modes[0], content: parts.join('') + header};
}

function scriptTag(src) {
  return '<script src="' + src + '"></script>';
}

function build() {
  const outputs = [];
  const tags = RUNTIME_LAYOUT.map(entry => {
    if (entry.file) return scriptTag(entry.file);
    const built = buildBundle(entry);
    const relative = DIST_DIR + '/' + entry.bundle + '.bundle.js';
    const hash = crypto.createHash('sha256').update(built.content).digest('hex').slice(0, 12);
    outputs.push({path: relative, content: built.content, strict: built.strict, files: entry.files});
    return scriptTag(relative + '?v=' + hash);
  });
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const start = html.indexOf(START_MARKER);
  const end = html.indexOf(END_MARKER);
  if (start < 0 || end < start) throw new Error('index.html is missing the crios:runtime-scripts markers.');
  const region = START_MARKER + '\n' + tags.join('\n') + '\n' + END_MARKER;
  const nextHtml = html.slice(0, start) + region + html.slice(end + END_MARKER.length);
  return {outputs, html: nextHtml};
}

function main() {
  const check = process.argv.includes('--check');
  const result = build();
  const stale = [];
  result.outputs.forEach(output => {
    const target = path.join(ROOT, output.path);
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    if (current !== output.content) {
      stale.push(output.path);
      if (!check) { fs.mkdirSync(path.dirname(target), {recursive: true}); fs.writeFileSync(target, output.content); }
    }
  });
  if (fs.readFileSync(HTML_PATH, 'utf8') !== result.html) {
    stale.push('index.html');
    if (!check) fs.writeFileSync(HTML_PATH, result.html);
  }
  if (check) {
    if (stale.length) { console.error('RUNTIME_BUNDLES_STALE=' + stale.join(',')); process.exit(1); }
    console.log('RUNTIME_BUNDLES_UP_TO_DATE');
  } else {
    console.log(stale.length ? 'RUNTIME_BUNDLES_WRITTEN=' + stale.join(',') : 'RUNTIME_BUNDLES_UNCHANGED');
  }
}

// Vista "como si no hubiera paquetes": reemplaza la región generada de index.html por una
// etiqueta por archivo fuente, en el orden real de carga. La usan las pruebas que revisan
// qué scripts carga la página del juego.
function expandRuntimeHtml(html) {
  const start = html.indexOf(START_MARKER);
  const end = html.indexOf(END_MARKER);
  if (start < 0 || end < start) return html;
  const tags = [];
  RUNTIME_LAYOUT.forEach(entry => (entry.file ? [entry.file] : entry.files).forEach(file => tags.push(scriptTag(file))));
  return html.slice(0, start) + tags.join('\n') + html.slice(end + END_MARKER.length);
}

function readEffectiveRuntimeHtml(root) {
  return expandRuntimeHtml(fs.readFileSync(path.join(root || ROOT, 'index.html'), 'utf8'));
}

module.exports = {RUNTIME_LAYOUT, START_MARKER, END_MARKER, startsStrict, build, expandRuntimeHtml, readEffectiveRuntimeHtml};
if (require.main === module) main();
