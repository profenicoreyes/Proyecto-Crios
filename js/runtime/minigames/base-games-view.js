/* CRIOS — vista de los juegos de la base: Ordená y ejecutá, Repartí en la base y La escoba
 *
 * mount(host, game, {onWin, onEvent}) dibuja el juego que indique game.kind
 * (base-sequence, base-sort o base-escoba) y devuelve {engine, destroy}.
 * Arriba van las instrucciones, después A.R.I.A. (que cambia de frase y se
 * mueve mientras habla) y debajo el tablero. Cada error muestra un cartel que
 * explica qué pasó; al terminar se llama onWin(cantidad) con la cantidad de
 * pasos, cosas o rondas, que es la respuesta esperada de la misión.
 *
 * createEngine(game) es la lógica sin DOM, para las pruebas.
 */
(function(root){
  'use strict';
  var L = root.CRIOS_BASE_GAMES_LOGIC;

  // ---------- Motores ----------
  function sequenceEngine(game){
    var state;
    function reset(){ state = {program: [], locked: 0, tries: 0, won: false}; }
    reset();
    return {
      get state(){ return state; },
      pending: function(){ return game.order.filter(function(i){ return state.program.indexOf(i) === -1; }); },
      add: function(i){ if (state.won || state.program.indexOf(i) !== -1 || !game.steps[i]) return false; state.program.push(i); return true; },
      remove: function(pos){ if (state.won || pos < state.locked || pos >= state.program.length) return false; state.program.splice(pos, 1); return true; },
      run: function(){
        if (state.won) return {type: 'ignored'};
        if (state.program.length < game.steps.length) return {type: 'incomplete', missing: game.steps.length - state.program.length};
        state.tries += 1;
        var bad = L.primerPasoMal(state.program);
        if (bad === -1) { state.locked = state.program.length; state.won = true; return {type: 'won'}; }
        var wrong = state.program[bad];
        state.locked = bad;
        state.program = state.program.slice(0, bad);
        return {type: 'wrong', position: bad, step: game.steps[wrong], expected: game.steps[bad]};
      },
      reset: reset
    };
  }
  function sortEngine(game){
    var state;
    function reset(){ state = {placed: {}, locked: {}, tries: 0, won: false}; }
    reset();
    return {
      get state(){ return state; },
      put: function(i, bin){ if (state.won || state.locked[i] || !game.items[i] || !game.bins.some(function(b){ return b.key === bin; })) return false; state.placed[i] = bin; return true; },
      takeBack: function(i){ if (state.won || state.locked[i]) return false; delete state.placed[i]; return true; },
      check: function(){
        if (state.won) return {type: 'ignored'};
        var missing = game.items.length - Object.keys(state.placed).length;
        if (missing) return {type: 'incomplete', missing: missing};
        state.tries += 1;
        var wrong = L.malUbicadas(game, state.placed);
        game.items.forEach(function(_, i){ if (wrong.indexOf(i) === -1) state.locked[i] = true; });
        if (!wrong.length) { state.won = true; return {type: 'won'}; }
        var first = wrong[0];
        var label = function(key){ return game.bins.filter(function(b){ return b.key === key; })[0].label; };
        var result = {type: 'wrong', count: wrong.length, item: game.items[first], putIn: label(state.placed[first]), belongs: label(game.items[first].bin)};
        wrong.forEach(function(i){ delete state.placed[i]; });
        return result;
      },
      reset: reset
    };
  }
  function escobaEngine(game){
    var state;
    function reset(){ state = {round: 0, chosen: [], tries: 0, won: false, done: []}; }
    reset();
    return {
      get state(){ return state; },
      current: function(){ return game.rounds[state.round] || null; },
      toggle: function(i){
        var r = game.rounds[state.round];
        if (state.won || !r || !r.table[i]) return false;
        var at = state.chosen.indexOf(i);
        if (at === -1) state.chosen.push(i); else state.chosen.splice(at, 1);
        state.chosen.sort(function(a, b){ return a - b; });
        return true;
      },
      play: function(){
        if (state.won) return {type: 'ignored'};
        var r = game.rounds[state.round];
        var res = L.evaluarEscoba(game, r, state.chosen);
        if (res.vacio) return {type: 'incomplete', text: res.texto};
        state.tries += 1;
        if (!res.ok) return {type: 'wrong', text: res.texto};
        state.done.push(res.texto);
        state.round += 1; state.chosen = [];
        if (state.round >= game.rounds.length) { state.won = true; return {type: 'won', text: res.texto}; }
        return {type: 'right', text: res.texto};
      },
      reset: reset
    };
  }
  function createEngine(game){
    if (game.kind === 'base-sequence') return sequenceEngine(game);
    if (game.kind === 'base-sort') return sortEngine(game);
    if (game.kind === 'base-escoba') return escobaEngine(game);
    throw new Error('Unknown base game: ' + game.kind);
  }
  function total(game){
    if (game.kind === 'base-sequence') return game.steps.length;
    if (game.kind === 'base-sort') return game.items.length;
    return game.rounds.length;
  }

  // ---------- Frases de A.R.I.A. ----------
  var LINES = {
    'base-sequence': {
      start: ['Los pasos se mezclaron. Tocalos en el orden en que hay que hacerlos y después ejecutá.', 'Armá el programa de abajo hacia la máquina: el primer paso que toques es el primero que corre.', 'Pensá qué tiene que pasar antes de qué. Si te equivocás, la máquina se traba y te digo dónde.'],
      add: ['Va quedando. ¿Cuál sigue?', 'Bien, agregado. Fijate qué necesita estar hecho antes del próximo.', 'Si te arrepentís, tocá un paso del programa y vuelve a la mesa.', 'Un paso más. No hay apuro.'],
      wrong: ['Uy, se trabó. Mirá el cartel: ahí está el motivo.', 'Los pasos de antes quedaron bien y se guardaron. Seguí desde ahí.', 'No pasa nada, así se depura un programa: paso por paso.', 'Leé por qué no iba ahí y probá de nuevo.'],
      incomplete: ['Todavía faltan pasos en el programa.', 'Para ejecutar tienen que estar todos los pasos.'],
      win: ['¡Corrió entero! Módulo recuperado.', '¡Impecable! Todos los pasos en orden.', '¡Listo! La secuencia funcionó de punta a punta.']
    },
    'base-sort': {
      start: ['Hay que repartir todo en los módulos. Elegí una cosa y después tocá su módulo.', 'Cada módulo tiene su regla escrita. Leela antes de mandar algo ahí.', 'Cuando esté todo repartido, cerrá las escotillas y reviso.'],
      put: ['Anotado. ¿Qué sigue?', 'Bien, va para ahí. Si dudás, releé la regla del módulo.', 'Si te equivocaste, tocá la cosa en el módulo y vuelve a la mesa.', 'Seguimos repartiendo.'],
      wrong: ['Algo quedó mal ubicado y volvió a la mesa. Mirá el cartel.', 'Lo que estaba bien quedó trabado en su lugar. Revisá lo que volvió.', 'Casi. Leé por qué no iba ahí y probá otra vez.', 'Las escotillas no cierran si hay algo fuera de lugar.'],
      incomplete: ['Todavía quedan cosas en la mesa.', 'Repartí todo antes de cerrar las escotillas.'],
      win: ['¡Escotillas cerradas! Todo en su módulo.', '¡Perfecto! La base quedó ordenada.', '¡Listo! Cada cosa está donde tiene que estar.']
    },
    'base-escoba': {
      start: ['Tu carta tiene que llegar justo al objetivo juntándola con cartas de la mesa.', 'Elegí una o varias cartas de la mesa y cantá ¡Escoba! cuando creas que llega justo.', 'No te muestro la suma: hacela vos. Si no llega, te digo cuánto falta o cuánto sobra.'],
      toggle: ['Bien, ¿llega justo?', 'Pensalo antes de cantar.', 'Podés sacar una carta tocándola de nuevo.', 'Fijate el objetivo de arriba.'],
      wrong: ['No llegó justo. Mirá el cartel.', 'Casi. El cartel te dice qué falta o qué sobra.', 'Probá cambiando una sola carta.', 'Respirá y hacé la cuenta de nuevo.'],
      right: ['¡Escoba! Vamos con la próxima mano.', '¡Justo! Nueva mano.', '¡Bien ahí! Seguimos.'],
      incomplete: ['Elegí al menos una carta de la mesa.'],
      win: ['¡Todas las manos hechas! Módulo recuperado.', '¡Escoba en todas! Excelente.', '¡Listo! Llegaste justo en todas las rondas.']
    }
  };

  // ---------- DOM ----------
  function el(tag, cls, text){ var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function btn(cls, text, onClick){ var b = el('button', 'btn ' + (cls || ''), text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
  function arrow(v){
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), len = Math.sqrt(v[0] * v[0] + v[1] * v[1]) || 1;
    var ux = v[0] / len, uy = -v[1] / len, x = ux * 16, y = uy * 16, bx = x - ux * 7, by = y - uy * 7;
    s.setAttribute('viewBox', '-20 -20 40 40'); s.setAttribute('class', 'bg-arrow'); s.setAttribute('aria-hidden', 'true');
    var line = document.createElementNS(NS, 'line'), head = document.createElementNS(NS, 'polygon');
    line.setAttribute('x1', String(-x)); line.setAttribute('y1', String(-y)); line.setAttribute('x2', String(bx)); line.setAttribute('y2', String(by));
    head.setAttribute('points', [x, y, bx - uy * 5, by + ux * 5, bx + uy * 5, by - ux * 5].map(function(n){ return n.toFixed(1); }).join(' '));
    s.appendChild(line); s.appendChild(head); return s;
  }

  function mount(container, game, options){
    var opts = options || {};
    var engine = createEngine(game);
    var lines = LINES[game.kind], talk = 0, timer = 0;
    container.replaceChildren();
    var box = el('div', 'bg-game bg-' + game.kind);
    var instructions = el('div', 'bg-instructions', game.instructions || '');
    var aria = el('div', 'bg-aria');
    var face = el('div', 'bg-aria-face', 'A');
    var say = el('div', 'bg-aria-bubble');
    aria.appendChild(face); aria.appendChild(say);
    var board = el('div', 'bg-board');
    var banner = el('div', 'bg-banner'); banner.setAttribute('role', 'status');
    box.appendChild(instructions); box.appendChild(aria); box.appendChild(banner); box.appendChild(board);
    container.appendChild(box);

    function speak(kind){
      var arr = lines[kind] || lines.start;
      say.textContent = arr[talk % arr.length]; talk += 1;
      aria.classList.remove('is-talking'); void aria.offsetWidth; aria.classList.add('is-talking');
      clearTimeout(timer); timer = setTimeout(function(){ aria.classList.remove('is-talking'); }, 1600);
    }
    function show(text, kind){ banner.textContent = text || ''; banner.className = 'bg-banner' + (text ? ' show ' + (kind || '') : ''); }
    function emit(result){ if (typeof opts.onEvent === 'function') opts.onEvent(result, engine.state); }
    function win(){ if (typeof opts.onWin === 'function') opts.onWin(total(game)); }

    // ----- Ordená y ejecutá -----
    function renderSequence(){
      var s = engine.state;
      board.replaceChildren();
      var program = el('ol', 'bg-program');
      for (var p = 0; p < game.steps.length; p += 1) {
        var idx = s.program[p];
        var slot = el('li', 'bg-slot' + (p < s.locked ? ' is-locked' : '') + (idx === undefined ? ' is-empty' : ''));
        slot.appendChild(el('span', 'bg-slot-n', String(p + 1)));
        if (idx !== undefined) {
          var t = el('span', 'bg-slot-text', game.steps[idx].text);
          slot.appendChild(t);
          if (p < s.locked && game.steps[idx].reveal) slot.appendChild(el('span', 'bg-reveal', game.steps[idx].reveal));
          if (p >= s.locked && !s.won) (function(pos){ slot.tabIndex = 0; slot.setAttribute('role', 'button'); slot.title = 'Sacar del programa'; slot.addEventListener('click', function(){ if (engine.remove(pos)) { speak('add'); renderSequence(); } }); })(p);
        }
        program.appendChild(slot);
      }
      var pool = el('div', 'bg-pool');
      engine.pending().forEach(function(i){
        pool.appendChild(btn('secondary bg-card', game.steps[i].text, function(){ if (engine.add(i)) { show(''); speak('add'); renderSequence(); } }));
      });
      board.appendChild(el('div', 'bg-label', 'PROGRAMA'));
      board.appendChild(program);
      if (!s.won) { board.appendChild(el('div', 'bg-label', 'PASOS EN LA MESA · tocalos en orden')); board.appendChild(pool); }
      var run = btn('bg-go', s.won ? 'Ejecutado' : '▶ Ejecutar', function(){
        var r = engine.run(); emit(r);
        if (r.type === 'incomplete') { show('Faltan ' + r.missing + (r.missing === 1 ? ' paso' : ' pasos') + ' en el programa.', 'warn'); speak('incomplete'); }
        if (r.type === 'wrong') { show('Se trabó en el paso ' + (r.position + 1) + ': «' + r.step.text + '» no va ahí. En ese lugar va el paso que cumple esto: ' + r.expected.why, 'bad'); speak('wrong'); }
        if (r.type === 'won') { show('¡La secuencia corrió entera!', 'ok'); speak('win'); win(); }
        renderSequence();
      });
      run.disabled = s.won;
      board.appendChild(run);
    }

    // ----- Repartí en la base -----
    var selected = null;
    function renderSort(){
      var s = engine.state;
      board.replaceChildren();
      var pool = el('div', 'bg-pool');
      game.order.forEach(function(i){
        if (s.placed[i] !== undefined) return;
        var b = btn('secondary bg-card' + (selected === i ? ' is-selected' : ''), game.items[i].text, function(){ selected = selected === i ? null : i; renderSort(); });
        b.setAttribute('aria-pressed', String(selected === i));
        pool.appendChild(b);
      });
      var bins = el('div', 'bg-bins');
      game.bins.forEach(function(bin){
        var mod = el('div', 'bg-bin' + (selected !== null ? ' is-target' : ''));
        var head = btn('bg-bin-head', bin.label, function(){
          if (selected === null) { show('Primero elegí una cosa de la mesa.', 'warn'); return; }
          if (engine.put(selected, bin.key)) { selected = null; show(''); speak('put'); renderSort(); }
        });
        mod.appendChild(head);
        mod.appendChild(el('div', 'bg-bin-rule', bin.rule));
        var list = el('div', 'bg-bin-items');
        game.order.forEach(function(i){
          if (s.placed[i] !== bin.key) return;
          var chip = el('span', 'bg-chip' + (s.locked[i] ? ' is-locked' : ''), game.items[i].text);
          if (!s.locked[i] && !s.won) { chip.tabIndex = 0; chip.setAttribute('role', 'button'); chip.title = 'Devolver a la mesa'; chip.addEventListener('click', function(){ if (engine.takeBack(i)) { speak('put'); renderSort(); } }); }
          list.appendChild(chip);
        });
        mod.appendChild(list);
        bins.appendChild(mod);
      });
      if (!s.won && pool.childNodes.length) { board.appendChild(el('div', 'bg-label', 'EN LA MESA · elegí una y tocá su módulo')); board.appendChild(pool); }
      board.appendChild(bins);
      var check = btn('bg-go', s.won ? 'Escotillas cerradas' : '🔒 Cerrar escotillas', function(){
        var r = engine.check(); emit(r);
        if (r.type === 'incomplete') { show('Quedan ' + r.missing + (r.missing === 1 ? ' cosa' : ' cosas') + ' en la mesa.', 'warn'); speak('incomplete'); }
        if (r.type === 'wrong') { show((r.count === 1 ? 'Una cosa quedó mal ubicada y volvió a la mesa: «' : r.count + ' cosas quedaron mal ubicadas y volvieron a la mesa. Por ejemplo: «') + r.item.text + '» no va en ' + r.putIn + '. ' + r.item.why, 'bad'); speak('wrong'); }
        if (r.type === 'won') { show('¡Todo en su módulo!', 'ok'); speak('win'); win(); }
        renderSort();
      });
      check.disabled = s.won;
      board.appendChild(check);
    }

    // ----- La escoba -----
    function card(c, cls){
      var b = el('span', 'bg-escoba-card ' + (cls || ''));
      var label = c.label || (game.mode === 'energia' && c.kind ? (c.kind === 'ec' ? 'LLEGA ABAJO A' : 'SE PIERDE EN ROCE') : '');
      if (label) b.appendChild(el('span', 'bg-escoba-label', label));
      b.appendChild(el('span', 'bg-escoba-text', c.text));
      if (game.mode === 'vector' && Array.isArray(c.value)) b.appendChild(arrow(c.value));
      return b;
    }
    function renderEscoba(){
      var s = engine.state, r = engine.current();
      board.replaceChildren();
      var goal = el('div', 'bg-goal');
      goal.appendChild(el('span', 'bg-goal-k', 'OBJETIVO'));
      goal.appendChild(el('span', 'bg-goal-v', game.goalText));
      goal.appendChild(el('span', 'bg-goal-r', 'Mano ' + Math.min(s.round + 1, game.rounds.length) + ' de ' + game.rounds.length));
      board.appendChild(goal);
      if (!r) { board.appendChild(el('ul', 'bg-done')); s.done.forEach(function(t){ board.lastChild.appendChild(el('li', '', t)); }); return; }
      board.appendChild(el('div', 'bg-label', game.mode === 'energia' ? 'ARRIBA, EL TRINEO' : 'TU CARTA · siempre entra'));
      board.appendChild(card(r.hand, 'is-hand'));
      board.appendChild(el('div', 'bg-label', game.mode === 'energia' ? 'ABAJO · elegí una velocidad y el calor por roce' : 'LA MESA · elegí las que juntás con tu carta'));
      var table = el('div', 'bg-table');
      r.table.forEach(function(c, i){
        var on = s.chosen.indexOf(i) !== -1;
        var b = el('button', 'bg-escoba-pick' + (on ? ' is-on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
        b.appendChild(card(c));
        b.addEventListener('click', function(){ if (engine.toggle(i)) { speak('toggle'); renderEscoba(); } });
        table.appendChild(b);
      });
      board.appendChild(table);
      board.appendChild(btn('bg-go', '🧹 ¡Escoba!', function(){
        var res = engine.play(); emit(res);
        if (res.type === 'incomplete') { show(res.text, 'warn'); speak('incomplete'); }
        if (res.type === 'wrong') { show(res.text, 'bad'); speak('wrong'); }
        if (res.type === 'right') { show('¡Escoba! ' + res.text, 'ok'); speak('right'); }
        if (res.type === 'won') { show('¡Escoba! ' + res.text, 'ok'); speak('win'); win(); }
        renderEscoba();
      }));
    }

    var render = game.kind === 'base-sequence' ? renderSequence : game.kind === 'base-sort' ? renderSort : renderEscoba;
    speak('start');
    render();
    return {engine: engine, destroy: function(){ clearTimeout(timer); container.replaceChildren(); }};
  }

  root.CRIOS_BASE_GAMES = Object.freeze({mount: mount, createEngine: createEngine, total: total, KINDS: Object.freeze(['base-sequence', 'base-sort', 'base-escoba'])});
})(typeof window !== 'undefined' ? window : this);
