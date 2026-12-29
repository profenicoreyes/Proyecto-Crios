/* CRIOS Studio — ruta de expedición.
 * La campaña se arma recorriendo ocho campamentos: nivel, grado, asignatura,
 * tema, misiones, campaña, base y publicar. Las misiones salen del banco por
 * tema (js/banco/banco-misiones.js): una misión puede estar en varias
 * asignaturas, temas y grados, y aparece en todas esas listas. Cada elección afina la lista de misiones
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
    {id: 4, label: 'Tema'},
    {id: 5, label: 'Misiones'},
    {id: 6, label: 'Campaña'},
    {id: 7, label: 'Base'},
    {id: 8, label: 'Publicar'}
  ];
  // Posición de cada campamento sobre la ruta, en una caja de 1200 × 200.
  var POINTS = [[60, 128], [212, 90], [364, 120], [516, 76], [668, 112], [820, 84], [972, 104], [1140, 48]];
  var BASE_SLOTS = 12;
  var STORAGE_KEY = 'crios-studio-route-v3';

  var current = 1;
  // ciclo: id de ANEP_OFERTA.ciclos; g: {nivelCodigo, grado, tramo};
  // unit: id de unidad curricular o '*'; tema: id de tema del banco o '*'.
  var choice = {ciclo: null, g: null, unit: null, tema: null};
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
      if (saved && typeof saved === 'object') choice = {ciclo: saved.ciclo || null, g: saved.g || null, unit: saved.unit || null, tema: saved.tema || null};
    } catch (error) { /* sin sesión guardada */ }
  }
  function saveChoice(){
    try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(choice)); } catch (error) { /* almacenamiento no disponible */ }
  }

  // ---------- Misiones del banco por tema ----------
  function bank(){ return window.CRIOS_BANCO_MISIONES || null; }
  function subjectName(materia){
    var taxonomy = window.CRIOS_STUDIO_ADAPTER && typeof window.CRIOS_STUDIO_ADAPTER.getTaxonomy === 'function' ? window.CRIOS_STUDIO_ADAPTER.getTaxonomy() : null;
    var subject = taxonomy && taxonomy.materias ? taxonomy.materias[materia] : null;
    return subject ? subject.etiqueta : materia;
  }
  function topicName(materia, tema){ var b = bank(); var t = b ? b.tema(materia, tema) : null; return t ? t.nombre : tema; }
  function placementText(u){
    return subjectName(u.materia) + ' ' + u.grados.map(function(g){ return gradeShort(u.nivel, g); }).join(', ') + ' · ' + topicName(u.materia, u.tema);
  }
  function gradeShort(nivelCodigo, grado){ return nivelCodigo === 'EMS' ? grado + '.º EMS' : grado + '.º'; }

  var catalog = null;
  // Solo las misiones del banco nuevo (las que traen su tarjeta de juego y sus ubicaciones).
  function missions(){
    if (catalog) return catalog;
    var adapter = window.CRIOS_STUDIO_ADAPTER;
    var list = adapter && typeof adapter.getMissions === 'function' ? (adapter.getMissions() || []) : [];
    if (!list.length) return [];
    var taxonomy = adapter && typeof adapter.getTaxonomy === 'function' ? adapter.getTaxonomy() : null;
    var filter = window.CRIOS_MISSION_BANK_FILTER;
    catalog = list.filter(function(mission){ return mission.banco && Array.isArray(mission.banco.ubicaciones); }).map(function(mission){
      var info = null;
      try { info = filter && taxonomy ? filter.describe(mission, taxonomy) : null; } catch (error) { info = null; }
      return {
        mission: mission,
        id: mission.id,
        name: mission.titulo || mission.nombreCorto || mission.id,
        card: mission.banco,
        places: mission.banco.ubicaciones,
        level: info && info.nivel ? info.nivel.label : '',
        min: Number(mission.duracionEstimadaMinutos || mission.duracionMinutos || 0)
      };
    });
    return catalog;
  }

  // Una misión entra en la elección si alguna de sus ubicaciones cumple todo a la vez.
  function placeFits(u, f){
    if (f.ciclo && !f.ciclo.grados.some(function(item){ return item.nivelCodigo === u.nivel && u.grados.indexOf(item.grado) !== -1; })) return false;
    if (f.g && !(u.nivel === f.g.nivelCodigo && u.grados.indexOf(f.g.grado) !== -1)) return false;
    if (f.unit && f.unit.materias.indexOf(u.materia) === -1) return false;
    if (f.tema && u.tema !== f.tema) return false;
    return true;
  }
  function fits(m, f){ return m.places.some(function(u){ return placeFits(u, f); }); }
  function inCiclo(m, ciclo){ return fits(m, {ciclo: ciclo}); }
  function inGrade(m, g){ return fits(m, {g: g}); }

  function filters(upTo){
    return {
      ciclo: upTo >= 1 ? cicloById(choice.ciclo) : null,
      g: upTo >= 2 ? gradeInfo() : null,
      unit: upTo >= 3 && choice.unit && choice.unit !== '*' ? unitById(choice.unit) : null,
      tema: upTo >= 4 && choice.tema && choice.tema !== '*' ? choice.tema : null
    };
  }
  function pool(upTo){
    var f = filters(upTo);
    return missions().filter(function(m){ return fits(m, f); });
  }

  // Ubicaciones de la misión que no son la elegida: "También en ...".
  function otherPlaces(m){
    var f = filters(4);
    return m.places.filter(function(u){ return !placeFits(u, f); });
  }
  function currentPlace(m){
    var f = filters(4);
    return m.places.filter(function(u){ return placeFits(u, f); })[0] || m.places[0];
  }

  // Temas de la asignatura elegida (una unidad curricular puede juntar varias asignaturas).
  function unitTopics(unit){
    var b = bank();
    if (!b || !unit) return [];
    var out = [];
    unit.materias.forEach(function(materia){
      b.temasDe(materia).forEach(function(t){
        if (!out.some(function(x){ return x.id === t.id; })) out.push({id: t.id, nombre: t.nombre, resumen: t.resumen, materia: materia});
      });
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
          choice = {ciclo: ciclo.id, g: null, unit: null, tema: null}; saveChoice(); show(2);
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
            choice.g = {nivelCodigo: g.nivelCodigo, grado: g.grado, tramo: g.tramo}; choice.unit = null; choice.tema = null; saveChoice(); show(3);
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
        choice.unit = '*'; choice.tema = '*'; saveChoice(); show(5);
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
          var subset = byGrade.filter(function(m){ return fits(m, {g: g, unit: unit}); });
          list3.appendChild(row(unit.nombre, '', subset.length, function(){
            choice.unit = unit.id; choice.tema = null; saveChoice();
            show(4);
          }, choice.unit === unit.id));
        });
        c3.appendChild(list3);
      });
    }

    var c4 = $('[data-guide-options="4"]');
    if (c4) {
      c4.innerHTML = '';
      if (!g) { c4.appendChild(make('p', 'studio-guide__empty', 'Primero elegí el grado y la asignatura.')); return; }
      if (choice.unit === '*') {
        c4.appendChild(make('p', 'studio-guide__empty', 'Elegiste mezclar asignaturas: van todas las misiones del grado, de todos los temas.'));
        var go = make('ol', 'studio-guide__list');
        go.appendChild(row('Ver las misiones', gradeName(g.nivelCodigo, g.grado), pool(3).length, function(){ show(5); }, true));
        c4.appendChild(go);
        return;
      }
      var unit = choice.unit ? unitById(choice.unit) : null;
      if (!unit) { c4.appendChild(make('p', 'studio-guide__empty', 'Primero elegí la asignatura.')); return; }
      var byUnit = pool(3);
      var topics = unitTopics(unit);
      var several = unit.materias.filter(function(materia){ return topics.some(function(t){ return t.materia === materia; }); }).length > 1;
      var list4 = make('ol', 'studio-guide__list');
      topics.map(function(t){ return {t: t, count: byUnit.filter(function(m){ return fits(m, {g: g, unit: unit, tema: t.id}); }).length}; })
        .sort(function(a, b){ return (b.count ? 1 : 0) - (a.count ? 1 : 0) || a.t.nombre.localeCompare(b.t.nombre, 'es'); })
        .forEach(function(entry){
          var t = entry.t;
          list4.appendChild(row(t.nombre, (several ? subjectName(t.materia) + ' · ' : '') + t.resumen, entry.count, function(){ pickTopic(t.id); }, choice.tema === t.id));
        });
      if (!topics.length) c4.appendChild(make('p', 'studio-guide__empty', 'Esta asignatura todavía no tiene temas en el banco.'));
      c4.appendChild(list4);
      var all = make('ol', 'studio-guide__list studio-guide__list--all');
      all.appendChild(row('Todos los temas', 'Todas las misiones de ' + unit.nombre + ' para ' + gradeName(g.nivelCodigo, g.grado), byUnit.length, function(){ pickTopic('*'); }, choice.tema === '*'));
      c4.appendChild(all);
    }
  }

  function pickTopic(id){
    var empty = draftMissions().length === 0;
    choice.tema = id; saveChoice();
    // Con la campaña vacía, las misiones del tema ya quedan elegidas.
    if (empty) addMissions(pool(4));
    show(5);
  }

  // ---------- Campamento 5: misiones con su tarjeta de juego y vista previa ----------
  function renderMissions(){
    var box = $('[data-guide-missions]');
    if (!box) return;
    box.innerHTML = '';
    var list = pool(4);
    renderTeacherMissions(box);
    if (!list.length) {
      box.appendChild(make('p', 'studio-guide__empty', 'Todavía no hay misiones para esa elección. Volvé a un campamento anterior para elegir otro tema o grado.'));
    }
    list.forEach(function(m){
      var on = inDraft(m.id);
      var card = make('article', 'studio-guide__mission' + (on ? ' is-on' : ''));
      var icon = make('span', 'studio-guide__mission-icon', m.card.icono || '★');
      icon.setAttribute('aria-hidden', 'true');
      card.appendChild(icon);
      var text = make('div', 'studio-guide__mission-text');
      var head = make('div', 'studio-guide__mission-head');
      head.appendChild(make('h3', 'studio-guide__mission-name', m.name));
      head.appendChild(make('span', 'studio-guide__chip studio-guide__chip--' + m.card.formato, m.card.formatoNombre));
      text.appendChild(head);
      text.appendChild(make('p', 'studio-guide__mission-hook', m.card.gancho));
      var meta = [placementText(currentPlace(m)), m.level, m.min ? m.min + ' min' : ''].filter(Boolean).join(' · ');
      text.appendChild(make('p', 'studio-guide__mission-meta', meta));
      var others = otherPlaces(m);
      if (others.length) text.appendChild(make('p', 'studio-guide__mission-also', 'También en: ' + others.map(placementText).join(' · ')));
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
      var teacher = window.CRIOS_TEACHER_MISSIONS;
      var bancoNuevo = window.CRIOS_BANCO_MISIONES;
      var bankItem = teacher && bancoNuevo ? bancoNuevo.get(m.id) : null;
      if (teacher && bankItem && teacher.formatoDeHandler(bankItem.handlerId)) {
        var adjust = make('button', 'btn studio-btn small secondary', 'Ajustar');
        adjust.type = 'button';
        adjust.title = 'Hacer una copia propia de esta misión y cambiarle lo que quieras';
        adjust.setAttribute('aria-label', 'Ajustar ' + m.name + ': hacer una copia propia');
        adjust.addEventListener('click', function(){ openTeacherEditor(teacher.desdeBanco(bankItem)); });
        actions.appendChild(adjust);
      }
      actions.appendChild(toggle);
      card.appendChild(actions);
      box.appendChild(card);
    });
    var help = $('[data-guide-missions-help]');
    if (help) {
      var unit = choice.unit && choice.unit !== '*' ? unitById(choice.unit) : null;
      var ciclo = cicloById(choice.ciclo);
      var g = gradeInfo();
      var temaNow = choice.tema && choice.tema !== '*' ? unitTopics(unit).filter(function(t){ return t.id === choice.tema; })[0] : null;
      var picked = [ciclo ? ciclo.nombre : '', g ? gradeName(g.nivelCodigo, g.grado) : '', unit ? unit.nombre : '', temaNow ? temaNow.nombre : ''].filter(Boolean);
      help.textContent = plural(list.length, 'misión', 'misiones') + (picked.length ? ' para ' + picked.join(' · ') : ' en el banco') + '. Abrí la vista previa para ver el ejercicio que recibe el estudiante.';
    }
    var toggleBank = $('[data-guide-toggle-bank]');
    var bank = $('#missionBank');
    if (toggleBank && bank) {
      bank.hidden = !bankOpen;
      toggleBank.setAttribute('aria-expanded', bankOpen ? 'true' : 'false');
      toggleBank.textContent = bankOpen ? 'Cerrar el banco anterior' : 'Ver el banco anterior (misiones viejas, con filtros)';
    }
  }

  // ---------- Misiones propias del docente (vacías o ajustadas del banco) ----------
  function openTeacherEditor(modelo){
    var editor = window.CRIOS_TEACHER_MISSION_EDITOR;
    if (!editor || !modelo) return;
    editor.open(modelo, {onSave: function(mision, editing){
      var draft = draftApi(), actions = window.CRIOS_CAMPAIGN_ACTIONS;
      if (editing && draft && typeof draft.reemplazarMision === 'function') draft.reemplazarMision(mision.id, mision);
      else if (actions) actions.agregarMision(mision);
      refreshStudio();
      renderAll();
    }});
  }
  function renderTeacherMissions(box){
    var teacher = window.CRIOS_TEACHER_MISSIONS;
    if (!teacher || !window.CRIOS_TEACHER_MISSION_EDITOR) return;
    var section = make('section', 'studio-guide__own');
    section.appendChild(make('h3', 'studio-guide__own-title', 'Armá tu propia misión'));
    section.appendChild(make('p', 'studio-guide__own-help', 'Elegí un juego y cargale tus preguntas. Queda guardada en esta campaña y la podés volver a usar desde Mis campañas. También podés tocar Ajustar en una misión del banco para partir de ella.'));
    var buttons = make('div', 'studio-guide__own-buttons');
    Object.keys(teacher.FORMATOS).forEach(function(f){
      var info = teacher.FORMATOS[f];
      var b = make('button', 'studio-guide__own-format');
      b.type = 'button';
      b.appendChild(make('span', 'studio-guide__own-icon', info.icono));
      var t = make('span', 'studio-guide__own-text');
      t.appendChild(make('strong', '', info.nombre + ' (vacía)'));
      t.appendChild(make('span', '', info.queEs));
      b.appendChild(t);
      b.addEventListener('click', function(){ openTeacherEditor(teacher.vacia(f)); });
      buttons.appendChild(b);
    });
    section.appendChild(buttons);
    var mine = draftMissions().filter(function(m){ return teacher.esDelDocente(m); });
    if (mine.length) {
      section.appendChild(make('h4', 'studio-guide__own-sub', 'Tus misiones en esta campaña'));
      var ul = make('ul', 'studio-guide__own-list');
      mine.forEach(function(m){
        var li = make('li', 'studio-guide__own-item');
        li.appendChild(make('span', '', (m.banco && m.banco.icono ? m.banco.icono + ' ' : '') + m.titulo + ' · ' + (m.banco ? m.banco.formatoNombre : '')));
        var edit = make('button', 'btn studio-btn small secondary', 'Editar');
        edit.type = 'button';
        edit.addEventListener('click', function(){ openTeacherEditor(teacher.desdeBorrador(m)); });
        var remove = make('button', 'btn studio-btn small danger', 'Quitar');
        remove.type = 'button';
        remove.addEventListener('click', function(){ var a = window.CRIOS_CAMPAIGN_ACTIONS; if (a) a.quitarMision(m.id); refreshStudio(); renderAll(); });
        li.appendChild(edit); li.appendChild(remove);
        ul.appendChild(li);
      });
      section.appendChild(ul);
    }
    box.appendChild(section);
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
    $('[data-preview-meta]', dialog).textContent = [m.card.formatoNombre, m.level, m.min ? m.min + ' min' : ''].filter(Boolean).join(' · ');
    body.innerHTML = '';
    // La tarjeta de juego: quién pide la misión, el gancho y qué se gana.
    var cardBox = make('div', 'studio-preview__card');
    var icon = make('span', 'studio-preview__icon', m.card.icono || '★');
    icon.setAttribute('aria-hidden', 'true');
    cardBox.appendChild(icon);
    var cardText = make('div', 'studio-preview__card-text');
    if (m.card.personaje) cardText.appendChild(make('span', 'studio-preview__who', m.card.personaje.nombre + ', ' + m.card.personaje.rol));
    cardText.appendChild(make('p', 'studio-preview__hook', m.card.gancho));
    if (m.mission.mensajeAria) cardText.appendChild(make('p', 'studio-preview__aria', 'A.R.I.A.: ' + m.mission.mensajeAria));
    cardBox.appendChild(cardText);
    body.appendChild(cardBox);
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
    } else if (content.game && content.game.kind === 'base-sequence') {
      screen.appendChild(make('p', 'studio-preview__note', 'Orden correcto de los pasos (al alumno le aparecen mezclados):'));
      var steps = make('ol', 'studio-preview__options');
      content.game.steps.forEach(function(step){ steps.appendChild(make('li', '', step.text + (step.reveal ? ' · ' + step.reveal : ''))); });
      screen.appendChild(steps);
    } else if (content.game && content.game.kind === 'base-sort') {
      screen.appendChild(make('p', 'studio-preview__note', 'Módulos y lo que va en cada uno (' + content.game.items.length + ' cosas para repartir):'));
      var bins = make('ul', 'studio-preview__colonies');
      content.game.bins.forEach(function(bin){
        var item = make('li');
        item.appendChild(make('strong', '', bin.label + ': '));
        item.appendChild(document.createTextNode(content.game.items.filter(function(it){ return it.bin === bin.key; }).map(function(it){ return it.text; }).join(', ')));
        bins.appendChild(item);
      });
      screen.appendChild(bins);
    } else if (content.game && (content.game.kind === 'base-greenhouse' || content.game.kind === 'base-launcher')) {
      screen.appendChild(make('p', 'studio-preview__note', 'Niveles del juego (' + content.game.levels.length + '):'));
      var levels = make('ol', 'studio-preview__options');
      content.game.levels.forEach(function(n){
        var detail = content.game.kind === 'base-greenhouse'
          ? (n.plans ? 'elegir entre 2 planos de ' + n.area + ' m²' : (n.area === null ? 'el más grande posible' : n.area + ' m²')) + ' · caño ' + n.stock + ' m' + (n.rocks.length ? ' · ' + n.rocks.length + ' piedras' : '')
          : ({hut: 'refugio en x = ' + n.target + ' (b = ' + n.target + ')', drone: 'dron en x = ' + n.target + ' (b = ' + 2 * n.target + ')', both: 'dron en x = ' + n.target + ' y refugio en x = ' + 2 * n.target + ' (b = ' + 2 * n.target + ')'})[n.kind] + ' · ' + n.crates + ' cajas';
        levels.appendChild(make('li', '', n.name + ': ' + detail));
      });
      screen.appendChild(levels);
    } else if (content.game && content.game.kind === 'base-escoba') {
      screen.appendChild(make('p', 'studio-preview__note', 'Objetivo: ' + content.game.goalText + '. Manos del juego (' + content.game.rounds.length + '):'));
      var rounds = make('ol', 'studio-preview__options');
      content.game.rounds.forEach(function(r){ rounds.appendChild(make('li', '', 'Mano: ' + r.hand.text + ' · Mesa: ' + r.table.map(function(c){ return c.text; }).join(', '))); });
      screen.appendChild(rounds);
    } else if (generated.expected !== undefined) {
      var unit = m.mission.unidad || '';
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
    if (m.card.recompensa) {
      var reward = make('p', 'studio-preview__reward');
      reward.appendChild(make('strong', '', 'Recompensa: '));
      reward.appendChild(document.createTextNode(m.card.recompensa));
      body.appendChild(reward);
    }
    var places = make('div', 'studio-preview__places');
    places.appendChild(make('strong', '', 'Aparece en: '));
    var placeList = make('ul');
    m.places.forEach(function(u){ placeList.appendChild(make('li', '', placementText(u))); });
    places.appendChild(placeList);
    body.appendChild(places);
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
    var status = $('[data-step-status="5"]');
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
    var temaNow = unitNow && choice.tema && choice.tema !== '*' ? unitTopics(unitNow).filter(function(t){ return t.id === choice.tema; })[0] : null;
    return [
      {done: Boolean(cicloNow), value: cicloNow ? cicloNow.nombre : ''},
      {done: Boolean(choice.g), value: choice.g ? gradeName(choice.g.nivelCodigo, choice.g.grado) : ''},
      {done: Boolean(choice.unit), value: choice.unit === '*' ? 'Varias' : (unitNow ? unitNow.nombre : '')},
      {done: Boolean(choice.tema), value: choice.tema === '*' ? 'Todos' : (temaNow ? temaNow.nombre : '')},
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
    var match = /^#paso-([1-8])$/.exec(window.location.hash || '');
    return match ? Number(match[1]) : 0;
  }

  // Datos obligatorios: sin misiones no hay campaña, y sin nombre no se puede
  // organizar la base ni publicar.
  function campaignName(){
    var input = $('#campaign-name-input');
    return input && input.value ? input.value.trim() : '';
  }
  function blockedStep(step, from){
    if (step >= 7 && !draftMissions().length) return {step: 5, message: 'Elegí al menos una misión para seguir.'};
    if (step === 6 && from === 5 && !draftMissions().length) return {step: 5, message: 'Elegí al menos una misión para seguir.'};
    if (step >= 7 && !campaignName()) return {step: 6, message: 'Escribí el nombre de la campaña para seguir.', field: '#campaign-name-input'};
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
    var start = stepFromHash() || (draftMissions().length ? 6 : 1);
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
