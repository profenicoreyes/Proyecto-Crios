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
  var BASE_SLOTS = 12;
  var STORAGE_KEY = 'crios-studio-route-v2';

  var current = 1;
  // ciclo: id de ANEP_OFERTA.ciclos; g: {nivelCodigo, grado, tramo}; unit: id de unidad curricular o '*'.
  var choice = {ciclo: null, g: null, unit: null};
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

  function oferta(){ return window.CRIOS_ANEP_OFERTA || null; }
  function cicloById(id){ var o = oferta(); return o ? o.ciclos.filter(function(c){ return c.id === id; })[0] || null : null; }
  function gradeInfo(){ return choice.g || null; }
  function units(){ var g = gradeInfo(); var o = oferta(); return g && o ? o.unidadesDe(g.tramo) : []; }
  function unitById(id){ return units().filter(function(item){ return item.id === id; })[0] || null; }
  function gradeName(nivelCodigo, grado){
    var o = oferta(); var info = o ? o.gradoDe(nivelCodigo, grado) : null;
    return info ? info.nombre : (nivelCodigo === 'EMS' ? grado + '.º de EMS' : grado + '.º grado');
  }

  function loadChoice(){
    try {
      var saved = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') choice = {ciclo: saved.ciclo || null, g: saved.g || null, unit: saved.unit || null};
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
      var nivel = curriculum.nivelCodigo === 'EMS' ? 'EMS' : 'EBI';
      return {
        mission: mission,
        id: mission.id,
        name: mission.nombreCorto || mission.titulo || mission.id,
        topic: (mission.mapa && mission.mapa.subtitulo) || (info ? info.tema.label : ''),
        nivel: nivel,
        grades: grades,
        materia: mission.clasificacion && mission.clasificacion.materia ? String(mission.clasificacion.materia) : '',
        matLabel: info ? info.materia.label : 'Sin asignatura',
        level: info && info.nivel ? info.nivel.label : '',
        min: Number(mission.duracionEstimadaMinutos || mission.duracionMinutos || 0)
      };
    });
    return catalog;
  }

  function inCiclo(m, ciclo){
    return ciclo.grados.some(function(item){ return item.nivelCodigo === m.nivel && m.grades.indexOf(item.grado) !== -1; });
  }
  function inGrade(m, g){ return m.nivel === g.nivelCodigo && m.grades.indexOf(g.grado) !== -1; }
  function inUnit(m, unit){ return unit.materias.indexOf(m.materia) !== -1; }

  function pool(upTo){
    var ciclo = cicloById(choice.ciclo);
    var g = gradeInfo();
    var unit = choice.unit && choice.unit !== '*' ? unitById(choice.unit) : null;
    return missions().filter(function(m){
      return (upTo < 1 || !ciclo || inCiclo(m, ciclo)) &&
        (upTo < 2 || !g || inGrade(m, g)) &&
        (upTo < 3 || !unit || inUnit(m, unit));
    });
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

  // ---------- Campamentos 1 a 3: listas ordenadas ----------
  function row(label, detail, count, onPick, selected){
    var item = make('li', 'studio-guide__row-item');
    var button = make('button', 'studio-guide__row' + (selected ? ' is-selected' : '') + (count ? '' : ' is-empty'));
    button.type = 'button';
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    var text = make('span', 'studio-guide__row-text');
    text.appendChild(make('span', 'studio-guide__row-label', label));
    if (detail) text.appendChild(make('span', 'studio-guide__row-detail', detail));
    button.appendChild(text);
    button.appendChild(make('span', 'studio-guide__row-count', count ? plural(count, 'misión', 'misiones') : 'Todavía sin misiones'));
    button.appendChild(make('span', 'studio-guide__row-arrow', '›'));
    button.addEventListener('click', onPick);
    item.appendChild(button);
    return item;
  }

  function renderOptions(){
    var o = oferta();
    var c1 = $('[data-guide-options="1"]');
    if (c1 && o) {
      c1.innerHTML = '';
      var list1 = make('ol', 'studio-guide__list');
      o.ciclos.forEach(function(ciclo){
        var count = missions().filter(function(m){ return inCiclo(m, ciclo); }).length;
        list1.appendChild(row(ciclo.nombre, ciclo.detalle, count, function(){
          choice = {ciclo: ciclo.id, g: null, unit: null}; saveChoice(); show(2);
        }, choice.ciclo === ciclo.id));
      });
      c1.appendChild(list1);
    }

    var c2 = $('[data-guide-options="2"]');
    var ciclo = cicloById(choice.ciclo);
    if (c2) {
      c2.innerHTML = '';
      if (!ciclo) c2.appendChild(make('p', 'studio-guide__empty', 'Primero elegí el nivel.'));
      else {
        var list2 = make('ol', 'studio-guide__list');
        ciclo.grados.forEach(function(g){
          var count = missions().filter(function(m){ return inGrade(m, g); }).length;
          list2.appendChild(row(g.nombre, 'Tramo ' + g.tramo + ' · ' + ciclo.nombre, count, function(){
            choice.g = {nivelCodigo: g.nivelCodigo, grado: g.grado, tramo: g.tramo}; choice.unit = null; saveChoice(); show(3);
          }, Boolean(choice.g && choice.g.nivelCodigo === g.nivelCodigo && choice.g.grado === g.grado)));
        });
        c2.appendChild(list2);
      }
    }

    var c3 = $('[data-guide-options="3"]');
    var g = gradeInfo();
    if (c3) {
      c3.innerHTML = '';
      if (!g || !o) { c3.appendChild(make('p', 'studio-guide__empty', 'Primero elegí el grado.')); return; }
      var byGrade = pool(2);
      var mix = make('ol', 'studio-guide__list');
      mix.appendChild(row('Mezclar asignaturas', 'Todas las misiones de ' + gradeName(g.nivelCodigo, g.grado), byGrade.length, function(){
        choice.unit = '*'; saveChoice(); show(4);
      }, choice.unit === '*'));
      c3.appendChild(mix);
      // Las unidades curriculares del tramo, agrupadas por espacio y en orden alfabético.
      o.espacioOrden.forEach(function(espacio){
        var group = units().filter(function(unit){ return unit.espacio === espacio; })
          .sort(function(a, b){ return a.nombre.localeCompare(b.nombre, 'es'); });
        if (!group.length) return;
        c3.appendChild(make('h3', 'studio-guide__group', o.espacios[espacio]));
        var list3 = make('ol', 'studio-guide__list');
        group.forEach(function(unit){
          var subset = byGrade.filter(function(m){ return inUnit(m, unit); });
          list3.appendChild(row(unit.nombre, '', subset.length, function(){
            var empty = draftMissions().length === 0;
            choice.unit = unit.id; saveChoice();
            // Con la campaña vacía, las misiones de la asignatura ya quedan elegidas.
            if (empty) addMissions(pool(3));
            show(4);
          }, choice.unit === unit.id));
        });
        c3.appendChild(list3);
      });
    }
  }

  // ---------- Campamento 4: misiones con vista previa ----------
  function renderMissions(){
    var box = $('[data-guide-missions]');
    if (!box) return;
    box.innerHTML = '';
    var list = pool(3);
    if (!list.length) {
      box.appendChild(make('p', 'studio-guide__empty', 'Todavía no hay misiones para esa elección. Volvé a un campamento anterior o buscá en todo el banco.'));
    }
    list.forEach(function(m){
      var on = inDraft(m.id);
      var card = make('article', 'studio-guide__mission' + (on ? ' is-on' : ''));
      var text = make('div', 'studio-guide__mission-text');
      text.appendChild(make('h3', 'studio-guide__mission-name', m.name));
      var gradeText = m.grades.length ? gradeName(m.nivel, m.grades[0]) : '';
      var meta = [m.matLabel, m.topic, gradeText, m.level, m.min ? m.min + ' min' : ''].filter(Boolean).join(' · ');
      text.appendChild(make('p', 'studio-guide__mission-meta', meta));
      card.appendChild(text);
      var actions = make('div', 'studio-guide__mission-actions');
      var preview = make('button', 'btn studio-btn small secondary', 'Vista previa');
      preview.type = 'button';
      preview.addEventListener('click', function(){ openPreview(m); });
      var toggle = make('button', 'btn studio-btn small' + (on ? ' is-on' : ''), on ? '✓ En la campaña' : 'Agregar');
      toggle.type = 'button';
      toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
      toggle.setAttribute('aria-label', (on ? 'Quitar ' : 'Agregar ') + m.name + (on ? ' de la campaña' : ' a la campaña'));
      toggle.addEventListener('click', function(){ toggleMission(m); });
      actions.appendChild(preview);
      actions.appendChild(toggle);
      card.appendChild(actions);
      box.appendChild(card);
    });
    var help = $('[data-guide-missions-help]');
    if (help) {
      var unit = choice.unit && choice.unit !== '*' ? unitById(choice.unit) : null;
      var ciclo = cicloById(choice.ciclo);
      var g = gradeInfo();
      var filters = [ciclo ? ciclo.nombre : '', g ? gradeName(g.nivelCodigo, g.grado) : '', unit ? unit.nombre : ''].filter(Boolean);
      help.textContent = plural(list.length, 'misión', 'misiones') + (filters.length ? ' para ' + filters.join(' · ') : ' en el banco') + '. Abrí la vista previa para ver el ejercicio que recibe el estudiante.';
    }
    var toggleBank = $('[data-guide-toggle-bank]');
    var bank = $('#missionBank');
    if (toggleBank && bank) {
      bank.hidden = !bankOpen;
      toggleBank.setAttribute('aria-expanded', bankOpen ? 'true' : 'false');
      toggleBank.textContent = bankOpen ? 'Cerrar el banco completo' : 'Buscar en todo el banco, con más filtros';
    }
  }

  // ---------- Vista previa: el ejercicio tal como lo genera el juego ----------
  var previewMission = null;
  var ALLOWED_TAGS = {STRONG: 1, EM: 1, B: 1, I: 1, BR: 1, SUB: 1, SUP: 1, SPAN: 1};

  // El enunciado viene del catálogo de misiones con algunas etiquetas de formato:
  // se copian solo esas, sin atributos.
  function appendRichText(target, html){
    var parsed = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    (function copy(from, to){
      Array.prototype.forEach.call(from.childNodes, function(node){
        if (node.nodeType === 3) to.appendChild(document.createTextNode(node.nodeValue));
        else if (node.nodeType === 1) {
          if (ALLOWED_TAGS[node.tagName]) { var el = document.createElement(node.tagName.toLowerCase()); to.appendChild(el); copy(node, el); }
          else copy(node, to);
        }
      });
    })(parsed.body, target);
  }

  var SVG_TAGS = {svg: 1, g: 1, rect: 1, circle: 1, ellipse: 1, line: 1, polyline: 1, polygon: 1, path: 1, text: 1, tspan: 1, title: 1};
  // El dibujo de la misión, sin scripts, enlaces ni atributos de eventos.
  function cleanSvg(markup){
    if (!markup) return null;
    var source = String(markup);
    // Los dibujos del juego vienen sin xmlns: sin él no se leen como SVG.
    if (!/<svg[^>]*\sxmlns=/.test(source)) source = source.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
    var doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    if (doc.getElementsByTagName('parsererror').length) return null;
    var root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg') return null;
    (function walk(node){
      Array.prototype.slice.call(node.children).forEach(function(child){
        if (!SVG_TAGS[child.nodeName.toLowerCase()]) { child.remove(); return; }
        walk(child);
      });
      Array.prototype.slice.call(node.attributes).forEach(function(attr){
        var name = attr.name.toLowerCase();
        if (name.indexOf('on') === 0 || name === 'href' || name === 'xlink:href' || name === 'style') node.removeAttribute(attr.name);
      });
    })(root);
    root.setAttribute('aria-hidden', 'true');
    return document.importNode(root, true);
  }

  function generate(mission){
    var generated = mission.generar(Math.random, Math.floor(Math.random() * 1000));
    return {generated: generated, content: mission.contenido(generated)};
  }

  function renderPreview(){
    var dialog = $('#studioMissionPreview');
    if (!dialog || !previewMission) return;
    var m = previewMission;
    var body = $('[data-preview-body]', dialog);
    $('[data-preview-title]', dialog).textContent = m.name;
    var narrative = m.mission.narrativa || {};
    $('[data-preview-meta]', dialog).textContent = [m.matLabel, m.grades.length ? gradeName(m.nivel, m.grades[0]) : '', m.level, m.min ? m.min + ' min' : ''].filter(Boolean).join(' · ');
    body.innerHTML = '';
    if (narrative.ubicacion || narrative.objetivo) {
      var story = make('p', 'studio-preview__story');
      if (narrative.ubicacion) story.appendChild(make('strong', '', narrative.ubicacion + '. '));
      if (narrative.objetivo) story.appendChild(document.createTextNode(narrative.objetivo));
      body.appendChild(story);
    }
    var result;
    try { result = generate(m.mission); }
    catch (error) { body.appendChild(make('p', 'studio-guide__empty', 'No se pudo generar la vista previa de esta misión.')); return; }
    var content = result.content || {};
    var generated = result.generated || {};
    var screen = make('div', 'studio-preview__screen');
    var statement = make('p', 'studio-preview__statement');
    appendRichText(statement, content.text);
    screen.appendChild(statement);
    var svg = cleanSvg(content.svg);
    if (svg) { var figure = make('div', 'studio-preview__figure'); figure.appendChild(svg); screen.appendChild(figure); }
    if (content.question) {
      var question = make('p', 'studio-preview__question');
      appendRichText(question, content.question);
      screen.appendChild(question);
    }
    if (Array.isArray(content.options)) {
      var options = make('ol', 'studio-preview__options');
      content.options.forEach(function(text, index){
        var correct = Number(generated.expected) === index + 1;
        var item = make('li', correct ? 'is-correct' : '', String(text));
        if (correct) item.appendChild(make('span', 'studio-preview__badge', 'Correcta'));
        options.appendChild(item);
      });
      screen.appendChild(options);
    } else if (content.game && Array.isArray(content.game.colonies)) {
      var game = content.game;
      var colonies = make('ul', 'studio-preview__colonies');
      game.colonies.forEach(function(colony){
        var words = (game.penguins || []).filter(function(p){ return p.colony === colony.key; }).map(function(p){ return p.text; });
        var item = make('li');
        item.appendChild(make('strong', '', colony.label + ': '));
        item.appendChild(document.createTextNode(words.join(', ') || '—'));
        colonies.appendChild(item);
      });
      screen.appendChild(make('p', 'studio-preview__note', 'Pingüinos de esta tanda, según su colonia (' + (game.penguins || []).length + ' en total, ' + plural(Number(game.mistakesAllowed || 0), 'error permitido', 'errores permitidos') + '):'));
      screen.appendChild(colonies);
    } else if (generated.expected !== undefined) {
      var unit = m.mission.unidad || (m.mission.tipoActividad === 'respuesta-numerica-con-procedimiento' && m.materia === 'matematica' ? 'm²' : '');
      var answer = make('p', 'studio-preview__answer');
      answer.appendChild(make('strong', '', 'Respuesta esperada: '));
      answer.appendChild(document.createTextNode(String(generated.expected) + (unit ? ' ' + unit : '')));
      screen.appendChild(answer);
    }
    body.appendChild(screen);
    if (generated.hint) {
      var hint = make('p', 'studio-preview__hint');
      hint.appendChild(make('strong', '', 'Pista que puede pedir: '));
      hint.appendChild(document.createTextNode(String(generated.hint)));
      body.appendChild(hint);
    }
    body.appendChild(make('p', 'studio-preview__note', 'Cada estudiante recibe una versión con otros datos. Tocá "Otra versión" para ver otra.'));
    var toggle = $('[data-preview-toggle]', dialog);
    var on = inDraft(m.id);
    toggle.textContent = on ? 'Quitar de la campaña' : 'Agregar a la campaña';
    toggle.classList.toggle('danger', on);
  }

  function openPreview(m){
    var dialog = $('#studioMissionPreview');
    if (!dialog) return;
    previewMission = m;
    renderPreview();
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }

  function closePreview(){
    var dialog = $('#studioMissionPreview');
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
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
    var cicloNow = choice.ciclo ? cicloById(choice.ciclo) : null;
    var unitNow = choice.unit && choice.unit !== '*' ? unitById(choice.unit) : null;
    return [
      {done: Boolean(cicloNow), value: cicloNow ? cicloNow.nombre : ''},
      {done: Boolean(choice.g), value: choice.g ? gradeName(choice.g.nivelCodigo, choice.g.grado) : ''},
      {done: Boolean(choice.unit), value: choice.unit === '*' ? 'Varias' : (unitNow ? unitNow.nombre : '')},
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

  // Datos obligatorios: sin misiones no hay campaña, y sin nombre no se puede
  // organizar la base ni publicar.
  function campaignName(){
    var input = $('#campaign-name-input');
    return input && input.value ? input.value.trim() : '';
  }
  function blockedStep(step, from){
    if (step >= 6 && !draftMissions().length) return {step: 4, message: 'Elegí al menos una misión para seguir.'};
    if (step === 5 && from === 4 && !draftMissions().length) return {step: 4, message: 'Elegí al menos una misión para seguir.'};
    if (step >= 6 && !campaignName()) return {step: 5, message: 'Escribí el nombre de la campaña para seguir.', field: '#campaign-name-input'};
    return null;
  }
  function clearAlerts(){
    $all('[data-step-alert]').forEach(function(node){ node.remove(); });
  }
  function showAlert(block){
    var section = $('#paso-' + block.step);
    var footer = section ? $('.studio-step__footer', section) : null;
    if (!footer) return;
    var alert = make('p', 'studio-step__alert', block.message);
    alert.setAttribute('role', 'alert');
    alert.setAttribute('data-step-alert', '');
    footer.insertBefore(alert, footer.lastElementChild);
    if (block.field) {
      var field = $(block.field);
      if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.focus({preventScroll: true});
      }
    }
  }

  function show(step, options){
    var opts = options || {};
    if (!(step >= 1 && step <= CAMPS.length)) step = 1;
    clearAlerts();
    var block = blockedStep(step, current);
    if (block) step = block.step;
    current = step;
    $all('.studio-step').forEach(function(section){
      var active = Number(section.getAttribute('data-step')) === step;
      section.hidden = !active;
      section.classList.toggle('is-active', active);
    });
    if (opts.updateHash !== false && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '#paso-' + step);
    }
    if (opts.scroll !== false && !(block && block.field)) window.scrollTo(0, 0);
    renderAll();
    if (block) showAlert(block);
  }

  function renderAll(){
    renderOptions();
    renderMissions();
    renderBase();
    renderRoute();
  }

  function onClick(event){
    var target = event.target;
    if (target.closest('#studioMissionPreview')) {
      if (target.closest('[data-preview-close]')) { closePreview(); return; }
      if (target.closest('[data-preview-again]')) { renderPreview(); return; }
      if (target.closest('[data-preview-toggle]')) {
        if (previewMission) toggleMission(previewMission);
        renderPreview(); renderMissions(); renderBase(); renderRoute();
        return;
      }
      // Clic en el fondo oscuro (fuera del panel) cierra la vista previa.
      if (target.id === 'studioMissionPreview') { closePreview(); return; }
      return;
    }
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
    // El estado interno (IDLE, revisión) también es detalle técnico.
    var statusNode = $('#studioPublicationStatus', panel);
    var revisionNode = $('#studioPublicationRevision', panel);
    if (statusNode) details.appendChild(statusNode);
    if (revisionNode) details.appendChild(revisionNode);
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
    document.addEventListener('input', function(event){
      if (event.target && event.target.id === 'campaign-name-input' && event.target.value.trim()) {
        event.target.removeAttribute('aria-invalid');
        clearAlerts();
      }
      renderRoute();
    });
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
