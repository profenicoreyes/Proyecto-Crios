/* CRIOS Studio — editor de la base: módulos y zonas de la campaña */
(function(){
  'use strict';

  // Lets the teacher organize the campaign as a base: each module is played by
  // one group, its missions are split into zones, and a zone opens when the
  // group completes the previous one (or from the start, if the teacher says so).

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
  function missionTitle(mission){
    return String(mission.titulo || mission.nombre || mission.nombreCorto || mission.id);
  }

  // options: {container, draft, editor, catalog, refresh?}
  function createBaseEditor(options){
    var container = options.container;
    var draft = options.draft;
    var editor = options.editor;
    var catalog = options.catalog;
    var refresh = typeof options.refresh === 'function' ? options.refresh : function(){};
    var message = '';
    var error = '';

    function apply(next, note){
      var result = draft.establecerBaseLayout(next);
      if (!result.ok) { error = 'No se pudo guardar la base: ' + (result.detalle || result.motivo); message = ''; render(); return false; }
      error = ''; message = note || '';
      refresh();
      render();
      return true;
    }
    function safely(fn, note){
      return function(){
        try { apply(fn.apply(null, arguments), note); }
        catch (e) { error = String(e && e.message || e); message = ''; render(); }
      };
    }

    function moveSelect(layout, missionId){
      var select = el('select', 'studio-base__move');
      select.setAttribute('aria-label', 'Zona de la misión');
      var here = editor.locate(layout, missionId);
      layout.modules.forEach(function(m){
        var group = el('optgroup');
        group.label = m.title;
        m.zones.forEach(function(z){
          var o = el('option', '', z.title);
          o.value = JSON.stringify({zoneId: z.zoneId});
          if (here && here.zoneId === z.zoneId) o.selected = true;
          group.appendChild(o);
        });
        var newZone = el('option', '', '+ Nueva zona en ' + m.title);
        newZone.value = JSON.stringify({newZoneIn: m.moduleId});
        group.appendChild(newZone);
        select.appendChild(group);
      });
      var unused = editor.unusedCatalogModules(layout, catalog);
      if (unused.length) {
        var more = el('optgroup');
        more.label = 'Nuevo módulo';
        unused.forEach(function(m){
          var o = el('option', '', '+ ' + m.title);
          o.value = JSON.stringify({newModule: m.moduleId});
          more.appendChild(o);
        });
        select.appendChild(more);
      }
      select.addEventListener('change', safely(function(){
        return editor.placeMission(draft.obtenerBaseLayout(), missionId, JSON.parse(select.value), catalog);
      }, 'Misión movida.'));
      return select;
    }

    function render(){
      var layout = draft.obtenerBaseLayout();
      var missions = draft.obtenerMisiones();
      var byId = {};
      missions.forEach(function(m){ byId[String(m.id)] = m; });
      container.innerHTML = '';
      var head = el('div', 'studio-base__head');
      head.appendChild(el('h2', '', 'Base: módulos y zonas'));
      container.appendChild(head);

      if (!layout) {
        container.appendChild(el('p', 'small', 'Organizá la campaña en módulos de la base. En la partida, cada grupo juega un módulo distinto y sus zonas se abren a medida que las completa.'));
        var start = button('Organizar en módulos y zonas', safely(function(){
          return editor.createDefaultLayout(draft.obtenerMisiones(), catalog);
        }, 'Listo: cada misión quedó en un módulo. Mové las misiones para armar zonas.'));
        start.disabled = !missions.length;
        container.appendChild(start);
        if (!missions.length) container.appendChild(el('p', 'small', 'Primero agregá misiones a la campaña.'));
        if (error) container.appendChild(el('p', 'studio-base__error', error));
        return;
      }

      var count = layout.modules.length;
      container.appendChild(el('p', 'small', count === 1
        ? 'La base tiene 1 módulo: alcanza para 1 grupo.'
        : 'La base tiene ' + count + ' módulos: alcanzan para ' + count + ' grupos, cada uno con un módulo distinto.'));
      if (message) container.appendChild(el('p', 'studio-base__message', message));
      if (error) container.appendChild(el('p', 'studio-base__error', error));

      var list = el('div', 'studio-base__modules');
      layout.modules.forEach(function(m, moduleIndex){
        var card = el('article', 'studio-base__module');
        card.dataset.moduleId = m.moduleId;
        var top = el('div', 'studio-base__module-head');
        top.appendChild(el('strong', '', m.title));
        var up = button('↑', safely(function(){ return editor.moveModule(draft.obtenerBaseLayout(), m.moduleId, -1); }), true);
        up.disabled = moduleIndex === 0; up.setAttribute('aria-label', 'Subir ' + m.title);
        var down = button('↓', safely(function(){ return editor.moveModule(draft.obtenerBaseLayout(), m.moduleId, 1); }), true);
        down.disabled = moduleIndex === layout.modules.length - 1; down.setAttribute('aria-label', 'Bajar ' + m.title);
        top.appendChild(up); top.appendChild(down);
        card.appendChild(top);
        m.zones.forEach(function(z, zoneIndex){
          var zone = el('div', 'studio-base__zone');
          var zhead = el('div', 'studio-base__zone-head');
          var title = el('input', 'studio-base__zone-title');
          title.type = 'text'; title.maxLength = 120; title.value = z.title;
          title.setAttribute('aria-label', 'Nombre de la zona');
          title.addEventListener('change', safely(function(){ return editor.editZone(draft.obtenerBaseLayout(), z.zoneId, {title: title.value}); }, 'Zona renombrada.'));
          zhead.appendChild(title);
          if (zoneIndex === 0) {
            zhead.appendChild(el('span', 'studio-base__badge', 'abierta al empezar'));
          } else {
            var label = el('label', 'studio-base__open');
            var box = el('input');
            box.type = 'checkbox';
            box.checked = z.requires.length === 0;
            box.addEventListener('change', safely(function(){ return editor.editZone(draft.obtenerBaseLayout(), z.zoneId, {open: box.checked}); }));
            label.appendChild(box);
            label.appendChild(document.createTextNode(z.requires.length ? ' abierta al empezar (ahora: se abre al completar "' + m.zones[zoneIndex - 1].title + '")' : ' abierta al empezar'));
            zhead.appendChild(label);
          }
          zone.appendChild(zhead);
          var ul = el('ul', 'studio-base__missions');
          z.exerciseIds.forEach(function(id){
            var li = el('li', 'studio-base__mission');
            li.appendChild(el('span', '', byId[id] ? missionTitle(byId[id]) : id));
            li.appendChild(moveSelect(layout, id));
            ul.appendChild(li);
          });
          zone.appendChild(ul);
          card.appendChild(zone);
        });
        list.appendChild(card);
      });
      container.appendChild(list);
      container.appendChild(button('Quitar módulos y zonas', function(){
        apply(null, 'La campaña volvió a ser una lista de misiones.');
      }, true));
    }

    render();
    return {render: render};
  }

  function start(){
    var container = document.getElementById('baseEditor');
    var draft = window.CRIOS_CAMPAIGN_DRAFT;
    var editor = window.CRIOS_STUDIO_BASE_EDITOR_MODEL;
    var catalog = window.CRIOS_BASE_MODULE_CATALOG;
    if (!container || !draft || typeof draft.obtenerBaseLayout !== 'function' || !editor || !catalog) return;
    var view = createBaseEditor({
      container: container, draft: draft, editor: editor, catalog: catalog,
      refresh: function(){ if (window.CRIOS_STUDIO && typeof window.CRIOS_STUDIO.refresh === 'function') window.CRIOS_STUDIO.refresh(); }
    });
    var rendering = false;
    document.addEventListener('crios-studio-rendered', function(){
      if (rendering) return;
      rendering = true;
      try { view.render(); } finally { rendering = false; }
    });
    window.CRIOS_STUDIO_BASE_EDITOR = view;
  }

  window.CRIOS_STUDIO_BASE_EDITOR_UI = Object.freeze({createBaseEditor: createBaseEditor});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
