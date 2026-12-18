'use strict';

// The optional baseLayout travels inside published content: old publications
// (without it) stay valid, a coherent layout validates, and an incoherent one
// is rejected by the runtime and by the Studio adapter.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const repo = path.resolve(process.argv[2] || path.join(__dirname, '..'));
global.window = global;
global.CRIOS_DOMAIN = {};
global.__CRIOS_REGISTER_DOMAIN_MODULE__ = function(name, contract) { global.CRIOS_DOMAIN[name] = contract; };
function load(relative) { vm.runInThisContext(fs.readFileSync(path.join(repo, relative), 'utf8'), { filename: relative }); }

[
  'js/publication/publication-model.js',
  'js/publication/publication-normalizer.js',
  'js/publication/publication-validator.js',
  'js/publication/publication-canonicalizer.js',
  'js/publication/publication-hash.js',
  'js/publication/publication-memory-store.js',
  'js/publication/publication-service.js',
  'js/publication/publication-api.js',
  'js/runtime/missions/published-mission-spec.js',
  'js/runtime/missions/safe-expression.js',
  'js/runtime/missions/mission-handler-registry.js',
  'js/runtime/missions/declarative-area-handler.js',
  'js/runtime/missions/mission-materializer.js',
  'js/runtime/missions/mission-handlers-api.js',
  'tests/fixtures/publishable-mission-spec-fixtures.js',
  'js/runtime/publication/runtime-publication-model.js',
  'js/runtime/publication/runtime-publication-validator.js',
  'js/runtime/publication/runtime-publication-resolver.js',
  'js/runtime/publication/runtime-publication-api.js',
  'js/studio/missions/geometry-area-spec-catalog.js',
  'js/studio/missions/studio-mission-spec-adapter.js'
].forEach(load);

const core = global.CRIOS_PUBLICATION_CORE;
const handlers = global.CRIOS_RUNTIME_MISSION_HANDLERS;
const runtime = global.CRIOS_RUNTIME_EXECUTABLE_PUBLICATION;
const fixtures = global.CRIOS_RUNTIME_MISSION_FIXTURES;

let total = 0;
let failed = 0;
function check(condition, message) { total += 1; if (!condition) { failed += 1; console.error('FAIL=' + message); } }

const order = ['energy', 'greenhouse', 'ice', 'hangar'];
const layout = {
  schemaVersion: '1.0',
  modules: [
    { moduleId: 'energia', title: 'Centro de Energía', zones: [
      { zoneId: 'energia.paneles', title: 'Paneles solares', exerciseIds: ['energy'], requires: [] },
      { zoneId: 'energia.generador', title: 'Generador', exerciseIds: ['greenhouse'], requires: ['energia.paneles'] }
    ] },
    { moduleId: 'banco-hielo', title: 'Banco de Hielo', zones: [
      { zoneId: 'banco-hielo.superficie', title: 'Superficie', exerciseIds: ['ice', 'hangar'], requires: [] }
    ] }
  ]
};
function finalEvaluation() {
  return { responseType: 'NUMERIC_WITH_PROCEDURE', rngPolicy: 'SEEDED_SEQUENCE_V1', unit: 'm2', instruction: 'Integra los resultados.',
    adjustments: [{ name: 'recovered', operation: 'add', values: [2, 4] }, { name: 'loss', operation: 'subtract', values: [1, 3] }] };
}
async function publication(extra) {
  const value = { campaignId: 'campaign-layout', publicationId: 'publication-layout-v1', version: 1, schemaVersion: '2.0', contentHash: '',
    content: Object.assign({ nombre: 'Base por módulos', missionSpecs: fixtures.createAll(),
      runtimeExecutionManifest: { runtimeContractVersion: '1.0.0', requiredHandlers: [{ handlerId: 'crios.geometry.declarative-area', handlerVersion: '1.0.0' }], missionCount: 4, missionOrder: order.slice() },
      finalEvaluation: finalEvaluation() }, extra || {}) };
  value.contentHash = await core.calculateContentHash(core.buildCanonicalContent({ schemaVersion: value.schemaVersion, content: value.content }));
  return value;
}
const validate = (pub) => runtime.validateExecutablePublication(pub, { publicationCore: core, missionHandlersApi: handlers });

(async function() {
  const modelSource = fs.readFileSync(path.join(repo, 'js/base/base-layout-model.js'), 'utf8');

  // Before the layout model is loaded: old content is valid, layout content is refused.
  check((await validate(await publication())).valid === true, 'publication without baseLayout validates without the model');
  const refused = await validate(await publication({ baseLayout: layout }));
  check(refused.valid === false && refused.issues[0].code === 'INVALID_BASE_LAYOUT', 'baseLayout without the model is refused, never ignored');

  vm.runInThisContext(modelSource, { filename: 'js/base/base-layout-model.js' });

  check((await validate(await publication())).valid === true, 'publication without baseLayout stays valid');
  check((await validate(await publication({ baseLayout: layout }))).valid === true, 'coherent baseLayout validates');
  const missing = JSON.parse(JSON.stringify(layout));
  missing.modules[1].zones[0].exerciseIds = ['ice'];
  const missingResult = await validate(await publication({ baseLayout: missing }));
  check(missingResult.valid === false && missingResult.issues.some((item) => item.code === 'INVALID_BASE_LAYOUT' && /hangar/.test(item.message)), 'published mission outside every zone is rejected');
  const cyclic = JSON.parse(JSON.stringify(layout));
  cyclic.modules[0].zones[0].requires = ['energia.generador'];
  check((await validate(await publication({ baseLayout: cyclic }))).valid === false, 'cyclic zones are rejected');

  // The resolver still returns the flat campaign, so every existing layer keeps working.
  const pub = await publication({ baseLayout: layout });
  const resolver = runtime.createRuntimePublicationResolver({
    publicationCore: core, missionHandlersApi: handlers,
    activeReferenceReader: async () => ({ campaignId: pub.campaignId, publicationId: pub.publicationId, version: pub.version, contentHash: pub.contentHash, activatedAt: '2026-12-18T00:00:00.000Z' }),
    publicationReader: async () => pub
  });
  const resolved = await resolver.resolveActiveCampaign(pub.campaignId, { rngFactory: () => () => 0.25 });
  check(resolved && resolved.success === true, 'publication with baseLayout resolves' + (resolved && resolved.error ? ' ' + JSON.stringify(resolved.error) : ''));
  check(resolved && resolved.campaign && JSON.stringify(resolved.campaign.missionOrder) === JSON.stringify(order), 'resolved campaign keeps the flat mission order');
  check(JSON.stringify(global.CRIOS_BASE_LAYOUT_MODEL.resolveBaseLayout(pub.content).modules.map((m) => m.moduleId)) === JSON.stringify(['energia', 'banco-hielo']), 'layers that need the tree read it from content');

  // Studio adapter: drafts without layout are unchanged, with layout are checked.
  const adapter = global.CRIOS_STUDIO_MISSION_SPEC_ADAPTER.createStudioMissionSpecAdapter({ runtime: handlers, catalog: global.CRIOS_STUDIO_GEOMETRY_AREA_SPEC_CATALOG });
  const draft = { nombre: 'Base', misiones: order.map((id) => ({ id: id })), finalEvaluation: finalEvaluation() };
  const plain = adapter.validateAndAdapt(draft);
  check(plain.valid === true && !Object.prototype.hasOwnProperty.call(plain.snapshot, 'baseLayout'), 'draft without layout publishes exactly as before');
  const withLayout = adapter.validateAndAdapt(Object.assign({}, draft, { baseLayout: layout }));
  check(withLayout.valid === true && withLayout.snapshot.baseLayout.modules.length === 2, 'draft with coherent layout keeps it in the snapshot');
  const badDraft = adapter.validateAndAdapt(Object.assign({}, draft, { baseLayout: missing }));
  check(badDraft.valid === false && badDraft.issues[0].code === 'BASE_LAYOUT_INVALID', 'draft with incoherent layout is rejected before publishing');

  console.log((failed ? 'FAIL' : 'PASS') + ' base-layout-publication ' + (total - failed) + '/' + total);
  process.exit(failed ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
