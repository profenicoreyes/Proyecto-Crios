/* CRIOS — minijuego "Pingüinos a la colonia" (vista en el celular)
 *
 * mount(contenedor, juego, opciones) arma la fila de hielo, los botones de las
 * colonias y los comodines. Los pingüinos cruzan de derecha a izquierda; el
 * estudiante toca (o aprieta 1-4) la colonia de cada uno antes de que se pase.
 *  - Acierto: el pingüino entra a su colonia y la fila acelera un poco.
 *  - Error o pingüino que se pasa: cuenta un error y el pingüino vuelve a la fila.
 *  - Comodines: Témpano (frena la fila unos segundos) y Brújula (marca la
 *    colonia del pingüino actual). Cada 4 aciertos seguidos se gana un témpano.
 * Al ubicar a todos se llama a opciones.onWin(cantidad).
 */
(function(root){
  'use strict';

  var FREEZE_MS = 5000;
  var STREAK_FOR_FREEZE = 4;
  var MIN_SPEED_FACTOR = 0.6;

  function el(tag, className, text){
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function createState(game){
    return {
      queue: game.penguins.map(function(_, i){ return i; }),
      placed: 0,
      mistakes: 0,
      streak: 0,
      freezes: 1,
      compasses: 1,
      speed: 1,
      progress: 0,
      frozenUntil: 0,
      compassOn: false,
      over: false,
      won: false,
      perColony: {}
    };
  }

  // Lógica pura (sin DOM), para poder probarla.
  function createEngine(game){
    var state = createState(game);
    function current(){ return state.queue.length ? game.penguins[state.queue[0]] : null; }
    function requeue(){ state.queue.push(state.queue.shift()); state.progress = 0; state.compassOn = false; }
    function fail(reason){
      state.mistakes += 1; state.streak = 0;
      if (state.mistakes > game.mistakesAllowed) { state.over = true; return {type: 'lost', reason: reason}; }
      requeue();
      return {type: reason};
    }
    function choose(colonyKey){
      if (state.over || state.won || !current()) return {type: 'ignored'};
      if (current().colony !== colonyKey) return fail('wrong');
      state.perColony[colonyKey] = (state.perColony[colonyKey] || 0) + 1;
      state.queue.shift(); state.placed += 1; state.streak += 1; state.progress = 0; state.compassOn = false;
      state.speed = Math.max(MIN_SPEED_FACTOR, state.speed * 0.96);
      var earned = false;
      if (state.streak % STREAK_FOR_FREEZE === 0) { state.freezes += 1; earned = true; }
      if (!state.queue.length) { state.won = true; return {type: 'won', earnedFreeze: earned}; }
      return {type: 'right', earnedFreeze: earned};
    }
    function tick(deltaMs, now){
      if (state.over || state.won || !current()) return null;
      if (now < state.frozenUntil) return null;
      state.progress += deltaMs / (game.laneSeconds * 1000 * state.speed);
      if (state.progress >= 1) return fail('missed');
      return null;
    }
    function useFreeze(now){
      if (state.freezes < 1 || state.over || state.won || now < state.frozenUntil) return false;
      state.freezes -= 1; state.frozenUntil = now + FREEZE_MS; return true;
    }
    function useCompass(){
      if (state.compasses < 1 || state.over || state.won || state.compassOn) return false;
      state.compasses -= 1; state.compassOn = true; return true;
    }
    function reset(){ state = createState(game); }
    return {
      get state(){ return state; },
      current: current, choose: choose, tick: tick, useFreeze: useFreeze, useCompass: useCompass, reset: reset
    };
  }

  function mount(container, game, options){
    var opts = options || {};
    var engine = createEngine(game);
    var raf = 0, last = 0, destroyed = false;
    container.replaceChildren();
    var box = el('div', 'pc-game');
    var status = el('div', 'pc-status');
    var lane = el('div', 'pc-lane');
    var penguin = el('div', 'pc-penguin');
    var body = el('span', 'pc-penguin-body', '🐧');
    var bubble = el('span', 'pc-bubble');
    penguin.appendChild(bubble); penguin.appendChild(body);
    lane.appendChild(penguin);
    var colonies = el('div', 'pc-colonies');
    var buttons = {};
    game.colonies.forEach(function(colony, index){
      var b = el('button', 'btn secondary pc-colony');
      b.type = 'button';
      b.dataset.colony = colony.key;
      b.appendChild(el('span', 'pc-colony-key', String(index + 1)));
      b.appendChild(el('span', 'pc-colony-label', colony.label));
      b.appendChild(el('span', 'pc-colony-count', '0'));
      b.addEventListener('click', function(){ pick(colony.key); });
      buttons[colony.key] = b;
      colonies.appendChild(b);
    });
    var tools = el('div', 'pc-tools');
    var freezeBtn = el('button', 'btn secondary pc-tool'); freezeBtn.type = 'button';
    var compassBtn = el('button', 'btn secondary pc-tool'); compassBtn.type = 'button';
    freezeBtn.addEventListener('click', function(){ if (engine.useFreeze(performance.now())) flash('Témpano: la fila se frenó.', 'ok'); render(); });
    compassBtn.addEventListener('click', function(){ if (engine.useCompass()) flash('Brújula: te marco la colonia.', 'ok'); render(); });
    tools.appendChild(freezeBtn); tools.appendChild(compassBtn);
    var message = el('div', 'pc-message');
    var retry = el('button', 'btn pc-retry', 'Reintentar'); retry.type = 'button'; retry.hidden = true;
    retry.addEventListener('click', function(){ engine.reset(); retry.hidden = true; message.textContent = ''; message.className = 'pc-message'; last = 0; render(); loop(); });
    box.appendChild(status); box.appendChild(lane); box.appendChild(colonies); box.appendChild(tools); box.appendChild(message); box.appendChild(retry);
    container.appendChild(box);

    function flash(text, kind){ message.textContent = text; message.className = 'pc-message show ' + (kind || ''); }
    function render(){
      var s = engine.state, now = performance.now();
      status.textContent = 'En la colonia: ' + s.placed + '/' + game.penguins.length + ' · Errores: ' + s.mistakes + '/' + game.mistakesAllowed;
      var cur = engine.current();
      penguin.hidden = !cur || s.over || s.won;
      if (cur) bubble.textContent = cur.text;
      penguin.style.left = (90 - Math.min(1, s.progress) * 80) + '%';
      penguin.classList.toggle('pc-frozen', now < s.frozenUntil);
      lane.classList.toggle('pc-lane-frozen', now < s.frozenUntil);
      freezeBtn.textContent = '🧊 Témpano (' + s.freezes + ')';
      freezeBtn.disabled = s.freezes < 1 || s.over || s.won;
      compassBtn.textContent = '🧭 Brújula (' + s.compasses + ')';
      compassBtn.disabled = s.compasses < 1 || s.over || s.won || s.compassOn;
      Object.keys(buttons).forEach(function(key){
        buttons[key].classList.toggle('pc-hint', Boolean(s.compassOn && cur && cur.colony === key));
        buttons[key].querySelector('.pc-colony-count').textContent = String(s.perColony[key] || 0);
        buttons[key].disabled = s.over || s.won;
      });
    }
    function handle(result){
      if (!result) return;
      if (result.type === 'right') flash(result.earnedFreeze ? '¡Bien! Ganaste un témpano.' : '¡Bien!', 'ok');
      if (result.type === 'wrong') flash('Esa no es su colonia. Vuelve a la fila.', 'bad');
      if (result.type === 'missed') flash('Se te pasó. Vuelve a la fila.', 'bad');
      if (result.type === 'lost') { flash('La fila se dispersó. Pedile ayuda a A.R.I.A. y probá otra vez.', 'bad'); retry.hidden = false; }
      if (result.type === 'won') { flash('¡Todos en su colonia!', 'ok'); if (typeof opts.onWin === 'function') opts.onWin(game.penguins.length); }
      if (typeof opts.onEvent === 'function') opts.onEvent(result, engine.state);
    }
    function pick(key){ handle(engine.choose(key)); render(); }
    function visible(){ return container.isConnected && container.offsetParent !== null; }
    function loop(){
      if (destroyed) return;
      raf = requestAnimationFrame(function(now){
        if (destroyed) return;
        var delta = last ? Math.min(100, now - last) : 0; last = now;
        if (visible()) handle(engine.tick(delta, now)); else last = 0;
        render();
        if (!engine.state.over && !engine.state.won) loop();
      });
    }
    function onKey(event){
      if (!visible()) return;
      var index = Number(event.key) - 1;
      if (Number.isInteger(index) && game.colonies[index]) { event.preventDefault(); pick(game.colonies[index].key); }
    }
    document.addEventListener('keydown', onKey);
    render(); loop();
    return {
      engine: engine,
      destroy: function(){ destroyed = true; cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); }
    };
  }

  root.CRIOS_PENGUIN_COLONIES = Object.freeze({mount: mount, createEngine: createEngine, FREEZE_MS: FREEZE_MS, STREAK_FOR_FREEZE: STREAK_FOR_FREEZE});
})(typeof window !== 'undefined' ? window : this);
