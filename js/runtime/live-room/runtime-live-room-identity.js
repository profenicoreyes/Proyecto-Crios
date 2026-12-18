/* CRIOS — Estudiante en la sala: su nombre, su grupo y el módulo que le tocó */
(function(){
  'use strict';

  // After joining a room the student says who they are: they pick their name
  // from the class list the teacher opened, or type it the first time. Then the
  // badge shows their group and module once the teacher saves the groups.

  var VERSION = '1.0.0';
  var NAME_KEY = 'crios:player-name';
  var REFRESH_INTERVAL_MS = 8000;
  var PLAYER_WAIT_INTERVAL_MS = 1000;
  var MAX_NAME_LENGTH = 60;

  function text(value){ return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''; }
  function key(value){ return text(value).toLowerCase(); }
  function validName(value){
    var clean = text(value);
    return clean && clean.length <= MAX_NAME_LENGTH && !/[\u0000-\u001F\u007F<>]/.test(clean) ? clean : '';
  }

  function defaultNameStore(){
    var store = null;
    try { store = window.localStorage || null; } catch (ignore) { store = null; }
    return {
      get: function(){ try { return store ? text(store.getItem(NAME_KEY)) : ''; } catch (ignore) { return ''; } },
      set: function(value){ try { if (store) store.setItem(NAME_KEY, value); } catch (ignore) {} }
    };
  }

  // options: {groupsClient, participantId, catalog?, nameStore?, onChange?}
  function createIdentityController(options){
    var opts = options || {};
    var groupsClient = opts.groupsClient;
    var participantId = text(opts.participantId);
    var catalog = opts.catalog || null;
    var nameStore = opts.nameStore || defaultNameStore();
    var onChange = typeof opts.onChange === 'function' ? opts.onChange : function(){};
    if (!groupsClient || !participantId) throw new Error('groupsClient and participantId are required.');

    var state = {status: 'LOADING', name: '', suggestedName: nameStore.get(), classNames: [], availableNames: [], group: null, busy: false, error: ''};
    var last = '';
    var editing = false;
    var pending = [];
    function emit(patch){
      Object.assign(state, patch || {});
      var snapshot = JSON.stringify(state);
      if (snapshot !== last) { last = snapshot; onChange(getState()); }
      return getState();
    }
    function getState(){ return JSON.parse(JSON.stringify(state)); }

    function moduleTitle(moduleId){
      if (!moduleId) return '';
      try { return catalog ? catalog.get(moduleId).title : moduleId; } catch (ignore) { return moduleId; }
    }

    async function refresh(){
      var r = await groupsClient.getGroups();
      if (!r.success) return emit({error: state.status === 'LOADING' ? '' : state.error});
      var data = r.data || {};
      var names = data.names || {};
      var classNames = Array.isArray(data.classNames) ? data.classNames : [];
      var taken = {};
      Object.keys(names).forEach(function(id){ if (id !== participantId) taken[key(names[id])] = true; });
      var mine = names[participantId] || '';
      var groups = data.groups && Array.isArray(data.groups.groups) ? data.groups.groups : [];
      var found = groups.filter(function(g){ return g.participantIds.indexOf(participantId) >= 0; })[0] || null;
      var group = found ? {
        groupId: found.groupId,
        label: found.groupId.replace('grupo-', 'Grupo '),
        moduleId: found.moduleId || '',
        moduleTitle: moduleTitle(found.moduleId),
        members: found.participantIds.filter(function(id){ return id !== participantId; }).map(function(id){ return names[id] || ''; }).filter(Boolean),
        completedIds: (function(){
          var entry = data.progress && data.progress[found.groupId];
          return entry && entry.moduleId === (found.moduleId || '') && Array.isArray(entry.completedIds) ? entry.completedIds : [];
        })()
      } : null;
      if (group && pending.length) setTimeout(flushPending, 0);
      return emit({
        status: mine && !editing ? 'READY' : 'NEEDS_NAME',
        name: mine,
        classNames: classNames,
        availableNames: classNames.filter(function(n){ return !taken[key(n)]; }),
        group: group
      });
    }

    async function submitName(value){
      var name = validName(value);
      if (!name) return emit({error: 'Escribí tu nombre (hasta 60 letras, sin < ni >).'});
      if (state.busy) return getState();
      emit({busy: true, error: ''});
      var r = await groupsClient.setPlayerName(name);
      if (!r.success) return emit({busy: false, error: 'No se pudo guardar tu nombre. Probá de nuevo.'});
      nameStore.set(name);
      editing = false;
      emit({busy: false, name: name, suggestedName: name, status: 'READY'});
      return refresh();
    }

    // An exercise solved by this student counts for the whole group. Solved
    // before the teacher saved the groups, it waits until there is a group.
    async function flushPending(){
      if (!state.group || !pending.length) return getState();
      var items = pending.slice();
      pending = [];
      var failedItems = [];
      for (var i = 0; i < items.length; i += 1) {
        var r = await groupsClient.reportProgress(items[i]);
        if (!r.success && r.error && r.error.code !== 'INVALID_REQUEST') failedItems.push(items[i]);
      }
      pending = failedItems.concat(pending);
      return refresh();
    }

    function recordSolved(itemId){
      var id = text(itemId);
      if (!id) return false;
      if (pending.indexOf(id) < 0) pending.push(id);
      if (state.group) flushPending();
      return true;
    }

    function changeName(){ editing = true; return emit({status: 'NEEDS_NAME', error: ''}); }

    return Object.freeze({getState: getState, refresh: refresh, submitName: submitName, changeName: changeName, recordSolved: recordSolved, pendingCount: function(){ return pending.length; }});
  }

  // ---- DOM ----

  function el(tag, style, content){
    var node = document.createElement(tag);
    if (style) node.style.cssText = style;
    if (content !== undefined) node.textContent = content;
    return node;
  }
  var BUTTON = 'border:1px solid rgba(91,215,255,.7);border-radius:10px;background:#0b2b40;color:#eaf8ff;padding:10px 14px;font:700 15px system-ui,sans-serif;cursor:pointer;';

  function mount(controller){
    var card = el('div', 'position:fixed;inset:0;z-index:100001;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(2,12,20,.94);color:#eaf8ff;font:500 16px/1.4 system-ui,sans-serif;');
    card.id = 'runtimeLiveRoomNameCard';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Tu nombre');
    var badge = el('div', 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:100000;display:none;max-width:calc(100vw - 20px);padding:8px 14px;border:1px solid rgba(91,215,255,.7);border-radius:999px;background:rgba(4,23,36,.94);color:#dff8ff;font:700 14px/1.3 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);text-align:center;');
    badge.id = 'runtimeLiveRoomGroupBadge';
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    badge.style.cursor = 'pointer';
    badge.addEventListener('click', function(){ controller.changeName(); });
    document.body.appendChild(card);
    document.body.appendChild(badge);
    var typing = false;

    function renderCard(state){
      card.innerHTML = '';
      var box = el('div', 'width:min(480px,100%);display:flex;flex-direction:column;gap:12px;');
      box.appendChild(el('div', 'font:800 22px system-ui,sans-serif;', '¿Quién sos?'));
      var showList = state.availableNames.length && !typing;
      if (showList) {
        box.appendChild(el('div', 'opacity:.8;', 'Tocá tu nombre.'));
        var grid = el('div', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;max-height:55vh;overflow:auto;');
        state.availableNames.forEach(function(name){
          var b = el('button', BUTTON, name);
          b.type = 'button';
          b.disabled = state.busy;
          b.addEventListener('click', function(){ controller.submitName(name); });
          grid.appendChild(b);
        });
        box.appendChild(grid);
        var other = el('button', BUTTON + 'background:transparent;', 'No estoy en la lista');
        other.type = 'button';
        other.addEventListener('click', function(){ typing = true; renderCard(controller.getState()); });
        box.appendChild(other);
      } else {
        box.appendChild(el('div', 'opacity:.8;', 'Escribí tu nombre y apellido, así el docente sabe quién sos.'));
        var input = el('input', 'padding:12px;border-radius:10px;border:1px solid rgba(91,215,255,.7);background:#071725;color:#eaf8ff;font:600 18px system-ui,sans-serif;');
        input.type = 'text';
        input.maxLength = MAX_NAME_LENGTH;
        input.autocomplete = 'name';
        input.value = state.suggestedName || '';
        input.setAttribute('aria-label', 'Tu nombre');
        var send = el('button', BUTTON, state.busy ? 'Guardando…' : 'Listo');
        send.type = 'button';
        send.disabled = state.busy;
        send.addEventListener('click', function(){ controller.submitName(input.value); });
        input.addEventListener('keydown', function(event){ if (event.key === 'Enter') controller.submitName(input.value); });
        box.appendChild(input);
        box.appendChild(send);
        if (state.availableNames.length) {
          var back = el('button', BUTTON + 'background:transparent;', 'Volver a la lista');
          back.type = 'button';
          back.addEventListener('click', function(){ typing = false; renderCard(controller.getState()); });
          box.appendChild(back);
        }
        setTimeout(function(){ try { input.focus(); } catch (ignore) {} }, 0);
      }
      if (state.error) box.appendChild(el('div', 'color:#ffb62e;font-weight:700;', state.error));
      card.appendChild(box);
    }

    function render(state){
      var needsName = state.status === 'NEEDS_NAME';
      card.style.display = needsName ? 'flex' : 'none';
      if (needsName) renderCard(state); else typing = false;
      if (state.status !== 'READY') { badge.style.display = 'none'; return; }
      var parts = [state.name];
      if (state.group) {
        parts.push(state.group.label);
        if (state.group.moduleTitle) parts.push('Módulo: ' + state.group.moduleTitle);
      } else {
        parts.push('esperando tu grupo');
      }
      badge.textContent = parts.join(' · ');
      badge.title = (state.group && state.group.members.length ? 'Con: ' + state.group.members.join(', ') + '. ' : '') + 'Tocá para cambiar tu nombre.';
      badge.style.display = 'block';
      badge.dataset.groupId = state.group ? state.group.groupId : '';
      badge.dataset.moduleId = state.group ? state.group.moduleId : '';
    }
    return render;
  }

  function bootstrap(){
    var live = window.CRIOS_LIVE_ROOM_BROWSER;
    if (!live || !live.client || typeof live.client.createGroupsClient !== 'function') return false;
    var playerApi = window.CRIOS_RUNTIME_LIVE_ROOM_PLAYER;
    var crios = window.CRIOS || null;
    if (!playerApi || !playerApi.parseRoomLaunch(window.location && window.location.search || '', crios && crios.runtimeLaunch).requested) return false;
    var started = false;
    var ticks = 0;
    // Waits for the join to finish; gives up after two minutes or on a final error.
    var waitTimer = setInterval(function(){
      ticks += 1;
      if (ticks > 120) { clearInterval(waitTimer); return; }
      var player = window.CRIOS_RUNTIME_LIVE_ROOM_PLAYER_CONTROLLER;
      if (!player || typeof player.getState !== 'function') return;
      var ps = player.getState();
      if (ps.status === 'INVALID' || ps.status === 'UNAVAILABLE' || ps.status === 'EXPIRED') { clearInterval(waitTimer); return; }
      if (started || ps.status !== 'ACTIVE' || !ps.participantId || !ps.room) return;
      started = true;
      clearInterval(waitTimer);
      var groupsClient = live.client.createGroupsClient({roomId: ps.room.roomId, participantId: ps.participantId});
      if (!groupsClient) return;
      var render = null;
      var controller = createIdentityController({
        groupsClient: groupsClient,
        participantId: ps.participantId,
        catalog: window.CRIOS_BASE_MODULE_CATALOG || null,
        onChange: function(state){
          if (render) render(state);
          try { document.dispatchEvent(new CustomEvent('crios-live-room-identity', {detail: state})); } catch (ignore) {}
        }
      });
      render = mount(controller);
      window.CRIOS_RUNTIME_LIVE_ROOM_IDENTITY_CONTROLLER = controller;
      controller.refresh();
      var refreshTimer = setInterval(function(){
        var now = player.getState();
        if (now.status === 'EXPIRED' || now.status === 'ERROR') { clearInterval(refreshTimer); return; }
        if (document.visibilityState !== 'hidden') controller.refresh();
      }, REFRESH_INTERVAL_MS);
    }, PLAYER_WAIT_INTERVAL_MS);
    return true;
  }

  window.CRIOS_RUNTIME_LIVE_ROOM_IDENTITY = Object.freeze({version: VERSION, nameKey: NAME_KEY, createIdentityController: createIdentityController, bootstrap: bootstrap});
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap); else bootstrap();
  }
})();
