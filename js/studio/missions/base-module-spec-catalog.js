/* CRIOS Studio — specs publicables de las misiones de los módulos nuevos */
(function(){
  'use strict';

  // Same interface as the geometry catalog (list, get). extend(catalog) returns
  // a catalog with both: the original missions first, then the new ones.

  var runtime = window.CRIOS_RUNTIME_MISSION_HANDLERS;
  var sources = [window.CRIOS_BASE_MODULE_MISSIONS, window.CRIOS_SUBJECT_MISSIONS, window.CRIOS_SUBJECT_CHOICE_MISSIONS, window.CRIOS_SUBJECT_GAME_MISSIONS, window.CRIOS_BANCO_MISIONES].filter(Boolean);
  if (!runtime || typeof runtime.createPublishedMissionSpec !== 'function' || !sources.length) return;
  var source = {
    list: function(){ return sources.reduce(function(all, s){ return all.concat(s.list()); }, []); },
    get: function(id){ for (var i = 0; i < sources.length; i += 1) { var item = sources[i].get(id); if (item) return item; } return null; }
  };

  function input(item){ return {missionId: item.missionId, handlerId: item.handlerId, handlerVersion: item.handlerVersion, payload: JSON.parse(JSON.stringify(item.payload))}; }

  function get(missionId){
    var item = source.get(String(missionId || ''));
    if (!item) { var error = new Error('Unknown missionId: ' + missionId + '.'); error.code = 'MISSION_SPEC_NOT_FOUND'; throw error; }
    var created = runtime.createPublishedMissionSpec(input(item));
    if (!created.success) { var invalid = new Error(created.error.message); invalid.code = created.error.code; throw invalid; }
    return created.spec;
  }
  function list(){ return Object.freeze(source.list().map(function(item){ return get(item.missionId); })); }
  function has(missionId){ return Boolean(source.get(String(missionId || ''))); }

  function extend(catalog){
    if (!catalog || typeof catalog.get !== 'function') return Object.freeze({version: '1.0.0', list: list, get: get});
    return Object.freeze({
      version: String(catalog.version || '1.0.0') + '+base',
      get: function(missionId){ return has(missionId) ? get(missionId) : catalog.get(missionId); },
      list: function(){ return Object.freeze(catalog.list().concat(list())); }
    });
  }

  window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG = Object.freeze({version: '1.0.0', list: list, get: get, extend: extend});
})();
