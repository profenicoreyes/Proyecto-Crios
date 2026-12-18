/* CRIOS — En la partida en vivo, cada grupo ve su módulo y sus zonas */
(function(){
  'use strict';

  // Once the teacher saves the groups, a student's map shows only the missions
  // of their group's module. Missions of locked zones stay visible but closed,
  // and open as the group solves the zones they depend on. Progress is the
  // group's: what a teammate solves counts for everyone.

  var VERSION = '1.0.0';
  var MISSION_STATE = Object.freeze({HIDDEN: 'HIDDEN', LOCKED: 'LOCKED', OPEN: 'OPEN', COMPLETED: 'COMPLETED'});

  function resolveLayout(model, source){
    if (!model || !source || !Array.isArray(source.missionOrder) || !source.missionOrder.length) return null;
    try {
      if (source.baseLayout) return model.createBaseLayout(source.baseLayout, source.missionOrder);
      return model.createLegacyBaseLayout(source.missionOrder, source.titles || {});
    } catch (ignore) { return null; }
  }

  // Pure: what each mission of the campaign looks like for this group.
  // Returns null when there is nothing to restrict (no group or no module yet,
  // or a module that is not in this campaign).
  function computeView(model, layout, group, localCompletedIds){
    if (!model || !layout || !group || !group.moduleId) return null;
    var module = layout.modules.filter(function(m){ return m.moduleId === group.moduleId; })[0];
    if (!module) return null;
    var completed = (Array.isArray(group.completedIds) ? group.completedIds : []).slice();
    (Array.isArray(localCompletedIds) ? localCompletedIds : []).forEach(function(id){ if (completed.indexOf(id) < 0) completed.push(id); });
    var progress = model.computeModuleProgress(layout, module.moduleId, completed);
    var missions = {};
    layout.modules.forEach(function(m){ m.zones.forEach(function(z){ z.exerciseIds.forEach(function(id){ missions[id] = MISSION_STATE.HIDDEN; }); }); });
    module.zones.forEach(function(zone, index){
      var status = progress.zones[index].status;
      zone.exerciseIds.forEach(function(id){
        if (completed.indexOf(id) >= 0) missions[id] = MISSION_STATE.COMPLETED;
        else missions[id] = status === 'LOCKED' ? MISSION_STATE.LOCKED : MISSION_STATE.OPEN;
      });
    });
    return {
      moduleId: module.moduleId,
      moduleTitle: module.title,
      groupLabel: group.label || group.groupId,
      completed: progress.completed,
      zones: module.zones.map(function(zone, index){
        var z = progress.zones[index];
        return {zoneId: zone.zoneId, title: zone.title, status: z.status, solvedCount: z.solvedCount, exerciseCount: z.exerciseCount};
      }),
      missions: missions
    };
  }

  // ---- DOM ----

  var LOCK_STYLE_ID = 'crios-module-view-style';
  function ensureStyle(){
    if (document.getElementById(LOCK_STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = LOCK_STYLE_ID;
    style.textContent = '.module[data-zone-state="LOCKED"]{opacity:.45;filter:grayscale(.7);cursor:not-allowed}' +
      '.module[data-zone-state="LOCKED"]:hover{transform:none}' +
      '.module .crios-lock{display:block;margin-top:4px;font-size:.75rem;color:var(--warn,#ffb62e)}' +
      '#criosModuleView{margin:0 0 10px;padding:10px 12px;border:1px solid rgba(91,215,255,.45);border-radius:12px;background:rgba(4,23,36,.85);color:#dff8ff;font:600 13px/1.4 system-ui,sans-serif}' +
      '#criosModuleView strong{font-size:15px}' +
      '#criosModuleView ol{margin:6px 0 0;padding-left:18px}' +
      '#criosModuleView li[data-status="COMPLETED"]{color:#9affc6}' +
      '#criosModuleView li[data-status="LOCKED"]{opacity:.6}' +
      '#criosModuleView .crios-module-done{margin-top:6px;color:#9affc6;font-weight:800}';
    document.head.appendChild(style);
  }

  function applyView(view){
    var container = document.getElementById('missionMapModules');
    var panel = document.getElementById('criosModuleView');
    var finalBtn = document.getElementById('finalBtn');
    if (!view) {
      if (panel) panel.remove();
      if (container) Array.prototype.forEach.call(container.querySelectorAll('.module'), function(card){
        card.hidden = false; card.style.display = ''; card.disabled = false; delete card.dataset.zoneState;
        var lock = card.querySelector('.crios-lock'); if (lock) lock.remove();
      });
      if (finalBtn) { finalBtn.hidden = false; finalBtn.style.display = ''; }
      if (document.querySelectorAll) Array.prototype.forEach.call(document.querySelectorAll('[id^="mini-"]'), function(mini){ mini.hidden = false; mini.style.display = ''; });
      return;
    }
    ensureStyle();
    Object.keys(view.missions).forEach(function(id){
      var card = document.getElementById('card-' + id);
      var mini = document.getElementById('mini-' + id);
      var state = view.missions[id];
      // Inline display wins over the map's own .module rules.
      if (mini) { mini.hidden = state === MISSION_STATE.HIDDEN; mini.style.display = mini.hidden ? 'none' : ''; }
      if (!card) return;
      card.hidden = state === MISSION_STATE.HIDDEN;
      card.style.display = card.hidden ? 'none' : '';
      card.disabled = state === MISSION_STATE.LOCKED;
      card.dataset.zoneState = state;
      if (state === MISSION_STATE.COMPLETED) card.classList.add('done');
      var lock = card.querySelector('.crios-lock');
      if (state === MISSION_STATE.LOCKED && !lock) {
        lock = document.createElement('span');
        lock.className = 'crios-lock';
        lock.textContent = '🔒 Se abre al completar la zona anterior';
        card.appendChild(lock);
      } else if (state !== MISSION_STATE.LOCKED && lock) lock.remove();
    });
    // The final protocol is for the whole base; in groups each one finishes its module.
    if (finalBtn) { finalBtn.hidden = true; finalBtn.style.display = 'none'; }
    // In the side panel, above the mission list, so the map art stays clear.
    var anchor = document.getElementById('missionStatusList') || container;
    if (!panel && anchor && anchor.parentElement) {
      panel = document.createElement('div');
      panel.id = 'criosModuleView';
      panel.setAttribute('role', 'status');
      anchor.parentElement.insertBefore(panel, anchor);
    }
    if (!panel) return;
    panel.innerHTML = '';
    var title = document.createElement('strong');
    title.textContent = view.groupLabel + ' · Módulo: ' + view.moduleTitle;
    panel.appendChild(title);
    var list = document.createElement('ol');
    view.zones.forEach(function(z){
      var li = document.createElement('li');
      li.dataset.status = z.status;
      li.textContent = z.title + ' — ' + (z.status === 'COMPLETED' ? '✓ completa' : z.status === 'LOCKED' ? '🔒 bloqueada' : z.solvedCount + ' de ' + z.exerciseCount);
      list.appendChild(li);
    });
    panel.appendChild(list);
    if (view.completed) {
      var done = document.createElement('div');
      done.className = 'crios-module-done';
      done.textContent = '¡Tu grupo completó el módulo! Esperá las indicaciones del docente.';
      panel.appendChild(done);
    }
  }

  function bootstrap(){
    var model = window.CRIOS_BASE_LAYOUT_MODEL;
    if (!model || typeof document === 'undefined') return false;
    var group = null;
    var layout = null;
    var scheduled = false;

    function localCompleted(){
      var ids = [];
      var source = window.CRIOS_RUNTIME_BASE_SOURCE;
      if (!source) return ids;
      source.missionOrder.forEach(function(id){
        var card = document.getElementById('card-' + id);
        if (card && card.classList.contains('done') && card.dataset.zoneState !== MISSION_STATE.COMPLETED) ids.push(id);
      });
      return ids;
    }
    function apply(){
      scheduled = false;
      if (!layout) layout = resolveLayout(model, window.CRIOS_RUNTIME_BASE_SOURCE);
      var view = null;
      try { view = computeView(model, layout, group, localCompleted()); } catch (ignore) { view = null; }
      applyView(view);
    }
    function schedule(){ if (!scheduled) { scheduled = true; setTimeout(apply, 0); } }

    document.addEventListener('crios-live-room-identity', function(event){
      group = event && event.detail && event.detail.group || null;
      schedule();
    });
    document.addEventListener('crios-runtime-base-source', function(){ layout = null; schedule(); });
    var container = document.getElementById('missionMapModules');
    if (container && typeof MutationObserver === 'function') {
      new MutationObserver(function(records){
        // Only rebuilt cards matter; our own changes touch attributes, not the list.
        if (records.some(function(r){ return r.type === 'childList' && r.target === container; })) schedule();
      }).observe(container, {childList: true});
    }
    return true;
  }

  window.CRIOS_RUNTIME_LIVE_ROOM_MODULE_VIEW = Object.freeze({version: VERSION, MISSION_STATE: MISSION_STATE, resolveLayout: resolveLayout, computeView: computeView, applyView: applyView, bootstrap: bootstrap});
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap); else bootstrap();
  }
})();
