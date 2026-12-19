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
