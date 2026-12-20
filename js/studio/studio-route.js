/* CRIOS Studio — ruta de expedición.
 * La campaña se arma recorriendo siete campamentos: nivel, grado, asignatura,
 * misiones, campaña, base y publicar. Cada elección afina la lista de misiones
 * y la ruta de arriba muestra cuánto falta. Se ve un campamento a la vez y la
 * única barra de desplazamiento es la de la página.
 * No cambia los paneles de siempre (banco, campaña, base, publicación): los
 * ubica en su campamento y usa las mismas acciones del borrador. */
(function(){
  'use strict';

  var CAMPS = [
    {id: 1, label: 'Nivel'},
    {id: 2, label: 'Grado'},
    {id: 3, label: 'Asignatura'},
    {id: 4, label: 'Misiones'},
    {id: 5, label: 'Campaña'},
    {id: 6, label: 'Base'},
    {id: 7, label: 'Publicar'}
  ];
  // Posición de cada campamento sobre la ruta, en una caja de 1200 × 200.
  var POINTS = [[60, 128], [240, 88], [420, 120], [600, 72], [780, 108], [960, 84], [1140, 48]];
  var LEVELS = {
    EBI: {label: 'Ciclo básico', sub: 'Educación Básica Integrada'},
    EMS: {label: 'Bachillerato', sub: 'Educación Media Superior'}
  };
  var BASE_SLOTS = 12;
  var STORAGE_KEY = 'crios-studio-route-v1';

  var current = 1;
  var choice = {lvl: null, g: null, mat: null};
  var bankOpen = false;

  function $(selector, root){ return (root || document).querySelector(selector); }
  function $all(selector, root){ return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }
  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }
  function make(tag, className, text){
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function gradeLabel(lvl, g){ return lvl === 'EMS' ? g + '.º de bachillerato' : g + '.º grado'; }
  function levelLabel(lvl){ return LEVELS[lvl] ? LEVELS[lvl].label : 'Otros'; }

  function loadChoice(){
    try {
      var saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') choice = {lvl: saved.lvl || null, g: saved.g || null, mat: saved.mat || null};
    } catch (error) { /* sin sesión guardada */ }
  }
  function saveChoice(){
    try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(choice)); } catch (error) { /* almacenamiento no disponible */ }
  }

  // ---------- Misiones ----------
  var catalog = null;
  function missions(){
    if (catalog) return catalog;
    var adapter = window.CRIOS_STUDIO_ADAPTER;
    var list = adapter && typeof adapter.getMissions === 'function' ? (adapter.getMissions() || []) : [];
    if (!list.length) return [];
    var taxonomy = adapter && typeof adapter.getTaxonomy === 'function' ? adapter.getTaxonomy() : null;
    var filter = window.CRIOS_MISSION_BANK_FILTER;
    catalog = list.map(function(mission){
      var curriculum = mission.curriculum || {};
      var info = null;
      try { info = filter && taxonomy ? filter.describe(mission, taxonomy) : null; } catch (error) { info = null; }
      var grades = Array.isArray(curriculum.gradosSugeridos) ? curriculum.gradosSugeridos.map(Number).filter(Number.isFinite) : [];
      return {
        mission: mission,
        id: mission.id,
        name: mission.nombreCorto || mission.titulo || mission.id,
        topic: (mission.mapa && mission.mapa.subtitulo) || (info ? info.tema.label : ''),
        lvl: curriculum.nivelCodigo === 'EMS' ? 'EMS' : (curriculum.nivelCodigo === 'EBI' ? 'EBI' : 'OTRO'),
        g: grades.length ? grades[0] : 0,
        mat: info ? info.materia.label : 'Sin asignatura',
        min: Number(mission.duracionEstimadaMinutos || mission.duracionMinutos || 0)
      };
    });
    return catalog;
  }

  function pool(upTo){
    return missions().filter(function(m){
      return (upTo < 1 || !choice.lvl || m.lvl === choice.lvl) &&
        (upTo < 2 || !choice.g || m.g === choice.g) &&
        (upTo < 3 || !choice.mat || choice.mat === '*' || m.mat === choice.mat);
    });
  }

  function groupCount(list, key){
    var out = [];
    list.forEach(function(m){
      var found = out.filter(function(o){ return o.key === m[key]; })[0];
      if (found) found.count += 1; else out.push({key: m[key], count: 1});
    });
    return out;
  }

  function draftApi(){ return window.CRIOS_CAMPAIGN_DRAFT || null; }
  function inDraft(id){
    var draft = draftApi();
    try { return Boolean(draft && draft.hasMission(id)); } catch (error) { return false; }
  }
  function draftMissions(){
    var draft = draftApi();
    try { return draft && typeof draft.obtenerMisiones === 'function' ? draft.obtenerMisiones() : []; }
    catch (error) { return []; }
  }

  function refreshStudio(){
    if (window.CRIOS_STUDIO && typeof window.CRIOS_STUDIO.refresh === 'function') window.CRIOS_STUDIO.refresh();
  }

  function toggleMission(m){
    var actions = window.CRIOS_CAMPAIGN_ACTIONS;
    if (!actions) return;
    if (inDraft(m.id)) actions.quitarMision(m.id);
    else actions.agregarMision(m.mission);
    refreshStudio();
    renderAll();
  }

  function addMissions(list){
    var actions = window.CRIOS_CAMPAIGN_ACTIONS;
    if (!actions) return;
    list.forEach(function(m){ if (!inDraft(m.id)) actions.agregarMision(m.mission); });
    refreshStudio();
  }

  // ---------- Opciones de los campamentos 1 a 3 ----------
  function option(label, sub, count, onPick, selected){
    var button = make('button', 'studio-guide__option' + (selected ? ' is-selected' : ''));
    button.type = 'button';
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    button.appendChild(make('span', 'studio-guide__option-label', label));
    if (sub) button.appendChild(make('span', 'studio-guide__option-sub', sub));
    button.appendChild(make('span', 'studio-guide__option-count', plural(count, 'misión', 'misiones')));
    button.addEventListener('click', onPick);
    return button;
  }

  function renderOptions(){
    var c1 = $('[data-guide-options="1"]');
    if (c1) {
      c1.innerHTML = '';
      groupCount(missions(), 'lvl').forEach(function(o){
        c1.appendChild(option(levelLabel(o.key), LEVELS[o.key] ? LEVELS[o.key].sub : '', o.count, function(){
          choice = {lvl: o.key, g: null, mat: null}; saveChoice(); show(2);
        }, choice.lvl === o.key));
      });
      c1.appendChild(option('Todos los niveles', 'Ver todas las misiones del banco', missions().length, function(){
        choice = {lvl: null, g: null, mat: null}; saveChoice(); show(4);
      }, false));
    }
    var c2 = $('[data-guide-options="2"]');
    if (c2) {
      c2.innerHTML = '';
      var byLevel = pool(1);
      groupCount(byLevel, 'g').sort(function(a, b){ return a.key - b.key; }).forEach(function(o){
        if (!o.key) return;
        c2.appendChild(option(gradeLabel(choice.lvl, o.key), choice.lvl ? levelLabel(choice.lvl) : '', o.count, function(){
          choice.g = o.key; choice.mat = null; saveChoice(); show(3);
        }, choice.g === o.key));
      });
      c2.appendChild(option('Todos los grados', choice.lvl ? levelLabel(choice.lvl) : 'Todos los niveles', byLevel.length, function(){
        choice.g = null; choice.mat = null; saveChoice(); show(3);
      }, false));
    }
    var c3 = $('[data-guide-options="3"]');
    if (c3) {
      c3.innerHTML = '';
      var byGrade = pool(2);
      var where = choice.g ? gradeLabel(choice.lvl, choice.g) : (choice.lvl ? levelLabel(choice.lvl) : 'Todos los niveles');
      groupCount(byGrade, 'mat').sort(function(a, b){ return b.count - a.count || String(a.key).localeCompare(String(b.key)); }).forEach(function(o){
        c3.appendChild(option(o.key, where, o.count, function(){
          var empty = draftMissions().length === 0;
          choice.mat = o.key; saveChoice();
          // Con la campaña vacía, las misiones de la asignatura ya quedan elegidas.
          if (empty) addMissions(pool(3));
          show(4);
        }, choice.mat === o.key));
      });
      c3.appendChild(option('Mezclar asignaturas', 'Todas las de ' + where, byGrade.length, function(){
        choice.mat = '*'; saveChoice(); show(4);
      }, choice.mat === '*'));
    }
  }

  // ---------- Campamento 4: misiones ----------
  function renderMissions(){
    var box = $('[data-guide-missions]');
    if (!box) return;
    box.innerHTML = '';
    var list = pool(3);
    if (!list.length) {
      box.appendChild(make('p', 'studio-guide__empty', 'No hay misiones con esas elecciones. Volvé a un campamento anterior y probá otra opción.'));
    }
    list.forEach(function(m){
      var on = inDraft(m.id);
      var card = make('button', 'studio-guide__mission' + (on ? ' is-on' : ''));
      card.type = 'button';
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
      card.appendChild(make('span', 'studio-guide__check', on ? '✓' : ''));
      var text = make('span', 'studio-guide__mission-text');
      text.appendChild(make('span', 'studio-guide__mission-name', m.name));
      var meta = [m.mat, m.topic, m.g ? gradeLabel(m.lvl, m.g) : '', m.min ? m.min + ' min' : ''].filter(Boolean).join(' · ');
      text.appendChild(make('span', 'studio-guide__mission-meta', meta));
      card.appendChild(text);
      card.addEventListener('click', function(){ toggleMission(m); });
      box.appendChild(card);
    });
    var help = $('[data-guide-missions-help]');
    if (help) {
      var filters = [choice.lvl ? levelLabel(choice.lvl) : '', choice.g ? gradeLabel(choice.lvl, choice.g) : '', choice.mat && choice.mat !== '*' ? choice.mat : ''].filter(Boolean);
      help.textContent = plural(list.length, 'misión', 'misiones') + (filters.length ? ' para ' + filters.join(' · ') : ' en el banco') + '. Tocá una para sumarla a la campaña o sacarla.';
    }
    var toggle = $('[data-guide-toggle-bank]');
    var bank = $('#missionBank');
    if (toggle && bank) {
      bank.hidden = !bankOpen;
      toggle.setAttribute('aria-expanded', bankOpen ? 'true' : 'false');
      toggle.textContent = bankOpen ? 'Cerrar el banco completo' : 'Buscar en todo el banco, con más filtros';
    }
  }

  // ---------- "Tu base": un módulo encendido por misión ----------
  function renderBase(){
    var picked = draftMissions();
    var minutes = picked.reduce(function(sum, m){ return sum + Number(m.duracionEstimadaMinutos || m.duracionMinutos || 0); }, 0);
    $all('[data-guide-base]').forEach(function(aside){
      aside.innerHTML = '';
      aside.appendChild(make('span', 'studio-guide__base-kicker', 'Tu base'));
      aside.appendChild(make('strong', 'studio-guide__base-count', Math.min(picked.length, BASE_SLOTS) + ' de ' + BASE_SLOTS + ' módulos encendidos'));
      var grid = make('div', 'studio-guide__slots');
      for (var i = 0; i < BASE_SLOTS; i += 1) {
        var m = picked[i];
        grid.appendChild(make('span', 'studio-guide__slot' + (m ? ' is-on' : ''), m ? (m.nombreCorto || m.titulo || m.id) : 'Módulo ' + (i + 1)));
      }
      aside.appendChild(grid);
      var extra = picked.length > BASE_SLOTS ? ' · ' + (picked.length - BASE_SLOTS) + ' más' : '';
      aside.appendChild(make('span', 'studio-guide__base-foot', plural(picked.length, 'misión', 'misiones') + (minutes ? ' · ' + minutes + ' min de juego' : '') + extra));
    });
    var status = $('[data-step-status="4"]');
    if (status) status.textContent = picked.length ? plural(picked.length, 'misión elegida', 'misiones elegidas') + (minutes ? ' · ' + minutes + ' min' : '') : 'Todavía no elegiste misiones.';
  }

  // ---------- La ruta ----------
  function campValues(){
    var picked = draftMissions().length;
    var nameInput = $('#campaign-name-input');
    var name = nameInput && nameInput.value ? nameInput.value.trim() : '';
    var organized = Boolean($('#baseEditor .studio-base__module'));
    var launch = $('#studioRuntimeLaunchLink');
    var published = Boolean(launch && !launch.hidden);
    return [
      {done: Boolean(choice.lvl), value: choice.lvl ? levelLabel(choice.lvl) : ''},
      {done: Boolean(choice.g), value: choice.g ? gradeLabel(choice.lvl, choice.g) : ''},
      {done: Boolean(choice.mat), value: choice.mat === '*' ? 'Varias' : (choice.mat || '')},
      {done: picked > 0, value: picked ? plural(picked, 'elegida', 'elegidas') : ''},
      {done: picked > 0 && Boolean(name), value: name},
      {done: organized, value: organized ? 'Organizada' : 'Opcional'},
      {done: published, value: published ? 'Publicada' : ''}
    ];
  }

  function svgPoints(list){ return list.map(function(p){ return p[0] + ',' + p[1]; }).join(' '); }

  function buildRoute(){
    var nav = $('[data-studio-route]');
    if (!nav || nav.getAttribute('data-built') === 'true') return;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'studio-route__map');
    svg.setAttribute('viewBox', '0 0 1200 200');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    var mountains = document.createElementNS(ns, 'path');
    mountains.setAttribute('d', 'M0 150 L80 96 L140 124 L230 70 L320 122 L410 84 L500 128 L590 60 L680 112 L770 78 L850 120 L950 52 L1040 104 L1120 66 L1200 110 L1200 150 Z');
    mountains.setAttribute('class', 'studio-route__mountains');
    var trail = document.createElementNS(ns, 'polyline');
    trail.setAttribute('points', svgPoints(POINTS));
    trail.setAttribute('class', 'studio-route__trail');
    trail.setAttribute('vector-effect', 'non-scaling-stroke');
    var travelled = document.createElementNS(ns, 'polyline');
    travelled.setAttribute('class', 'studio-route__travelled');
    travelled.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(mountains);
    svg.appendChild(trail);
    svg.appendChild(travelled);
    nav.appendChild(svg);

    var list = make('ol', 'studio-route__camps');
    CAMPS.forEach(function(camp, i){
      var item = make('li', 'studio-route__camp');
      item.style.setProperty('--x', (POINTS[i][0] / 12) + '%');
      item.style.setProperty('--y', (POINTS[i][1] / 2) + '%');
      item.style.setProperty('--yf', String(POINTS[i][1] / 200));
      var link = make('a', 'studio-route__pin');
      link.href = '#paso-' + camp.id;
      link.setAttribute('data-step-tab', String(camp.id));
      var dot = make('span', 'studio-route__dot', String(camp.id));
      dot.setAttribute('aria-hidden', 'true');
      var text = make('span', 'studio-route__text');
      text.appendChild(make('strong', 'studio-route__label', camp.label));
      text.appendChild(make('span', 'studio-route__value'));
      link.appendChild(dot);
      link.appendChild(text);
      item.appendChild(link);
      list.appendChild(item);
    });
    nav.appendChild(list);
    nav.setAttribute('data-built', 'true');
  }

  function renderRoute(){
    var values = campValues();
    var reached = 0;
    $all('[data-step-tab]').forEach(function(link){
      var n = Number(link.getAttribute('data-step-tab'));
      var v = values[n - 1];
      var active = n === current;
      link.classList.toggle('is-active', active);
      link.classList.toggle('is-done', v.done && !active);
      if (active) link.setAttribute('aria-current', 'step'); else link.removeAttribute('aria-current');
      var dot = $('.studio-route__dot', link);
      if (dot) dot.textContent = v.done && !active ? '✓' : String(n);
      var value = $('.studio-route__value', link);
      var text = active && !v.value ? 'Estás acá' : v.value;
      if (value && value.textContent !== text) value.textContent = text;
      link.setAttribute('aria-label', CAMPS[n - 1].label + (v.value ? ': ' + v.value : '') + (v.done ? ', listo' : ''));
    });
    // El tramo recorrido llega hasta el campamento actual o hasta el último completo.
    values.forEach(function(v, i){ if (v.done) reached = Math.max(reached, i); });
    reached = Math.max(reached, current - 1);
    var travelled = $('.studio-route__travelled');
    if (travelled) travelled.setAttribute('points', svgPoints(POINTS.slice(0, reached + 1)));
  }

  // ---------- Navegación ----------
  function stepFromHash(){
    var match = /^#paso-([1-7])$/.exec(window.location.hash || '');
    return match ? Number(match[1]) : 0;
  }

  function show(step, options){
    var opts = options || {};
    if (!(step >= 1 && step <= CAMPS.length)) step = 1;
    current = step;
    $all('.studio-step').forEach(function(section){
      var active = Number(section.getAttribute('data-step')) === step;
      section.hidden = !active;
      section.classList.toggle('is-active', active);
    });
    if (opts.updateHash !== false && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '#paso-' + step);
    }
    if (opts.scroll !== false) window.scrollTo(0, 0);
    renderAll();
  }

  function renderAll(){
    renderOptions();
    renderMissions();
    renderBase();
    renderRoute();
  }

  function onClick(event){
    var target = event.target;
    var toggle = target.closest('[data-guide-toggle-bank]');
    if (toggle) {
      bankOpen = !bankOpen;
      renderMissions();
      return;
    }
    var link = target.closest('[data-step-tab],[data-step-go]');
    if (link) {
      var step = Number(link.getAttribute('data-step-tab') || link.getAttribute('data-step-go'));
      if (step) { event.preventDefault(); show(step); return; }
    }
    // Agregar o quitar desde el banco completo o desde la campaña: se actualizan
    // la base y la ruta cuando Studio termina de redibujar.
    window.setTimeout(function(){ renderMissions(); renderBase(); renderRoute(); }, 0);
  }

  // La publicación trae mucho detalle técnico (compatibilidad, historial, datos
  // locales). Queda en un desplegable para que el docente vea primero publicar y jugar.
  function organizePublicationPanel(){
    var panel = $('#studioPublicationPanel');
    if (!panel || panel.getAttribute('data-steps-organized') === 'true') return Boolean(panel);
    var compatibilitySummary = $('#studioExecutionCompatibilitySummary', panel);
    var launchStatus = $('#studioRuntimeLaunchStatus', panel);
    var persistenceNotice = $('#studioPublicationPersistenceNotice', panel);
    if (!compatibilitySummary || !launchStatus || !persistenceNotice) return false;
    var compatibilityTitle = compatibilitySummary.previousElementSibling;
    var launchTitle = launchStatus.previousElementSibling;
    var historyTitle = persistenceNotice.previousElementSibling;
    if (!compatibilityTitle || !launchTitle || !historyTitle) return false;

    var details = document.createElement('details');
    details.className = 'studio-tech-details';
    details.appendChild(make('summary', '', 'Detalles técnicos de la publicación'));
    function moveRange(first, stopBefore){
      var node = first;
      while (node && node !== stopBefore) {
        var next = node.nextElementSibling;
        details.appendChild(node);
        node = next;
      }
    }
    moveRange(compatibilityTitle, launchTitle);
    moveRange(historyTitle, null);
    panel.appendChild(details);
    launchTitle.classList.add('studio-launch-title');
    panel.setAttribute('data-steps-organized', 'true');
    return true;
  }

  function init(){
    if (!$('[data-studio-route]')) return;
    loadChoice();
    buildRoute();
    document.addEventListener('click', onClick);
    document.addEventListener('input', function(){ renderRoute(); });
    window.addEventListener('hashchange', function(){
      var step = stepFromHash();
      if (step && step !== current) show(step, {updateHash: false});
    });
    // Con una campaña ya empezada se retoma en "Campaña"; si no, desde el nivel.
    var start = stepFromHash() || (draftMissions().length ? 5 : 1);
    show(start, {updateHash: false});

    if (!organizePublicationPanel()) {
      var observer = new MutationObserver(function(){
        if (organizePublicationPanel()) observer.disconnect();
      });
      observer.observe($('#campaignSummary') || document.body, {childList: true, subtree: true});
    }
    // Abrir una campaña guardada, organizar la base o publicar cambian la ruta
    // desde otros paneles: un repaso liviano la mantiene al día.
    window.setInterval(function(){ renderBase(); renderRoute(); }, 1500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
