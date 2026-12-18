/* CRIOS Studio — editor de la base: módulos y zonas de una campaña (modelo puro) */
(function(){
  'use strict';

  // Works directly on the published shape (baseLayout), and always returns a
  // layout that validates against the campaign's missions:
  //   - every mission sits in exactly one zone;
  //   - empty zones and modules disappear;
  //   - inside a module, each zone opens when the previous one is completed,
  //     unless the teacher marks it "open from the start" (requires: []).
  // The first zone of a module is always open.

  var VERSION = '1.0.0';
  var SCHEMA_VERSION = '1.0';

  function clone(value){ return JSON.parse(JSON.stringify(value)); }
  function text(value){ return typeof value === 'string' ? value.trim() : ''; }
  function idsOf(missions){
    return (Array.isArray(missions) ? missions : []).map(function(m){ return typeof m === 'string' ? m : String(m && m.id); }).filter(Boolean);
  }

  function catalogModule(catalog, moduleId){
    try { return catalog.get(moduleId); } catch (ignore) { return null; }
  }

  function zoneTitleFor(catalog, module, index){
    var source = catalogModule(catalog, module.moduleId);
    var suggested = source && source.suggestedZones && source.suggestedZones[index];
    var used = {};
    module.zones.forEach(function(z){ used[z.title] = true; });
    if (suggested && !used[suggested.title]) return suggested.title;
    var n = module.zones.length + 1;
    while (used['Zona ' + n]) n += 1;
    return 'Zona ' + n;
  }

  function newZoneId(layout, moduleId){
    var used = {};
    layout.modules.forEach(function(m){ m.zones.forEach(function(z){ used[z.zoneId] = true; }); });
    var n = 1;
    while (used[moduleId + '.zona-' + n]) n += 1;
    return moduleId + '.zona-' + n;
  }

  // Drops empty zones and modules and rebuilds the unlock chain.
  function normalize(layout){
    var modules = layout.modules.map(function(m){
      var zones = m.zones.filter(function(z){ return z.exerciseIds.length > 0; });
      var previous = null;
      zones = zones.map(function(z, index){
        var open = index === 0 || z.requires.length === 0;
        var zone = {zoneId: z.zoneId, title: z.title, exerciseIds: z.exerciseIds.slice(), requires: open || !previous ? [] : [previous]};
        previous = z.zoneId;
        return zone;
      });
      return {moduleId: m.moduleId, title: m.title, zones: zones};
    }).filter(function(m){ return m.zones.length > 0; });
    return modules.length ? {schemaVersion: SCHEMA_VERSION, modules: modules} : null;
  }

  function removeMission(layout, missionId){
    layout.modules.forEach(function(m){ m.zones.forEach(function(z){ z.exerciseIds = z.exerciseIds.filter(function(id){ return id !== missionId; }); }); });
  }

  function firstZone(layout){ return layout.modules[0] && layout.modules[0].zones[0]; }

  function unusedCatalogModules(layout, catalog){
    var used = {};
    (layout ? layout.modules : []).forEach(function(m){ used[m.moduleId] = true; });
    return catalog.list().filter(function(m){ return !used[m.moduleId]; });
  }

  // Starting point: one module per mission, like the classic game. Missions of
  // the four original places go to their module; the rest take free modules.
  function createDefaultLayout(missions, catalog){
    var ids = idsOf(missions);
    if (!ids.length) return null;
    var layout = {schemaVersion: SCHEMA_VERSION, modules: []};
    ids.forEach(function(id){
      var legacy = catalog.findByMissionId ? catalog.findByMissionId(id) : (catalog.findByLegacyMissionId ? catalog.findByLegacyMissionId(id) : null);
      var taken = legacy && layout.modules.some(function(m){ return m.moduleId === legacy.moduleId; });
      var module = legacy && !taken ? legacy : unusedCatalogModules(layout, catalog)[0];
      if (!module) {
        var last = layout.modules[layout.modules.length - 1];
        last.zones[0].exerciseIds.push(id);
        return;
      }
      var created = {moduleId: module.moduleId, title: module.title, zones: []};
      created.zones.push({zoneId: newZoneId(layout, module.moduleId), title: zoneTitleFor(catalog, created, 0), exerciseIds: [id], requires: []});
      layout.modules.push(created);
    });
    return normalize(layout);
  }

  // Keeps the layout in step with the campaign: missions that left are taken
  // out, new missions go to the first zone of the first module.
  function syncLayout(layout, missions){
    if (!layout || !Array.isArray(layout.modules)) return null;
    var ids = idsOf(missions);
    var present = {};
    ids.forEach(function(id){ present[id] = true; });
    var next = clone(layout);
    var placed = {};
    next.modules.forEach(function(m){ m.zones.forEach(function(z){
      z.exerciseIds = z.exerciseIds.filter(function(id){
        if (!present[id] || placed[id]) return false;
        placed[id] = true;
        return true;
      });
    }); });
    var normalized = normalize(next);
    if (!normalized) return null;
    var target = firstZone(normalized);
    ids.forEach(function(id){ if (!placed[id]) target.exerciseIds.push(id); });
    return normalized;
  }

  // target: {zoneId} | {newZoneIn: moduleId} | {newModule: catalogModuleId}
  function placeMission(layout, missionId, target, catalog){
    var next = clone(layout);
    var t = target || {};
    removeMission(next, missionId);
    if (t.zoneId) {
      var found = null;
      next.modules.forEach(function(m){ m.zones.forEach(function(z){ if (z.zoneId === t.zoneId) found = z; }); });
      if (!found) throw new Error('Zona inexistente: ' + t.zoneId);
      found.exerciseIds.push(missionId);
    } else if (t.newZoneIn) {
      var module = next.modules.filter(function(m){ return m.moduleId === t.newZoneIn; })[0];
      if (!module) throw new Error('Módulo inexistente: ' + t.newZoneIn);
      module.zones.push({zoneId: newZoneId(next, module.moduleId), title: zoneTitleFor(catalog, module, module.zones.length), exerciseIds: [missionId], requires: ['_previous']});
    } else if (t.newModule) {
      if (next.modules.some(function(m){ return m.moduleId === t.newModule; })) throw new Error('El módulo ya está en la base.');
      var source = catalogModule(catalog, t.newModule);
      if (!source) throw new Error('Módulo desconocido: ' + t.newModule);
      var created = {moduleId: source.moduleId, title: source.title, zones: []};
      created.zones.push({zoneId: newZoneId(next, source.moduleId), title: zoneTitleFor(catalog, created, 0), exerciseIds: [missionId], requires: []});
      next.modules.push(created);
    } else {
      throw new Error('Destino no válido.');
    }
    var normalized = normalize(next);
    if (!normalized) throw new Error('La base quedó vacía.');
    return normalized;
  }

  function editZone(layout, zoneId, change){
    var next = clone(layout);
    var found = false;
    next.modules.forEach(function(m){ m.zones.forEach(function(z, index){
      if (z.zoneId !== zoneId) return;
      found = true;
      if (change.title !== undefined) {
        var title = text(change.title);
        if (!title || title.length > 120) throw new Error('El nombre de la zona debe tener entre 1 y 120 letras.');
        z.title = title;
      }
      if (change.open !== undefined && index > 0) z.requires = change.open ? [] : ['_previous'];
    }); });
    if (!found) throw new Error('Zona inexistente: ' + zoneId);
    return normalize(next);
  }

  function moveModule(layout, moduleId, delta){
    var next = clone(layout);
    var from = next.modules.findIndex(function(m){ return m.moduleId === moduleId; });
    var to = from + delta;
    if (from < 0 || to < 0 || to >= next.modules.length) return next;
    var item = next.modules.splice(from, 1)[0];
    next.modules.splice(to, 0, item);
    return normalize(next);
  }

  // Where each mission is, for the editor's rows.
  function locate(layout, missionId){
    var where = null;
    (layout ? layout.modules : []).forEach(function(m){ m.zones.forEach(function(z){ if (z.exerciseIds.indexOf(missionId) >= 0) where = {moduleId: m.moduleId, zoneId: z.zoneId}; }); });
    return where;
  }

  window.CRIOS_STUDIO_BASE_EDITOR_MODEL = Object.freeze({
    VERSION: VERSION,
    createDefaultLayout: createDefaultLayout,
    syncLayout: syncLayout,
    placeMission: placeMission,
    editZone: editZone,
    moveModule: moveModule,
    unusedCatalogModules: unusedCatalogModules,
    locate: locate,
    normalize: normalize
  });
})();
