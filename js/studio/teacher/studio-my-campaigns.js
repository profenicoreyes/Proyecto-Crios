/* CRIOS Studio — Mis campañas: the signed-in teacher's saved campaigns */
(function(){
  'use strict';

  // Saves the Studio draft under the teacher's account and lists it back, so a
  // campaign can be reopened from any computer. The draft id is the item id:
  // saving again updates the same campaign.

  function createMyCampaignsPanel(options){
    var opts = options || {};
    var container = opts.container;
    var session = opts.session;
    var client = opts.client;
    var draft = opts.draft;
    var onDraftLoaded = typeof opts.onDraftLoaded === 'function' ? opts.onDraftLoaded : function(){};
    var confirmImpl = typeof opts.confirm === 'function' ? opts.confirm : function(text){ return window.confirm(text); };
    var doc = opts.document || window.document;
    if (!container || !session || !client || !draft) throw new Error('container, session, client and draft are required.');

    var versions = {};
    var items = [];
    var busy = false;
    var message = '';
    var signedIn = false;

    function el(tag, className, text){
      var node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function button(label, onClick, disabled){
      var node = el('button', 'btn secondary studio-my-campaigns__button', label);
      node.type = 'button';
      node.disabled = Boolean(disabled || busy);
      node.addEventListener('click', onClick);
      return node;
    }

    function formatDate(iso){
      var date = new Date(iso);
      if (isNaN(date.getTime())) return '';
      return date.toLocaleString('es-UY', {day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'});
    }

    function render(){
      container.innerHTML = '';
      container.appendChild(el('h2', '', 'Mis campañas'));
      if (!signedIn) {
        container.appendChild(el('p', 'small', 'Iniciá sesión con Google para guardar tus campañas y abrirlas desde cualquier computadora.'));
        return;
      }
      var actions = el('div', 'studio-my-campaigns__actions');
      actions.appendChild(button('Guardar campaña', save));
      actions.appendChild(button('Nueva campaña', startNew));
      container.appendChild(actions);
      if (message) container.appendChild(el('p', 'small studio-my-campaigns__message', message));
      if (!items.length) {
        container.appendChild(el('p', 'small', busy ? 'Cargando…' : 'Todavía no guardaste campañas.'));
        return;
      }
      var list = el('ul', 'studio-my-campaigns__list');
      var currentId = draft.obtenerCampana().id;
      items.forEach(function(item){
        var row = el('li', 'studio-my-campaigns__item');
        if (item.itemId === currentId) row.classList.add('is-current');
        var text = el('div', 'studio-my-campaigns__text');
        text.appendChild(el('strong', '', item.title));
        text.appendChild(el('span', 'small', (item.itemId === currentId ? 'Abierta · ' : '') + 'Guardada ' + formatDate(item.updatedAt)));
        row.appendChild(text);
        row.appendChild(button('Abrir', function(){ open(item); }));
        row.appendChild(button('Borrar', function(){ remove(item); }));
        list.appendChild(row);
      });
      container.appendChild(list);
    }

    function run(task, successMessage){
      busy = true; render();
      return Promise.resolve().then(task).then(function(){
        if (successMessage) message = successMessage;
      }, function(error){
        message = describe(error);
      }).then(function(){ busy = false; render(); });
    }

    function describe(error){
      var code = error && error.code;
      if (code === 'CONFLICT') return 'Esta campaña se cambió desde otra pestaña o computadora. Abrila de nuevo antes de guardar.';
      if (code === 'AUTH_REQUIRED' || code === 'AUTH_INVALID') return 'Tu sesión venció. Volvé a iniciar sesión.';
      if (code === 'TOO_LARGE') return 'La campaña es demasiado grande para guardarla.';
      if (code === 'TRANSPORT_FAILED') return 'No hay conexión con el servidor. Probá de nuevo en un rato.';
      return 'No se pudo completar. Probá de nuevo.';
    }

    function refreshList(){
      return client.list('campaign').then(function(list){
        items = list;
        list.forEach(function(item){ versions[item.itemId] = item.updatedAt; });
      });
    }

    function save(){
      var current = draft.obtenerCampana();
      var title = (current.nombre || '').trim() || 'Campaña sin nombre';
      return run(function(){
        return client.save('campaign', {itemId: current.id, title: title, data: current, expectedUpdatedAt: versions[current.id]}).then(function(saved){
          versions[saved.itemId] = saved.updatedAt;
          return refreshList();
        });
      }, 'Campaña guardada.');
    }

    function open(item){
      return run(function(){
        return client.get('campaign', item.itemId).then(function(found){
          var loaded = draft.cargarBorrador(found.data);
          if (!loaded || !loaded.ok) throw Object.assign(new Error('invalid'), {code: 'INVALID_DRAFT'});
          versions[found.itemId] = found.updatedAt;
          onDraftLoaded();
        });
      }, 'Abriste "' + item.title + '".');
    }

    function remove(item){
      if (!confirmImpl('¿Borrar "' + item.title + '" de Mis campañas? Lo publicado sigue funcionando.')) return Promise.resolve();
      return run(function(){
        return client.remove('campaign', item.itemId).then(function(){ delete versions[item.itemId]; return refreshList(); });
      }, 'Campaña borrada.');
    }

    function startNew(){
      draft.nuevoBorrador();
      message = 'Nueva campaña en blanco.';
      onDraftLoaded();
      render();
    }

    var unsubscribe = session.onChange(function(state){
      var nowSignedIn = state.status === 'SIGNED_IN';
      if (nowSignedIn === signedIn) return;
      signedIn = nowSignedIn;
      items = []; versions = {}; message = '';
      if (signedIn) run(refreshList); else render();
    });
    render();

    return Object.freeze({
      save: save,
      refresh: function(){ return run(refreshList); },
      destroy: function(){ unsubscribe(); container.innerHTML = ''; }
    });
  }

  window.CRIOS_STUDIO_MY_CAMPAIGNS = Object.freeze({createMyCampaignsPanel: createMyCampaignsPanel});
})();
