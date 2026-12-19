/* CRIOS Studio — pasos: muestra un paso a la vez (misiones, campaña, base, publicar)
 * con una sola barra de desplazamiento, la de la página. No cambia los paneles:
 * solo decide cuál se ve, ordena la publicación y resume el avance en la barra de pasos. */
(function(){
  'use strict';

  var STEPS = [1, 2, 3, 4];
  var current = 1;

  function $(selector, root){ return (root || document).querySelector(selector); }
  function $all(selector, root){ return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

  function stepFromHash(){
    var match = /^#paso-([1-4])$/.exec(window.location.hash || '');
    return match ? Number(match[1]) : 0;
  }

  function show(step, options){
    var opts = options || {};
    if (STEPS.indexOf(step) === -1) step = 1;
    current = step;
    $all('.studio-step').forEach(function(section){
      var active = Number(section.getAttribute('data-step')) === step;
      section.hidden = !active;
      section.classList.toggle('is-active', active);
    });
    $all('[data-step-tab]').forEach(function(tab){
      var n = Number(tab.getAttribute('data-step-tab'));
      tab.classList.toggle('is-active', n === step);
      if (n === step) tab.setAttribute('aria-current', 'step');
      else tab.removeAttribute('aria-current');
    });
    if (opts.updateHash !== false && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '#paso-' + step);
    }
    if (opts.scroll !== false) window.scrollTo(0, 0);
    refreshHints();
  }

  function onNavClick(event){
    var link = event.target.closest('[data-step-tab],[data-step-go]');
    if (!link) return;
    var step = Number(link.getAttribute('data-step-tab') || link.getAttribute('data-step-go'));
    if (!step) return;
    event.preventDefault();
    show(step);
  }

  function draftMissions(){
    var draft = window.CRIOS_CAMPAIGN_DRAFT;
    try { return draft && typeof draft.obtenerMisiones === 'function' ? draft.obtenerMisiones() : []; }
    catch (error) { return []; }
  }

  function plural(n, one, many){ return n + ' ' + (n === 1 ? one : many); }

  function setText(node, text){ if (node && node.textContent !== text) node.textContent = text; }

  function refreshHints(){
    var missions = draftMissions();
    var count = missions.length;

    setText($('[data-step-hint="1"]'), count ? plural(count, 'elegida', 'elegidas') : 'Ninguna elegida');
    var status = $('[data-step-status="1"]');
    if (status) {
      var names = missions.map(function(m){ return m.nombreCorto || m.titulo || m.id; });
      setText(status, count ? plural(count, 'misión elegida', 'misiones elegidas') + ': ' + names.join(', ') : 'Todavía no elegiste misiones.');
    }

    var nameInput = $('#campaign-name-input');
    var name = nameInput && nameInput.value ? nameInput.value.trim() : '';
    setText($('[data-step-hint="2"]'), name || 'Sin nombre');

    var organized = Boolean($('#baseEditor .studio-base__module'));
    setText($('[data-step-hint="3"]'), organized ? 'Organizada' : 'Opcional');

    var launch = $('#studioRuntimeLaunchLink');
    var published = Boolean(launch && !launch.hidden);
    setText($('[data-step-hint="4"]'), published ? 'Publicada' : 'Sin publicar');

    $all('[data-step-tab]').forEach(function(tab){
      var n = Number(tab.getAttribute('data-step-tab'));
      var done = (n === 1 && count > 0) || (n === 2 && count > 0 && Boolean(name)) || (n === 3 && organized) || (n === 4 && published);
      tab.classList.toggle('is-done', done);
    });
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
    var summary = document.createElement('summary');
    summary.textContent = 'Detalles técnicos de la publicación';
    details.appendChild(summary);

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
    if (!$('.studio-steps')) return;
    document.addEventListener('click', onNavClick);
    window.addEventListener('hashchange', function(){
      var step = stepFromHash();
      if (step && step !== current) show(step, {updateHash: false});
    });
    document.addEventListener('input', refreshHints);
    document.addEventListener('click', function(){ window.setTimeout(refreshHints, 0); });
    show(stepFromHash() || 1, {updateHash: false});

    if (!organizePublicationPanel()) {
      var observer = new MutationObserver(function(){
        if (organizePublicationPanel()) observer.disconnect();
      });
      observer.observe($('#campaignSummary') || document.body, {childList: true, subtree: true});
    }
    // Las misiones se agregan desde varios lugares (banco, Mis campañas, base):
    // un repaso liviano mantiene al día los textos de la barra de pasos.
    window.setInterval(refreshHints, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
