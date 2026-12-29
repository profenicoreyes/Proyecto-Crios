/* CRIOS Studio — formulario para armar una misión propia (Ordená, Repartí, La escoba)
 *
 * open(modelo, {onSave}) abre un diálogo con:
 *   1. los datos de la misión (título, referencia curricular, contenido, dificultad, minutos),
 *   2. lo que lee el alumno (consigna, mensaje de A.R.I.A., pista),
 *   3. el editor del juego (pasos, módulos y cosas, o manos de La escoba),
 *   4. la lista de lo que falta, un botón para probar el juego tal como lo ve
 *      el alumno y el botón para guardarla en la campaña.
 * El modelo y la validación están en teacher-missions-model.js.
 */
(function(){
  'use strict';
  var M = function(){ return window.CRIOS_TEACHER_MISSIONS; };

  function make(tag, cls, text){ var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function button(cls, text, onClick){ var b = make('button', 'btn studio-btn ' + (cls || ''), text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
  function field(label, control, help){
    var box = make('label', 'tm-field');
    box.appendChild(make('span', 'tm-label', label));
    box.appendChild(control);
    if (help) box.appendChild(make('span', 'tm-help', help));
    return box;
  }
  function input(value, onInput, attrs){
    var i = make('input', 'tm-input'); i.type = (attrs && attrs.type) || 'text'; i.value = value === undefined || value === null ? '' : value;
    Object.keys(attrs || {}).forEach(function(k){ if (k !== 'type') i.setAttribute(k, attrs[k]); });
    i.addEventListener('input', function(){ onInput(i.value); });
    return i;
  }
  function area(value, onInput, rows, max){
    var t = make('textarea', 'tm-input'); t.rows = rows || 2; t.value = value || ''; if (max) t.maxLength = max;
    t.addEventListener('input', function(){ onInput(t.value); });
    return t;
  }
  function select(options, value, onChange){
    var s = make('select', 'tm-input');
    options.forEach(function(o){ var op = make('option', '', o.texto); op.value = o.id; if (String(o.id) === String(value)) op.selected = true; s.appendChild(op); });
    s.addEventListener('change', function(){ onChange(s.value); });
    return s;
  }

  var dialog = null, model = null, opts = null, problemsBox = null, playBox = null, played = null, timer = 0;

  function ensureDialog(){
    if (dialog) return dialog;
    dialog = make('dialog', 'tm-dialog');
    dialog.setAttribute('aria-labelledby', 'tmTitle');
    dialog.addEventListener('close', function(){ if (played) { played.destroy(); played = null; } });
    document.body.appendChild(dialog);
    return dialog;
  }

  function changed(){ clearTimeout(timer); timer = setTimeout(renderProblems, 250); }
  function set(key){ return function(v){ model[key] = v; changed(); }; }

  function renderProblems(){
    if (!problemsBox) return;
    var res = M().validar(Object.assign({}, model, {id: model.id || 'docente-borrador'}));
    problemsBox.replaceChildren();
    if (res.ok) { problemsBox.className = 'tm-problems is-ok'; problemsBox.appendChild(make('p', '', '✓ Está todo listo. Probala y guardala en la campaña.')); return; }
    problemsBox.className = 'tm-problems';
    problemsBox.appendChild(make('p', 'tm-problems-head', 'Para guardarla falta:'));
    var ul = make('ul');
    res.problemas.slice(0, 8).forEach(function(t){ ul.appendChild(make('li', '', t)); });
    if (res.problemas.length > 8) ul.appendChild(make('li', '', 'y ' + (res.problemas.length - 8) + ' cosas más.'));
    problemsBox.appendChild(ul);
  }

  // ---------- Editores de cada juego ----------
  function rowControls(list, index, min, max, rerender, make1){
    var box = make('div', 'tm-row-tools');
    var up = button('small secondary', '↑', function(){ var t = list[index - 1]; list[index - 1] = list[index]; list[index] = t; rerender(); }); up.disabled = index === 0; up.setAttribute('aria-label', 'Subir');
    var down = button('small secondary', '↓', function(){ var t = list[index + 1]; list[index + 1] = list[index]; list[index] = t; rerender(); }); down.disabled = index === list.length - 1; down.setAttribute('aria-label', 'Bajar');
    var del = button('small danger', 'Quitar', function(){ list.splice(index, 1); rerender(); }); del.disabled = list.length <= min;
    box.appendChild(up); box.appendChild(down); box.appendChild(del);
    return box;
  }
  function editorOrdenar(host, rerender){
    var steps = model.juego.steps;
    host.appendChild(make('p', 'tm-help', 'Escribí los pasos en el orden correcto (de 3 a 8). Al alumno le aparecen mezclados. El "por qué" es lo que lee si pone ese paso en otro lugar.'));
    steps.forEach(function(s, i){
      var row = make('div', 'tm-row');
      row.appendChild(make('span', 'tm-num', String(i + 1)));
      var cols = make('div', 'tm-cols');
      cols.appendChild(field('Paso', input(s.text, function(v){ s.text = v; changed(); }, {maxlength: 80})));
      cols.appendChild(field('Por qué va en este lugar', input(s.why, function(v){ s.why = v; changed(); }, {maxlength: 240})));
      cols.appendChild(field('Dato que aparece al acertar (opcional)', input(s.reveal || '', function(v){ s.reveal = v; changed(); }, {maxlength: 30})));
      row.appendChild(cols);
      row.appendChild(rowControls(steps, i, 3, 8, rerender));
      host.appendChild(row);
    });
    var add = button('small', '+ Agregar paso', function(){ steps.push({text: '', why: ''}); rerender(); });
    add.disabled = steps.length >= 8;
    host.appendChild(add);
  }
  function editorRepartir(host, rerender){
    var j = model.juego;
    host.appendChild(make('p', 'tm-help', 'Primero los módulos (2 o 3) con su regla. Después las cosas para repartir (de 4 a 12), con el módulo donde van y por qué.'));
    host.appendChild(make('h4', 'tm-sub', 'Módulos'));
    j.bins.forEach(function(b, i){
      var row = make('div', 'tm-row');
      var cols = make('div', 'tm-cols');
      cols.appendChild(field('Nombre del módulo', input(b.label, function(v){ b.label = v; changed(); }, {maxlength: 40})));
      cols.appendChild(field('Regla (la ve el alumno)', input(b.rule, function(v){ b.rule = v; changed(); }, {maxlength: 120})));
      row.appendChild(cols);
      var del = button('small danger', 'Quitar', function(){ var key = b.key; j.bins.splice(i, 1); j.items.forEach(function(it){ if (it.bin === key) it.bin = j.bins[0].key; }); rerender(); });
      del.disabled = j.bins.length <= 2;
      row.appendChild(del);
      host.appendChild(row);
    });
    var addBin = button('small', '+ Agregar módulo', function(){
      var n = 1; while (j.bins.some(function(b){ return b.key === 'm' + n; })) n += 1;
      j.bins.push({key: 'm' + n, label: '', rule: ''}); rerender();
    });
    addBin.disabled = j.bins.length >= 3;
    host.appendChild(addBin);
    host.appendChild(make('h4', 'tm-sub', 'Cosas para repartir'));
    var binOptions = j.bins.map(function(b, i){ return {id: b.key, texto: b.label || 'Módulo ' + (i + 1)}; });
    j.items.forEach(function(it, i){
      var row = make('div', 'tm-row');
      row.appendChild(make('span', 'tm-num', String(i + 1)));
      var cols = make('div', 'tm-cols');
      cols.appendChild(field('Cosa', input(it.text, function(v){ it.text = v; changed(); }, {maxlength: 40})));
      cols.appendChild(field('Va en', select(binOptions, it.bin, function(v){ it.bin = v; changed(); })));
      cols.appendChild(field('Por qué va ahí', input(it.why, function(v){ it.why = v; changed(); }, {maxlength: 240})));
      row.appendChild(cols);
      row.appendChild(rowControls(j.items, i, 4, 12, rerender));
      host.appendChild(row);
    });
    var addItem = button('small', '+ Agregar cosa', function(){ j.items.push({text: '', bin: j.bins[0].key, why: ''}); rerender(); });
    addItem.disabled = j.items.length >= 12;
    host.appendChild(addItem);
  }
  function cartaEditor(modo, c, esMano){
    var box = make('div', 'tm-card' + (esMano ? ' is-hand' : ''));
    if (modo === 'numero') {
      box.appendChild(field(esMano ? 'Mano' : 'Carta', input(c.value, function(v){ c.value = v; c.text = v; changed(); }, {maxlength: 12, placeholder: '1/4 o 0,25'})));
    } else if (modo === 'ion') {
      var preview = make('span', 'tm-card-preview', c.symbol ? M().textoIon(c.symbol, Number(c.value)) : '—');
      var upd = function(){ preview.textContent = c.symbol ? M().textoIon(c.symbol, Number(c.value)) : '—'; changed(); };
      box.appendChild(preview);
      box.appendChild(field('Elemento', input(c.symbol, function(v){ c.symbol = v.trim(); upd(); }, {maxlength: 2, placeholder: 'Na', size: 3})));
      var cargas = [-3, -2, -1, 1, 2, 3, 4].map(function(n){ return {id: n, texto: (n > 0 ? '+' : '−') + Math.abs(n)}; });
      box.appendChild(field('Carga', select(cargas, c.value, function(v){ c.value = Number(v); upd(); })));
    } else if (modo === 'vector') {
      var pv = make('span', 'tm-card-preview', M().textoVector(c.value[0], c.value[1]));
      var updv = function(){ pv.textContent = M().textoVector(c.value[0], c.value[1]); changed(); };
      box.appendChild(pv);
      box.appendChild(field('x (N)', input(c.value[0], function(v){ c.value[0] = parseInt(String(v).replace('−', '-'), 10) || 0; updv(); }, {type: 'number', min: -20, max: 20, step: 1})));
      box.appendChild(field('y (N)', input(c.value[1], function(v){ c.value[1] = parseInt(String(v).replace('−', '-'), 10) || 0; updv(); }, {type: 'number', min: -20, max: 20, step: 1})));
    } else {
      if (esMano) box.appendChild(field('Etiqueta', input(c.label || '', function(v){ c.label = v; changed(); }, {maxlength: 24, placeholder: 'ARRANCA QUIETO'})));
      else box.appendChild(field('Tipo', select([{id: 'ec', texto: 'Velocidad'}, {id: 'calor', texto: 'Roce'}], c.kind, function(v){ c.kind = v; changed(); })));
      box.appendChild(field(esMano ? 'Arriba' : 'Texto', input(c.text, function(v){ c.text = v; changed(); }, {maxlength: 24, placeholder: esMano ? 'h = 5 m' : 'v = 8 m/s'})));
      box.appendChild(field('Energía (J)', input(c.value, function(v){ c.value = Number(v); changed(); }, {type: 'number', min: 0, step: 1})));
    }
    return box;
  }
  function editorEscoba(host, rerender){
    var j = model.juego, T = M();
    var modos = Object.keys(T.MODOS_ESCOBA).map(function(k){ return {id: k, texto: T.MODOS_ESCOBA[k].nombre}; });
    var top = make('div', 'tm-cols');
    top.appendChild(field('Tipo de escoba', select(modos, j.mode, function(v){
      if (v === j.mode) return;
      model.juego = T.juegoVacio('escoba', v); rerender();
    }), 'Al cambiar el tipo se vacían las manos.'));
    if (j.mode === 'numero') {
      top.appendChild(field('Objetivo', input(j.target, function(v){ j.target = v; changed(); }, {maxlength: 12, placeholder: '1, 15 o 3/4'})));
    }
    top.appendChild(field('Cómo se muestra el objetivo', input(j.goalText, function(v){ j.goalText = v; changed(); }, {maxlength: 40})));
    host.appendChild(top);
    host.appendChild(make('p', 'tm-help', 'Cada mano tiene la carta del alumno y de 3 a 8 cartas en la mesa. Al menos una combinación tiene que llegar justo: si no, te aviso abajo.'));
    j.rounds.forEach(function(r, i){
      var box = make('div', 'tm-round');
      var head = make('div', 'tm-round-head');
      head.appendChild(make('strong', '', 'Mano ' + (i + 1)));
      var del = button('small danger', 'Quitar mano', function(){ j.rounds.splice(i, 1); rerender(); }); del.disabled = j.rounds.length <= 1;
      head.appendChild(del);
      box.appendChild(head);
      var cards = make('div', 'tm-cards');
      cards.appendChild(cartaEditor(j.mode, r.hand, true));
      r.table.forEach(function(c, k){
        var wrap = make('div', 'tm-card-wrap');
        wrap.appendChild(cartaEditor(j.mode, c, false));
        var x = button('small secondary', '✕', function(){ r.table.splice(k, 1); rerender(); }); x.disabled = r.table.length <= 3; x.setAttribute('aria-label', 'Quitar carta');
        wrap.appendChild(x);
        cards.appendChild(wrap);
      });
      box.appendChild(cards);
      var add = button('small', '+ Carta en la mesa', function(){ r.table.push(T.cartaVacia(j.mode, false)); rerender(); }); add.disabled = r.table.length >= 8;
      box.appendChild(add);
      host.appendChild(box);
    });
    var addRound = button('small', '+ Agregar mano', function(){ j.rounds.push({hand: T.cartaVacia(j.mode, true), table: [0, 1, 2, 3].map(function(){ return T.cartaVacia(j.mode, false); })}); rerender(); });
    addRound.disabled = j.rounds.length >= 5;
    host.appendChild(addRound);
  }


  function numero(value, onInput, min, max){ return input(value, function(v){ onInput(v === '' ? '' : Number(v)); }, {type: 'number', min: min, max: max, step: 1}); }
  function editorNiveles(host, rerender, formato){
    var levels = model.juego.levels, T = M();
    host.appendChild(make('p', 'tm-help', formato === 'invernadero'
      ? 'Cada nivel es un pedido (de 1 a 6). Te aviso si un nivel no se puede resolver con ese caño o esas piedras. Tocá las casillas del terreno para poner o sacar piedras.'
      : 'Cada nivel es una entrega (de 1 a 6). El refugio está en x = b; la cima del vuelo, donde está el dron, en x = b ÷ 2.'));
    levels.forEach(function(n, i){
      var box = make('div', 'tm-round');
      var head = make('div', 'tm-round-head');
      head.appendChild(make('strong', '', 'Nivel ' + (i + 1)));
      head.appendChild(rowControls(levels, i, 1, 6, rerender));
      box.appendChild(head);
      var cols = make('div', 'tm-cols');
      cols.appendChild(field('Nombre del nivel', input(n.name, function(v){ n.name = v; changed(); }, {maxlength: 30})));
      cols.appendChild(field('Qué pide (lo lee el alumno)', input(n.goal, function(v){ n.goal = v; changed(); }, {maxlength: 160})));
      if (formato === 'invernadero') {
        var tipo = n.plans ? 'planos' : (n.area === null ? 'max' : 'area');
        cols.appendChild(field('Tipo de nivel', select([{id: 'area', texto: 'Superficie pedida'}, {id: 'max', texto: 'El más grande posible'}, {id: 'planos', texto: 'Elegir entre 2 planos'}], tipo, function(v){
          delete n.plans;
          if (v === 'max') n.area = null;
          else { if (n.area === null) n.area = 12; if (v === 'planos') n.plans = [{id: 'A', who: 'Tano', r0: 0, c0: 0, r1: 1, c1: 5}, {id: 'B', who: 'Rulo', r0: 3, c0: 8, r1: 5, c1: 11}]; }
          rerender();
        })));
        if (n.area !== null) cols.appendChild(field('Superficie pedida (m²)', numero(n.area, function(v){ n.area = v; changed(); }, 1, 112)));
        cols.appendChild(field('Caño (m)', numero(n.stock, function(v){ n.stock = v; changed(); }, 4, 44)));
      } else {
        cols.appendChild(field('Objetivo', select([{id: 'hut', texto: 'Llegar al refugio'}, {id: 'drone', texto: 'Pasar por el dron (cima)'}, {id: 'both', texto: 'Las dos cosas'}], n.kind, function(v){ n.kind = v; if (v !== 'hut' && n.target > 6) n.target = 5; rerender(); })));
        cols.appendChild(field(n.kind === 'hut' ? 'Refugio en x =' : 'Dron en x =', numero(n.target, function(v){ n.target = v; changed(); }, n.kind === 'hut' ? 2 : 1, n.kind === 'hut' ? 12 : 6), n.kind === 'both' ? 'El refugio queda en el doble.' : ''));
        cols.appendChild(field('Cajas por intento', numero(n.crates, function(v){ n.crates = v; changed(); }, 1, 5)));
      }
      cols.appendChild(field('Qué se aprende al ganar (opcional)', input(n.lesson || '', function(v){ n.lesson = v; changed(); }, {maxlength: 240})));
      box.appendChild(cols);
      if (formato === 'invernadero') {
        if (n.plans) n.plans.forEach(function(pl, k){
          var row = make('div', 'tm-cols');
          row.appendChild(field('Plano ' + pl.id + ': lo dibujó', input(pl.who, function(v){ pl.who = v; changed(); }, {maxlength: 20})));
          [['r0', 'Fila de arriba'], ['c0', 'Columna izquierda'], ['r1', 'Fila de abajo'], ['c1', 'Columna derecha']].forEach(function(f){
            row.appendChild(field(f[1], numero(pl[f[0]] + 1, function(v){ pl[f[0]] = Number(v) - 1; changed(); }, 1, f[0][0] === 'r' ? 8 : 14)));
          });
          box.appendChild(row);
        });
        var grid = make('div', 'tm-rocks'); grid.setAttribute('aria-label', 'Piedras del terreno');
        for (var r = 0; r < 8; r += 1) for (var c = 0; c < 14; c += 1) (function(rr, cc){
          var on = n.rocks.some(function(p){ return p[0] === rr && p[1] === cc; });
          var b = make('button', 'tm-rock' + (on ? ' is-on' : ''), on ? '●' : ''); b.type = 'button';
          b.setAttribute('aria-label', 'Fila ' + (rr + 1) + ', columna ' + (cc + 1) + (on ? ': piedra' : ': libre'));
          b.addEventListener('click', function(){ var i2 = n.rocks.findIndex(function(p){ return p[0] === rr && p[1] === cc; }); if (i2 === -1) n.rocks.push([rr, cc]); else n.rocks.splice(i2, 1); rerender(); });
          grid.appendChild(b);
        })(r, c);
        box.appendChild(field('Piedras (tocá para poner o sacar)', grid));
      }
      host.appendChild(box);
    });
    var add = button('small', '+ Agregar nivel', function(){ levels.push(T.nivelVacio(formato)); rerender(); });
    add.disabled = levels.length >= 6;
    host.appendChild(add);
  }

  // ---------- Diálogo ----------
  function render(){
    var T = M(), f = T.FORMATOS[model.formato];
    var d = ensureDialog();
    var scroll = d.scrollTop;
    if (played) { played.destroy(); played = null; }
    d.replaceChildren();
    var panel = make('div', 'tm-panel');
    var head = make('div', 'tm-head');
    var h = make('h2', 'tm-title', (model.id ? 'Editar misión propia · ' : model.origen ? 'Ajustar misión · ' : 'Misión propia · ') + f.nombre);
    h.id = 'tmTitle';
    head.appendChild(h);
    head.appendChild(button('small secondary', 'Cerrar', function(){ d.close(); }));
    panel.appendChild(head);
    panel.appendChild(make('p', 'tm-help', f.queEs));

    var datos = make('fieldset', 'tm-section');
    datos.appendChild(make('legend', '', '1. La misión'));
    var refs = [{id: '', texto: 'Elegí asignatura y grado…'}].concat(T.referencias().map(function(r){ return {id: r.id, texto: r.texto}; }));
    var cont = [{id: '', texto: model.referencia ? 'Elegí el contenido…' : 'Primero elegí la referencia'}].concat(T.contenidos(model.referencia));
    var grid = make('div', 'tm-cols');
    grid.appendChild(field('Título', input(model.titulo, set('titulo'), {maxlength: 60, placeholder: 'Ej.: El código de la esclusa'})));
    grid.appendChild(field('Referencia curricular', select(refs, model.referencia, function(v){ model.referencia = v; model.contenido = ''; render(); })));
    grid.appendChild(field('Contenido', select(cont, model.contenido, set('contenido'))));
    grid.appendChild(field('Dificultad (1 a 6)', select([1, 2, 3, 4, 5, 6].map(function(n){ return {id: n, texto: String(n)}; }), model.dificultad, function(v){ model.dificultad = Number(v); changed(); })));
    grid.appendChild(field('Minutos', input(model.minutos, function(v){ model.minutos = Number(v); changed(); }, {type: 'number', min: 2, max: 30, step: 1})));
    datos.appendChild(grid);
    panel.appendChild(datos);

    var alumno = make('fieldset', 'tm-section');
    alumno.appendChild(make('legend', '', '2. Lo que lee el alumno'));
    alumno.appendChild(field('Consigna', area(model.consigna, set('consigna'), 3, 600), 'Va arriba, antes de A.R.I.A. Las instrucciones de cómo se juega las agrega el juego.'));
    alumno.appendChild(field('Mensaje de A.R.I.A. (opcional)', input(model.aria, set('aria'), {maxlength: 200, placeholder: 'Si lo dejás vacío, A.R.I.A. usa uno propio'})));
    alumno.appendChild(field('Pista', area(model.pista, set('pista'), 2, 400), 'La ve el alumno solo si pide ayuda.'));
    panel.appendChild(alumno);

    var juego = make('fieldset', 'tm-section');
    juego.appendChild(make('legend', '', '3. El juego'));
    var editor = make('div', 'tm-editor');
    var again = function(){ render(); };
    if (model.formato === 'ordenar') editorOrdenar(editor, again);
    else if (model.formato === 'repartir') editorRepartir(editor, again);
    else if (model.formato === 'escoba') editorEscoba(editor, again);
    else editorNiveles(editor, again, model.formato);
    juego.appendChild(editor);
    panel.appendChild(juego);

    problemsBox = make('div', 'tm-problems');
    problemsBox.setAttribute('role', 'status');
    panel.appendChild(problemsBox);
    playBox = make('div', 'tm-play');
    var actions = make('div', 'tm-actions');
    actions.appendChild(button('secondary', '▶ Probar como alumno', function(){
      var res = T.contenidoDePrueba(model);
      if (!res.ok) { renderProblems(); problemsBox.scrollIntoView({block: 'nearest'}); return; }
      if (played) played.destroy();
      playBox.replaceChildren();
      var stage = make('div', 'tm-stage');
      stage.appendChild(make('p', 'tm-stage-text', res.contenido.text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")));
      var host = make('div', 'tm-stage-game');
      stage.appendChild(host);
      playBox.appendChild(stage);
      played = window.CRIOS_BASE_GAMES.mount(host, res.contenido.game, {onWin: function(){ /* prueba: no guarda nada */ }});
      stage.scrollIntoView({block: 'start', behavior: 'smooth'});
    }));
    actions.appendChild(button('', model.id ? 'Guardar cambios' : 'Guardar en la campaña', function(){
      var res = T.armarMision(model);
      if (!res.ok) { renderProblems(); problemsBox.scrollIntoView({block: 'nearest'}); return; }
      if (opts && typeof opts.onSave === 'function') opts.onSave(res.mision, Boolean(model.id));
      d.close();
    }));
    panel.appendChild(actions);
    panel.appendChild(playBox);
    d.appendChild(panel);
    d.scrollTop = scroll;
    renderProblems();
  }

  function open(modelo, options){
    model = JSON.parse(JSON.stringify(modelo));
    opts = options || {};
    ensureDialog().scrollTop = 0;
    render();
    if (!dialog.open) { if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', ''); }
  }

  window.CRIOS_TEACHER_MISSION_EDITOR = Object.freeze({open: open, current: function(){ return model; }});
})();
