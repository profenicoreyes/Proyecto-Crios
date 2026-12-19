/* CRIOS — Consola: grupos de la sala, módulo de cada grupo y clases guardadas */
(function(){
  'use strict';

  // Each student plays on their own phone; the teacher puts them in groups here,
  // at random by size or by hand, and each group draws a different module of the
  // base. A signed-in teacher can keep the class list and the teams, so next time
  // students pick their name from the list and the saved teams come back.
  //
  // Saved class (kind "class" in Mis datos):
  //   {schemaVersion:'1.0', students:[name], teams:[[name]], history:[{roomId, at, modules:[moduleId]}]}

  var VERSION = '1.0.0';
  var REFRESH_INTERVAL_MS = 10000;
  var HISTORY_LIMIT = 30;

  function text(value){ return typeof value === 'string' ? value.trim() : ''; }
  function key(name){ return text(name).toLowerCase(); }
  function clone(value){ return JSON.parse(JSON.stringify(value)); }

  function emptyClassData(){ return {schemaVersion: '1.0', students: [], teams: [], history: []}; }
  function normalizeClassData(data){
    var d = data && typeof data === 'object' ? data : {};
    return {
      schemaVersion: '1.0',
      students: Array.isArray(d.students) ? d.students.filter(function(n){ return typeof n === 'string' && text(n); }) : [],
      teams: Array.isArray(d.teams) ? d.teams.filter(Array.isArray) : [],
      history: Array.isArray(d.history) ? d.history.filter(function(h){ return h && Array.isArray(h.modules); }) : []
    };
  }
  function playCountsOf(classData){
    var counts = {};
    (classData ? classData.history : []).forEach(function(entry){
      entry.modules.forEach(function(id){ counts[id] = (counts[id] || 0) + 1; });
    });
    return counts;
  }
  function uniqueNames(list){
    var seen = {};
    return list.filter(function(name){
      var k = key(name);
      if (!k || seen[k]) return false;
      seen[k] = true;
      return true;
    });
  }

  // options: {groupsClient, grouping, catalog, teacherData?, roomId, room?, baseLayout?, layoutModel?, onChange?, random?}
  //   baseLayout: the campaign's tree; its modules are the ones drawn and measured.
  //   Without it, the catalog modules are drawn and progress has no totals.
  function createController(options){
    var opts = options || {};
    var groupsClient = opts.groupsClient;
    var grouping = opts.grouping;
    var catalog = opts.catalog;
    var teacherData = opts.teacherData || null;
    var roomId = text(opts.roomId);
    var room = opts.room || {};
    var baseLayout = opts.baseLayout && Array.isArray(opts.baseLayout.modules) && opts.baseLayout.modules.length ? opts.baseLayout : null;
    var layoutModel = opts.layoutModel || null;
    var random = opts.random;
    var onChange = typeof opts.onChange === 'function' ? opts.onChange : function(){};
    if (!groupsClient || !grouping || !catalog) throw new Error('groupsClient, grouping and catalog are required.');

    var state = {
      loaded: false, busy: false, dirty: false, revision: 0,
      groups: [], names: {}, classNames: [], players: [], progress: {},
      message: '', error: '',
      classes: [], currentClass: null,
      results: {savedAt: '', baseCompleted: false}
    };
    var resultsVersion = '';
    var autoSaved = false;

    var lastEmitted = '';
    // Re-renders only when something changed, so typing in the panel is not interrupted.
    function emit(patch){
      Object.assign(state, patch || {});
      var snapshot = JSON.stringify(state);
      if (snapshot !== lastEmitted) { lastEmitted = snapshot; onChange(getState()); }
      return getState();
    }
    function getState(){ return clone(state); }
    function fail(message){ return emit({busy: false, error: message, message: ''}); }
    function nameOf(participantId){ return state.names[participantId] || ''; }

    function assignedSet(){
      var set = {};
      state.groups.forEach(function(g){ g.participantIds.forEach(function(id){ set[id] = true; }); });
      return set;
    }
    function unassigned(){
      var set = assignedSet();
      return state.players.filter(function(p){ return !set[p.participantId]; }).map(function(p){ return p.participantId; });
    }
    function nextGroupId(){
      var n = 1;
      var used = {};
      state.groups.forEach(function(g){ used[g.groupId] = true; });
      while (used['grupo-' + n]) n += 1;
      return 'grupo-' + n;
    }
    function edit(groups, message){ return emit({groups: groups, dirty: true, error: '', message: message || ''}); }

    function setRoster(roster){
      var participants = roster && Array.isArray(roster.participants) ? roster.participants : [];
      var players = participants.filter(function(p){ return p.role !== 'host'; })
        .map(function(p){ return {participantId: p.participantId, connected: p.connected === true}; });
      return emit({players: players});
    }

    async function refresh(){
      var r = await groupsClient.getGroups();
      if (!r.success) return emit({error: state.loaded ? '' : r.error.message});
      var data = r.data || {};
      var patch = {loaded: true, names: data.names || {}, classNames: Array.isArray(data.classNames) ? data.classNames : [], progress: data.progress || {}};
      var snapshot = data.groups || {revision: 0, groups: []};
      if (!state.dirty || snapshot.revision > state.revision) {
        patch.groups = snapshot.groups || [];
        patch.revision = snapshot.revision || 0;
        if (state.dirty) patch.message = 'Otra pestaña cambió los grupos: se muestran los guardados.';
        patch.dirty = false;
      }
      emit(patch);
      if (!autoSaved && !state.dirty && baseCompleted()) {
        autoSaved = true;
        try { await saveResults(true); } catch (ignore) {}
      }
      return getState();
    }

    // ---- Módulos y avance ----

    function availableModuleIds(){
      return baseLayout ? baseLayout.modules.map(function(m){ return m.moduleId; }) : catalog.list().map(function(m){ return m.moduleId; });
    }

    function moduleTitle(moduleId){
      if (!moduleId) return '';
      var fromLayout = baseLayout && baseLayout.modules.filter(function(m){ return m.moduleId === moduleId; })[0];
      if (fromLayout) return fromLayout.title;
      try { return catalog.get(moduleId).title; } catch (ignore) { return moduleId; }
    }

    // {solved, total, completed, zones} for one group, or null when the
    // module is not in the campaign's tree.
    function groupProgress(group){
      var entry = state.progress[group.groupId];
      var completedIds = entry && entry.moduleId === group.moduleId ? entry.completedIds : [];
      if (!group.moduleId || !baseLayout || !layoutModel) return {solved: completedIds.length, total: 0, completed: false, zones: []};
      try {
        var p = layoutModel.computeModuleProgress(baseLayout, group.moduleId, completedIds);
        var total = p.zones.reduce(function(sum, z){ return sum + z.exerciseCount; }, 0);
        var solved = p.zones.reduce(function(sum, z){ return sum + z.solvedCount; }, 0);
        return {solved: solved, total: total, completed: p.completed, zones: p.zones};
      } catch (ignore) {
        return {solved: completedIds.length, total: 0, completed: false, zones: []};
      }
    }

    function baseCompleted(){
      var playing = state.groups.filter(function(g){ return g.moduleId && g.participantIds.length; });
      return state.revision > 0 && playing.length > 0 && playing.every(function(g){ return groupProgress(g).completed; });
    }

    function resultsData(){
      return {
        schemaVersion: '1.0',
        roomId: roomId,
        campaignId: text(room.campaignId),
        publicationId: text(room.publicationId),
        campaignName: text(room.campaignName),
        classItemId: state.currentClass ? state.currentClass.itemId : '',
        classTitle: state.currentClass ? state.currentClass.title : '',
        savedAt: new Date().toISOString(),
        baseCompleted: baseCompleted(),
        groups: state.groups.map(function(g){
          var p = groupProgress(g);
          return {
            groupId: g.groupId,
            moduleId: g.moduleId,
            moduleTitle: moduleTitle(g.moduleId),
            members: g.participantIds.map(function(id){ return nameOf(id) || 'Sin nombre'; }),
            solved: p.solved,
            total: p.total,
            completed: p.completed,
            zones: p.zones.map(function(z){ return {zoneId: z.zoneId, status: z.status, solvedCount: z.solvedCount, exerciseCount: z.exerciseCount}; })
          };
        })
      };
    }

    // Saves this game in the teacher's history (kind "game"), one item per room.
    async function saveResults(automatic, retried){
      if (!teacherData) return fail('Iniciá sesión para guardar los resultados.');
      if (!state.groups.length) return fail('Todavía no hay grupos.');
      var data = resultsData();
      var title = (data.campaignName || 'Partida') + (data.classTitle ? ' · ' + data.classTitle : '') + ' · ' + data.savedAt.slice(0, 10);
      if (!automatic) emit({busy: true, error: '', message: 'Guardando resultados…'});
      try {
        var saved = await teacherData.save('game', {itemId: 'game-' + roomId, title: title, data: data, expectedUpdatedAt: resultsVersion});
        resultsVersion = saved.updatedAt;
        return emit({busy: false, results: {savedAt: data.savedAt, baseCompleted: data.baseCompleted},
          message: data.baseCompleted ? '¡Base completa! Los resultados quedaron en tu historial.' : 'Resultados guardados en tu historial.'});
      } catch (error) {
        if (error && error.code === 'SIGNED_OUT') return emit({busy: false, message: data.baseCompleted ? '¡Base completa! Iniciá sesión para guardar los resultados en tu historial.' : 'Iniciá sesión para guardar los resultados.'});
        if (error && error.code === 'CONFLICT' && !retried) { resultsVersion = error.data && error.data.updatedAt || ''; return saveResults(automatic, true); }
        return fail(error && error.message || 'No se pudieron guardar los resultados.');
      }
    }

    function formRandom(size){
      var ids = state.players.map(function(p){ return p.participantId; });
      if (!ids.length) return fail('Todavía no entró ningún estudiante.');
      var made = grouping.formRandomGroups(ids, Number(size) || 1, random);
      return edit(made.map(function(g){ return {groupId: g.groupId, moduleId: '', participantIds: g.participantIds.slice()}; }),
        made.length + (made.length === 1 ? ' grupo armado al azar.' : ' grupos armados al azar.'));
    }

    function startManual(count){
      var n = Math.max(1, Math.floor(Number(count) || 1));
      var groups = [];
      for (var i = 0; i < n; i += 1) groups.push({groupId: 'grupo-' + (i + 1), moduleId: '', participantIds: []});
      return edit(groups, 'Grupos vacíos listos: elegí el grupo de cada estudiante.');
    }

    function addGroup(){
      return edit(state.groups.concat([{groupId: nextGroupId(), moduleId: '', participantIds: []}]));
    }

    function removeGroup(groupId){
      return edit(state.groups.filter(function(g){ return g.groupId !== groupId; }));
    }

    function move(participantId, groupId){
      var groups = state.groups.map(function(g){
        var others = g.participantIds.filter(function(id){ return id !== participantId; });
        return {groupId: g.groupId, moduleId: g.moduleId, participantIds: g.groupId === groupId ? others.concat([participantId]) : others};
      });
      return edit(groups);
    }

    function placeLateJoiners(){
      var late = unassigned();
      if (!state.groups.length) return fail('Primero armá los grupos.');
      if (!late.length) return emit({message: 'Todos los estudiantes ya tienen grupo.', error: ''});
      var groups = clone(state.groups);
      late.forEach(function(id){
        var target = grouping.suggestGroupForLateJoiner(groups);
        groups.forEach(function(g){ if (g.groupId === target) g.participantIds.push(id); });
      });
      return edit(groups, late.length === 1 ? 'Se ubicó 1 estudiante nuevo.' : 'Se ubicaron ' + late.length + ' estudiantes nuevos.');
    }

    function drawModules(){
      var groups = state.groups.filter(function(g){ return g.participantIds.length; });
      if (!groups.length) return fail('Primero armá los grupos.');
      var moduleIds = availableModuleIds();
      var assignment;
      try {
        assignment = grouping.assignModules(groups.map(function(g){ return g.groupId; }), moduleIds,
          playCountsOf(state.currentClass && state.currentClass.data), random);
      } catch (error) {
        if (error && error.code === grouping.ERROR_CODES.NOT_ENOUGH_MODULES) {
          var min = grouping.minimumGroupSize(state.players.length, moduleIds.length);
          return fail('Hay ' + groups.length + ' grupos y ' + (baseLayout ? 'esta campaña tiene ' : 'la base tiene ') + moduleIds.length + (moduleIds.length === 1 ? ' módulo' : ' módulos') + '. Armá grupos de ' + min + ' o más' + (baseLayout ? ', o sumá módulos a la campaña en Studio.' : '.'));
        }
        throw error;
      }
      return edit(groups.map(function(g){ return {groupId: g.groupId, moduleId: assignment[g.groupId], participantIds: g.participantIds.slice()}; }),
        'Módulos sorteados. Guardá para que los estudiantes los vean.');
    }

    async function recordHistory(){
      var current = state.currentClass;
      if (!teacherData || !current || !roomId) return;
      var modules = state.groups.map(function(g){ return g.moduleId; }).filter(Boolean);
      if (!modules.length) return;
      var data = normalizeClassData(current.data);
      data.history = data.history.filter(function(h){ return h.roomId !== roomId; })
        .concat([{roomId: roomId, at: new Date().toISOString(), modules: modules}]).slice(-HISTORY_LIMIT);
      await saveClassData(data);
    }

    async function save(){
      if (state.busy) return getState();
      var empty = state.groups.filter(function(g){ return !g.participantIds.length; });
      if (empty.length) return fail('Hay grupos sin estudiantes: agregá estudiantes o quitá esos grupos.');
      emit({busy: true, error: '', message: 'Guardando grupos…'});
      var r = await groupsClient.setGroups(state.groups, state.revision);
      if (!r.success) {
        if (r.error.code === 'GROUPS_REVISION_CONFLICT') {
          emit({dirty: false});
          await refresh();
          return fail('Los grupos cambiaron en otra pestaña. Se cargaron los últimos guardados.');
        }
        return fail(r.error.message || 'No se pudieron guardar los grupos.');
      }
      emit({revision: r.data.groups.revision, dirty: false, busy: false, message: 'Grupos guardados. Cada estudiante ya ve su grupo.'});
      try { await recordHistory(); } catch (ignore) { emit({message: 'Grupos guardados. No se pudo anotar el historial de la clase.'}); }
      return getState();
    }

    // ---- Clases guardadas (requiere sesión docente) ----

    async function loadClasses(){
      if (!teacherData) return getState();
      try {
        var items = await teacherData.list('class');
        return emit({classes: items.map(function(i){ return {itemId: i.itemId, title: i.title, updatedAt: i.updatedAt}; })});
      } catch (error) {
        return fail(error.message || 'No se pudieron leer tus clases.');
      }
    }

    async function shareClassList(){
      var names = state.currentClass ? normalizeClassData(state.currentClass.data).students : [];
      var r = await groupsClient.setClassList(uniqueNames(names).slice(0, 200));
      if (r.success) emit({classNames: r.data.classNames});
      return r;
    }

    async function selectClass(itemId){
      if (!teacherData) return getState();
      if (!itemId) { emit({currentClass: null}); await groupsClient.setClassList([]); return emit({classNames: [], message: 'Sin clase: cada estudiante escribe su nombre.'}); }
      emit({busy: true, error: '', message: 'Abriendo la clase…'});
      try {
        var found = await teacherData.get('class', itemId);
        emit({currentClass: {itemId: found.itemId, title: found.title, updatedAt: found.updatedAt, data: normalizeClassData(found.data)}});
        var shared = await shareClassList();
        return emit({busy: false, message: shared.success ? 'Clase "' + found.title + '" abierta: los estudiantes eligen su nombre de la lista.' : 'Clase abierta, pero no se pudo mandar la lista a la sala.'});
      } catch (error) {
        return fail(error.message || 'No se pudo abrir la clase.');
      }
    }

    async function saveClassData(data, title){
      var current = state.currentClass;
      var saved = await teacherData.save('class', {
        itemId: current ? current.itemId : '',
        title: title || (current && current.title) || 'Clase',
        data: data,
        expectedUpdatedAt: current ? current.updatedAt : ''
      });
      emit({currentClass: {itemId: saved.itemId, title: saved.title || title, updatedAt: saved.updatedAt, data: data}});
      return saved;
    }

    function namedPlayers(){
      return state.players.map(function(p){ return nameOf(p.participantId); }).filter(Boolean);
    }

    // Saves the class: everyone with a name joins the list; the teams are the
    // current groups, by name.
    async function saveClass(title){
      if (!teacherData) return fail('Iniciá sesión para guardar la clase.');
      var cleanTitle = text(title) || (state.currentClass && state.currentClass.title) || '';
      if (!cleanTitle) return fail('Poné un nombre a la clase, por ejemplo "3.º B".');
      emit({busy: true, error: '', message: 'Guardando la clase…'});
      try {
        var data = state.currentClass ? normalizeClassData(state.currentClass.data) : emptyClassData();
        data.students = uniqueNames(data.students.concat(namedPlayers())).slice(0, 200);
        var teams = state.groups.map(function(g){ return g.participantIds.map(nameOf).filter(Boolean); }).filter(function(t){ return t.length; });
        if (teams.length) data.teams = teams;
        var saved = await saveClassData(data, cleanTitle);
        await loadClasses();
        await shareClassList();
        return emit({busy: false, message: 'Clase "' + (saved.title || cleanTitle) + '" guardada con ' + data.students.length + ' estudiantes' + (teams.length ? ' y ' + teams.length + ' equipos.' : '.')});
      } catch (error) {
        if (error && error.code === 'CONFLICT') return fail('La clase cambió en otra pestaña. Volvé a abrirla y guardá de nuevo.');
        return fail(error.message || 'No se pudo guardar la clase.');
      }
    }

    // Rebuilds the saved teams with the students that are in the room now;
    // students not in any saved team go to the smallest group.
    function useSavedTeams(){
      var data = state.currentClass && normalizeClassData(state.currentClass.data);
      if (!data || !data.teams.length) return fail('Esta clase todavía no tiene equipos guardados.');
      var byName = {};
      state.players.forEach(function(p){ var k = key(nameOf(p.participantId)); if (k && !byName[k]) byName[k] = p.participantId; });
      var groups = data.teams.map(function(team, index){
        return {groupId: 'grupo-' + (index + 1), moduleId: '', participantIds: team.map(function(n){ return byName[key(n)]; }).filter(Boolean)};
      }).filter(function(g){ return g.participantIds.length; })
        .map(function(g, index){ return {groupId: 'grupo-' + (index + 1), moduleId: '', participantIds: g.participantIds}; });
      if (!groups.length) return fail('Ninguno de los estudiantes conectados está en los equipos guardados.');
      var used = {};
      groups.forEach(function(g){ g.participantIds.forEach(function(id){ used[id] = true; }); });
      state.players.forEach(function(p){
        if (used[p.participantId]) return;
        var target = grouping.suggestGroupForLateJoiner(groups);
        groups.forEach(function(g){ if (g.groupId === target) g.participantIds.push(p.participantId); });
      });
      return edit(groups, 'Equipos de la clase recuperados con los estudiantes conectados.');
    }

    return Object.freeze({
      getState: getState, setRoster: setRoster, refresh: refresh, unassigned: unassigned, nameOf: nameOf,
      moduleTitle: moduleTitle, groupProgress: groupProgress, baseCompleted: baseCompleted, saveResults: function(){ return saveResults(false); },
      formRandom: formRandom, startManual: startManual, addGroup: addGroup, removeGroup: removeGroup, move: move,
      placeLateJoiners: placeLateJoiners, drawModules: drawModules, save: save,
      loadClasses: loadClasses, selectClass: selectClass, saveClass: saveClass, useSavedTeams: useSavedTeams
    });
  }

  // ---- DOM ----

  function el(tag, className, content){
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }
  function button(label, onClick, secondary){
    var b = el('button', secondary ? 'btn secondary' : 'btn', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function mountPanel(container, controller, catalog, signedIn){
    var sizeInput = el('input', 'host-groups__size');
    sizeInput.type = 'number'; sizeInput.min = '1'; sizeInput.max = '12'; sizeInput.value = '3';
    sizeInput.id = 'hostGroupsSize';
    var classTitle = el('input', 'host-groups__class-title');
    classTitle.type = 'text'; classTitle.maxLength = 60; classTitle.placeholder = 'Nombre de la clase, ej. 3.º B';
    var classSelect = el('select', 'host-groups__class-select');
    var lastState = null;

    function act(fn){ return function(){ Promise.resolve().then(fn).catch(function(e){ console.error(e); }); }; }

    function render(state){
      lastState = state;
      container.innerHTML = '';
      var head = el('div', 'host-console__section-head');
      var titles = el('div');
      titles.appendChild(el('div', 'host-console__eyebrow', 'EQUIPOS'));
      titles.appendChild(el('h2', '', 'Grupos y módulos'));
      head.appendChild(titles);
      head.appendChild(el('span', 'host-console__chip', state.dirty ? 'sin guardar' : (state.revision ? 'guardado' : 'sin armar')));
      container.appendChild(head);

      // Clase
      var classRow = el('div', 'host-groups__row host-groups__class');
      if (signedIn()) {
        classSelect.innerHTML = '';
        var none = el('option', '', 'Sin clase guardada'); none.value = ''; classSelect.appendChild(none);
        state.classes.forEach(function(c){
          var o = el('option', '', c.title); o.value = c.itemId;
          if (state.currentClass && state.currentClass.itemId === c.itemId) o.selected = true;
          classSelect.appendChild(o);
        });
        classRow.appendChild(el('label', 'host-groups__label', 'Clase'));
        classRow.appendChild(classSelect);
        if (!state.currentClass) classRow.appendChild(classTitle);
        classRow.appendChild(button(state.currentClass ? 'Guardar clase y equipos' : 'Guardar como clase', act(function(){ return controller.saveClass(classTitle.value); }), true));
        if (state.currentClass && normalizeClassData(state.currentClass.data).teams.length) classRow.appendChild(button('Usar equipos guardados', controller.useSavedTeams, true));
      } else {
        classRow.appendChild(el('p', 'host-console__help', 'Iniciá sesión con Google para guardar la lista de la clase y los equipos.'));
      }
      container.appendChild(classRow);
      if (state.classNames.length) container.appendChild(el('p', 'host-console__help', 'Los estudiantes eligen su nombre de la lista de la clase (' + state.classNames.length + ' nombres).'));

      // Armado
      var build = el('div', 'host-groups__row');
      var sizeLabel = el('label', 'host-groups__label', 'Estudiantes por grupo');
      sizeLabel.htmlFor = 'hostGroupsSize';
      build.appendChild(sizeLabel);
      build.appendChild(sizeInput);
      build.appendChild(button('Al azar', function(){ controller.formRandom(sizeInput.value); }));
      build.appendChild(button('Armar a mano', function(){
        var n = Math.max(1, Math.ceil(state.players.length / Math.max(1, Number(sizeInput.value) || 1)));
        controller.startManual(n);
      }, true));
      build.appendChild(button('Individual', function(){ controller.formRandom(1); }, true));
      container.appendChild(build);

      if (controller.baseCompleted()) container.appendChild(el('p', 'host-groups__done', '¡Base completa! Todos los grupos terminaron su módulo.'));
      if (state.error) container.appendChild(el('p', 'host-groups__error', state.error));
      else if (state.message) container.appendChild(el('p', 'host-console__help host-groups__message', state.message));

      // Grupos
      var list = el('div', 'host-groups__list');
      state.groups.forEach(function(g){
        var card = el('div', 'host-groups__group');
        var top = el('div', 'host-groups__group-head');
        top.appendChild(el('strong', '', g.groupId.replace('grupo-', 'Grupo ')));
        top.appendChild(el('span', 'host-console__chip', g.moduleId ? controller.moduleTitle(g.moduleId) : 'sin módulo'));
        if (!g.participantIds.length) top.appendChild(button('Quitar', function(){ controller.removeGroup(g.groupId); }, true));
        card.appendChild(top);
        if (g.moduleId && state.revision) {
          var p = controller.groupProgress(g);
          card.dataset.completed = String(p.completed);
          var bar = el('div', 'host-groups__progress');
          var fill = el('span', 'host-groups__progress-fill');
          fill.style.width = (p.total ? Math.round(100 * p.solved / p.total) : 0) + '%';
          bar.appendChild(fill);
          card.appendChild(bar);
          card.appendChild(el('div', 'host-groups__progress-text', p.completed ? '✓ Módulo completo' : (p.total ? p.solved + ' de ' + p.total + ' ejercicios' : p.solved + (p.solved === 1 ? ' ejercicio resuelto' : ' ejercicios resueltos'))));
        }
        var ul = el('ul', 'host-groups__members');
        g.participantIds.forEach(function(id){ ul.appendChild(memberRow(id, g.groupId, state)); });
        if (!g.participantIds.length) ul.appendChild(el('li', 'host-console__empty host-console__empty--compact', 'Sin estudiantes'));
        card.appendChild(ul);
        list.appendChild(card);
      });
      container.appendChild(list);

      var late = controller.unassigned();
      if (late.length) {
        var lateBox = el('div', 'host-groups__group host-groups__group--late');
        lateBox.appendChild(el('strong', '', late.length === 1 ? '1 estudiante sin grupo' : late.length + ' estudiantes sin grupo'));
        var ul = el('ul', 'host-groups__members');
        late.forEach(function(id){ ul.appendChild(memberRow(id, '', state)); });
        lateBox.appendChild(ul);
        container.appendChild(lateBox);
      }

      var actions = el('div', 'host-groups__row host-groups__actions');
      if (state.groups.length) {
        actions.appendChild(button('Agregar grupo', controller.addGroup, true));
        if (late.length) actions.appendChild(button('Ubicar a los que faltan', controller.placeLateJoiners, true));
        actions.appendChild(button('Sortear módulos', controller.drawModules, true));
        var saveButton = button('Guardar grupos', act(controller.save));
        saveButton.disabled = state.busy || !state.dirty;
        actions.appendChild(saveButton);
        if (signedIn() && state.revision) {
          var resultsButton = button('Guardar resultados', act(controller.saveResults), true);
          resultsButton.disabled = state.busy;
          actions.appendChild(resultsButton);
        }
      }
      container.appendChild(actions);
    }

    function memberRow(participantId, groupId, state){
      var li = el('li', 'host-groups__member');
      var player = state.players.find(function(p){ return p.participantId === participantId; });
      li.dataset.connected = String(Boolean(player && player.connected));
      li.appendChild(el('span', 'host-groups__name', controller.nameOf(participantId) || 'Sin nombre · ' + participantId.slice(-4)));
      var select = el('select', 'host-groups__move');
      select.setAttribute('aria-label', 'Grupo de ' + (controller.nameOf(participantId) || 'estudiante'));
      if (!groupId) { var o = el('option', '', 'Elegir grupo…'); o.value = ''; select.appendChild(o); }
      state.groups.forEach(function(g){
        var option = el('option', '', g.groupId.replace('grupo-', 'Grupo '));
        option.value = g.groupId;
        if (g.groupId === groupId) option.selected = true;
        select.appendChild(option);
      });
      select.addEventListener('change', function(){ if (select.value) controller.move(participantId, select.value); });
      li.appendChild(select);
      return li;
    }

    classSelect.addEventListener('change', act(function(){ return controller.selectClass(classSelect.value); }));
    return {render: render, rerender: function(){ if (lastState) render(lastState); }};
  }

  function bootstrap(){
    var container = document.getElementById('hostGroupsPanel');
    var live = window.CRIOS_LIVE_ROOM_BROWSER;
    var hostConsole = window.CRIOS_HOST_CONSOLE;
    var grouping = window.CRIOS_CLASS_GROUPING_MODEL;
    var catalog = window.CRIOS_BASE_MODULE_CATALOG;
    if (!container || !live || !live.client || typeof live.client.createGroupsClient !== 'function' || !hostConsole || !grouping || !catalog) return;
    var context = hostConsole.readContext(hostConsole.defaultContextStorage());
    if (!context) return;
    var groupsClient = live.client.createGroupsClient({roomId: context.roomId, participantId: context.participantId});
    if (!groupsClient) return;

    var session = window.CRIOS_TEACHER_SESSION || null;
    var central = typeof CRIOS_CONFIG !== 'undefined' ? CRIOS_CONFIG : window.CRIOS_CONFIG;
    var teacherData = null;
    if (session && window.CRIOS_TEACHER_DATA && central && central.publicationEndpoint) {
      try { teacherData = window.CRIOS_TEACHER_DATA.createTeacherDataClient({endpoint: central.publicationEndpoint, session: session}); } catch (ignore) { teacherData = null; }
    }
    function signedIn(){ return Boolean(teacherData && session && session.getState && session.getState().status === 'SIGNED_IN'); }

    var view = null;
    var controller = createController({
      groupsClient: groupsClient, grouping: grouping, catalog: catalog, roomId: context.roomId,
      room: {campaignId: context.campaignId, publicationId: context.publicationId, campaignName: context.campaignName},
      baseLayout: context.baseLayout || null, layoutModel: window.CRIOS_BASE_LAYOUT_MODEL || null,
      teacherData: {
        list: function(kind){ return signedIn() ? teacherData.list(kind) : Promise.resolve([]); },
        get: function(kind, id){ return signedIn() ? teacherData.get(kind, id) : Promise.reject(Object.assign(new Error('Iniciá sesión.'), {code: 'SIGNED_OUT'})); },
        save: function(kind, item){
          if (!signedIn()) return Promise.reject(Object.assign(new Error('Iniciá sesión.'), {code: 'SIGNED_OUT'}));
          return teacherData.save(kind, item);
        }
      },
      onChange: function(state){ window.CRIOS_HOST_PARTICIPANT_NAMES = state.names; if (view) view.render(state); }
    });
    container.hidden = false;
    view = mountPanel(container, controller, catalog, signedIn);
    view.render(controller.getState());

    document.addEventListener(hostConsole.stateEventName || 'crios-host-console-state', function(event){
      if (event && event.detail && event.detail.roster) controller.setRoster(event.detail.roster);
    });
    if (session && typeof session.onChange === 'function') session.onChange(function(){ controller.loadClasses(); view.rerender(); });
    var hostController = window.CRIOS_HOST_CONSOLE_CONTROLLER;
    if (hostController && typeof hostController.getState === 'function' && hostController.getState().roster) controller.setRoster(hostController.getState().roster);
    controller.loadClasses();
    controller.refresh();
    window.setInterval(function(){ if (document.visibilityState !== 'hidden') controller.refresh(); }, REFRESH_INTERVAL_MS);
    window.CRIOS_HOST_GROUPS_CONTROLLER = controller;
  }

  window.CRIOS_HOST_GROUPS_PANEL = Object.freeze({version: VERSION, createController: createController, playCountsOf: playCountsOf, normalizeClassData: normalizeClassData});
  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap); else bootstrap();
  }
})();
