/* CRIOS — vista de los juegos de la base: Ordená y ejecutá, Repartí en la base y La escoba
 *
 * mount(host, game, {onWin, onEvent}) dibuja el juego que indique game.kind
 * (base-sequence, base-sort, base-escoba, base-greenhouse o base-launcher) y devuelve {engine, destroy}.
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

  function greenhouseEngine(game){
    var state;
    function reset(){ state = {level: 0, a: null, b: null, phase: 'aim', tries: 0, won: false, last: null}; }
    reset();
    function nivel(){ return game.levels[state.level]; }
    function rect(){
      var n = nivel();
      if (state.a && state.b) return {r0: Math.min(state.a[0], state.b[0]), r1: Math.max(state.a[0], state.b[0]), c0: Math.min(state.a[1], state.b[1]), c1: Math.max(state.a[1], state.b[1])};
      if (n.plans && state.plan !== undefined && state.plan !== null) { var pl = n.plans[state.plan]; return {r0: pl.r0, r1: pl.r1, c0: pl.c0, c1: pl.c1}; }
      return null;
    }
    return {
      get state(){ return state; }, nivel: nivel, rect: rect,
      tap: function(r, c){
        var n = nivel();
        if (state.won || state.phase === 'levelWin') return {type: 'ignored'};
        if (n.plans) return {type: 'note', text: 'En este nivel no se dibuja: elegí uno de los dos planos.'};
        if ((n.rocks || []).some(function(p){ return p[0] === r && p[1] === c; })) return {type: 'note', text: 'Ahí hay una piedra.'};
        state.phase = 'aim';
        if (!state.a || state.b) { state.a = [r, c]; state.b = null; return {type: 'corner', first: true}; }
        state.b = [r, c]; return {type: 'corner', first: false};
      },
      choosePlan: function(i){ var n = nivel(); if (!n.plans || !n.plans[i] || state.won || state.phase === 'levelWin') return false; state.plan = i; state.phase = 'aim'; return true; },
      clear: function(){ if (state.phase === 'levelWin' || state.won) return; state.a = null; state.b = null; state.plan = null; state.phase = 'aim'; },
      build: function(){
        if (state.won || state.phase === 'levelWin') return {type: 'ignored'};
        var r = rect();
        if (!r) return {type: 'note', text: nivel().plans ? 'Primero elegí un plano.' : (state.a ? 'Falta la esquina opuesta.' : 'Primero marcá el invernadero en el terreno.')};
        var ev = L.evaluarInvernadero(nivel(), r);
        if (ev.aviso) return {type: 'note', text: ev.aviso};
        state.tries += 1; state.last = ev;
        if (!ev.ok) { state.phase = 'done'; return {type: 'wrong', result: ev}; }
        if (state.level >= game.levels.length - 1) { state.won = true; state.phase = 'won'; return {type: 'won', result: ev}; }
        state.phase = 'levelWin'; return {type: 'level', result: ev};
      },
      next: function(){ if (state.phase !== 'levelWin') return false; state.level += 1; state.a = null; state.b = null; state.plan = null; state.phase = 'aim'; state.last = null; return true; },
      reset: reset
    };
  }
  function launcherEngine(game){
    var state;
    function reset(){ state = {level: 0, b: 4, used: 0, ghosts: [], phase: 'aim', tries: 0, won: false, last: null}; }
    reset();
    function nivel(){ return game.levels[state.level]; }
    return {
      get state(){ return state; }, nivel: nivel,
      setB: function(delta){
        if (state.won || state.phase === 'levelWin') return false;
        if (state.phase === 'out') { state.used = 0; state.ghosts = []; }
        state.b = Math.max(L.LANZADOR.bMin, Math.min(L.LANZADOR.bMax, state.b + delta)); state.phase = 'aim'; return true;
      },
      launch: function(){
        if (state.won || state.phase === 'levelWin') return {type: 'ignored'};
        if (state.phase === 'out') { state.used = 0; state.ghosts = []; }
        var n = nivel(), ev = L.evaluarViveres(n, state.b);
        state.tries += 1; state.used += 1; state.last = {b: state.b, result: ev};
        if (ev.ok) {
          if (state.level >= game.levels.length - 1) { state.won = true; state.phase = 'won'; return {type: 'won', b: state.b}; }
          state.phase = 'levelWin'; return {type: 'level', b: state.b};
        }
        state.ghosts.push(state.b);
        if (state.used >= n.crates) { state.phase = 'out'; return {type: 'out', b: state.b, result: ev}; }
        state.phase = 'miss'; return {type: 'wrong', b: state.b, result: ev};
      },
      next: function(){ if (state.phase !== 'levelWin') return false; state.level += 1; state.used = 0; state.ghosts = []; state.phase = 'aim'; state.last = null; return true; },
      reset: reset
    };
  }
  function createEngine(game){
    if (game.kind === 'base-sequence') return sequenceEngine(game);
    if (game.kind === 'base-sort') return sortEngine(game);
    if (game.kind === 'base-escoba') return escobaEngine(game);
    if (game.kind === 'base-greenhouse') return greenhouseEngine(game);
    if (game.kind === 'base-launcher') return launcherEngine(game);
    throw new Error('Unknown base game: ' + game.kind);
  }
  function total(game){
    if (game.kind === 'base-sequence') return game.steps.length;
    if (game.kind === 'base-sort') return game.items.length;
    if (game.kind === 'base-greenhouse' || game.kind === 'base-launcher') return game.levels.length;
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
    },
    'base-greenhouse': {
      start: ['Tocá una casilla del terreno: va a ser una esquina. Después tocá la esquina opuesta.', 'Cada casilla es 1 m por 1 m. Pensá qué largo por qué ancho da la superficie pedida.', 'Dos cuentas: la superficie (largo por ancho) y la vuelta del caño (los cuatro lados).'],
      corner1: ['Ahora tocá la esquina opuesta, en diagonal.', 'Mové el mouse y mirá la sombra: así queda tu invernadero.', 'Falta la esquina de enfrente.'],
      corner2: ['Antes de construir: ¿da la superficie? ¿Alcanza el caño para dar la vuelta?', 'Si no te convence, tocá Borrar y probá otra forma.', 'Sumá los cuatro lados, no solo dos.'],
      planStart: ['Hay dos planos con la misma superficie, pero a uno no le alcanza el caño. Elegí el que se puede construir.', 'Lo que cambia entre los dos planos es el borde. Elegí uno y revisalo.'],
      plan: ['Sumá la vuelta completa de ese plano: ¿alcanza el caño?', 'Los dos tienen la misma superficie. Lo que cambia es el borde.', 'Contá lado por lado antes de construir.'],
      note: ['Ojo: leé el cartel.', 'Probá en otro lugar.'],
      wrong: ['No pasa nada, así se aprende. Leé el cartel y probá otra forma.', 'Casi. El cartel te dice qué cuenta no dio.', 'Probá cambiando el largo y el ancho, sin cambiar la superficie.', 'Los ingenieros también prueban varias veces.'],
      level: ['¡Invernadero en marcha! Leé el cartel y pasá al siguiente nivel.', '¡Bien ahí! La Dra. Sosa ya está plantando.', '¡Funcionó! Hay algo para pensar en el cartel.'],
      win: ['¡Todos los invernaderos funcionando! Módulo recuperado.', '¡Excelente! La base tiene verduras para todo el invierno.', '¡Lo lograste en todos los niveles!']
    },
    'base-launcher': {
      start: ['El número amarillo controla el lanzador. Cambialo con − y + y ¡lanzá!', 'La primera caja es para mirar qué pasa. Cada tiro deja una línea punteada.', 'h(x) = −x² + b·x: vos elegís b.'],
      setB: ['Cuando quieras, ¡lanzá!', 'Un número más grande manda la caja más lejos y más alto.', 'Compará con tu tiro anterior: ¿te faltó o te pasaste?'],
      wrong: ['Mirá el cartel: ahí te cuento qué pasó.', 'Casi. Ajustá el número.', 'Cada tiro errado es un dato: ¿qué relación ves entre el número y dónde cae?', 'Mirá dónde cayó y con qué número la tiraste.'],
      out: ['Se terminaron las cajas, pero te explico el truco. Te llegan cajas nuevas.', 'Leé el truco del cartel y probá de nuevo.'],
      level: ['¡Entrega completa! Leé el cartel y pasá al siguiente nivel.', '¡Justo! Ahí está el truco: leé el cartel.', '¡Bien ahí! El refugio tiene víveres.'],
      win: ['¡Todas las entregas hechas! Módulo recuperado.', '¡Excelente! Llegaron todos los víveres.', '¡Lo lograste en todos los niveles!']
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


    // ----- El invernadero -----
    var hov = null;
    function renderGreenhouse(){
      var s = engine.state, n = engine.nivel(), G = L.GRILLA, r = engine.rect();
      board.replaceChildren();
      var head = el('div', 'bg-goal');
      head.appendChild(el('span', 'bg-goal-k', 'NIVEL ' + (s.level + 1) + ' DE ' + game.levels.length));
      head.appendChild(el('span', 'bg-goal-v bg-goal-name', n.name));
      head.appendChild(el('span', 'bg-goal-r', 'Caño: ' + n.stock + ' m' + (n.area !== null ? ' · Pide: ' + n.area + ' m²' : '')));
      board.appendChild(head);
      board.appendChild(el('p', 'bg-level-goal', n.goal));
      var preview = r;
      if (!preview && s.a && hov && !n.plans) preview = {r0: Math.min(s.a[0], hov[0]), r1: Math.max(s.a[0], hov[0]), c0: Math.min(s.a[1], hov[1]), c1: Math.max(s.a[1], hov[1])};
      var grid = el('div', 'bg-grid'); grid.setAttribute('role', 'grid'); grid.setAttribute('aria-label', 'Terreno de ' + G.ancho + ' por ' + G.alto + ' metros. Cada casilla es 1 m por 1 m');
      var ok = s.phase === 'levelWin' || s.phase === 'won';
      for (var y = 0; y < G.alto; y += 1) for (var x = 0; x < G.ancho; x += 1) (function(row, col){
        var rock = (n.rocks || []).some(function(p){ return p[0] === row && p[1] === col; });
        var inR = preview && row >= preview.r0 && row <= preview.r1 && col >= preview.c0 && col <= preview.c1;
        var first = s.a && !s.b && s.a[0] === row && s.a[1] === col;
        var cell = el('button', 'bg-cell' + (rock ? ' is-rock' : '') + (inR ? (r ? ' is-in' : ' is-shade') : '') + (inR && ok ? ' is-plant' : '') + (first ? ' is-first' : ''), rock ? '●' : (inR && ok ? '♣' : ''));
        cell.type = 'button'; cell.setAttribute('aria-label', 'Fila ' + (row + 1) + ', columna ' + (col + 1) + (rock ? ', piedra' : ''));
        cell.addEventListener('click', function(){ var res = engine.tap(row, col); hov = null; if (res.type === 'note') { show(res.text, 'warn'); speak('note'); } else if (res.type === 'corner') { show(''); speak(res.first ? 'corner1' : 'corner2'); } renderGreenhouse(); });
        cell.addEventListener('mouseenter', function(){ if (s.a && !s.b && !n.plans) { hov = [row, col]; renderGreenhouseShade(); } });
        grid.appendChild(cell);
      })(y, x);
      board.appendChild(grid);
      var dims = r ? (r.c1 - r.c0 + 1) + ' × ' + (r.r1 - r.r0 + 1) + ' m' : (preview ? (preview.c1 - preview.c0 + 1) + ' × ' + (preview.r1 - preview.r0 + 1) + ' m' : '— × —');
      var bar = el('div', 'bg-bar');
      bar.appendChild(el('span', 'bg-dims', 'Tu plano: ' + dims));
      if (n.plans) n.plans.forEach(function(pl, i){
        var b = btn('secondary' + (s.plan === i ? ' is-selected' : ''), 'Plano ' + pl.id + ' · de ' + pl.who, function(){ if (engine.choosePlan(i)) { show(''); speak('plan'); renderGreenhouse(); } });
        bar.appendChild(b);
      });
      else bar.appendChild(btn('secondary', 'Borrar', function(){ engine.clear(); hov = null; show(''); renderGreenhouse(); }));
      if (s.phase === 'levelWin') bar.appendChild(btn('bg-go', 'Siguiente nivel ›', function(){ engine.next(); show(''); speak(engine.nivel().plans ? 'planStart' : 'start'); renderGreenhouse(); }));
      else {
        var go = btn('bg-go', '¡Construir!', function(){
          var res = engine.build(); emit(res);
          if (res.type === 'note') { show(res.text, 'warn'); speak('note'); }
          if (res.type === 'wrong') { show(res.result.titulo + ' ' + res.result.cuenta + '. ' + res.result.texto, 'bad'); speak('wrong'); }
          if (res.type === 'level' || res.type === 'won') {
            var lesson = engine.nivel().lesson ? ' ' + engine.nivel().lesson : '';
            show(res.result.titulo + ' ' + res.result.cuenta + '.' + lesson, 'ok'); speak(res.type === 'won' ? 'win' : 'level');
            if (res.type === 'won') win();
          }
          renderGreenhouse();
        });
        go.disabled = s.won;
        bar.appendChild(go);
      }
      board.appendChild(bar);
    }
    // Solo la sombra al mover el mouse, sin rearmar todo (si no, se pierde el hover).
    function renderGreenhouseShade(){
      var s = engine.state, G = L.GRILLA, cells = board.querySelectorAll('.bg-cell');
      var pv = s.a && hov ? {r0: Math.min(s.a[0], hov[0]), r1: Math.max(s.a[0], hov[0]), c0: Math.min(s.a[1], hov[1]), c1: Math.max(s.a[1], hov[1])} : null;
      Array.prototype.forEach.call(cells, function(cell, i){
        var row = Math.floor(i / G.ancho), col = i % G.ancho;
        cell.classList.toggle('is-shade', Boolean(pv && row >= pv.r0 && row <= pv.r1 && col >= pv.c0 && col <= pv.c1));
      });
      var d = board.querySelector('.bg-dims');
      if (d && pv) d.textContent = 'Tu plano: ' + (pv.c1 - pv.c0 + 1) + ' × ' + (pv.r1 - pv.r0 + 1) + ' m';
    }

    // ----- Víveres a la cumbre -----
    var flying = 0;
    function curvePath(b, upto){
      var pts = [];
      for (var i = 0; i <= 40; i += 1) { var x = upto * i / 40; pts.push(sx(x).toFixed(1) + ' ' + sy(x * (b - x)).toFixed(1)); }
      return 'M ' + pts.join(' L ');
    }
    function sx(x){ return 30 + x * 40; }
    function sy(h){ return 250 - h * 4.6; }
    function svgEl(tag, attrs){ var n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(attrs).forEach(function(k){ n.setAttribute(k, String(attrs[k])); }); return n; }
    function renderLauncher(flyB, progress){
      var s = engine.state, n = engine.nivel();
      board.replaceChildren();
      var head = el('div', 'bg-goal');
      head.appendChild(el('span', 'bg-goal-k', 'NIVEL ' + (s.level + 1) + ' DE ' + game.levels.length));
      head.appendChild(el('span', 'bg-goal-v bg-goal-name', n.name));
      head.appendChild(el('span', 'bg-goal-r', 'Cajas: ' + Math.max(0, n.crates - (s.phase === 'out' ? n.crates : s.used)) + ' de ' + n.crates));
      board.appendChild(head);
      board.appendChild(el('p', 'bg-level-goal', n.goal));
      var svg = svgEl('svg', {viewBox: '0 0 540 280', class: 'bg-sky', role: 'img', 'aria-label': 'Campo de tiro de 0 a 12 metros'});
      svg.appendChild(svgEl('rect', {x: 0, y: 250, width: 540, height: 30, class: 'bg-ground'}));
      [10, 20, 30].forEach(function(h){ svg.appendChild(svgEl('line', {x1: 0, y1: sy(h), x2: 540, y2: sy(h), class: 'bg-hline'})); var ht = svgEl('text', {x: 4, y: sy(h) - 3, class: 'bg-ghost-t bg-hline-t'}); ht.textContent = h + ' m'; svg.appendChild(ht); });
      for (var x = 0; x <= 12; x += 1) { svg.appendChild(svgEl('line', {x1: sx(x), y1: 250, x2: sx(x), y2: 256, class: 'bg-tick'})); var t = svgEl('text', {x: sx(x), y: 272, class: 'bg-tick-t'}); t.textContent = String(x); svg.appendChild(t); }
      var hutX = n.kind === 'hut' ? n.target : (n.kind === 'both' ? 2 * n.target : null);
      if (hutX !== null) { svg.appendChild(svgEl('rect', {x: sx(hutX) - 13, y: 232, width: 26, height: 18, class: 'bg-hut'})); svg.appendChild(svgEl('polygon', {points: (sx(hutX) - 17) + ',232 ' + sx(hutX) + ',218 ' + (sx(hutX) + 17) + ',232', class: 'bg-roof'})); }
      if (n.kind !== 'hut') { var dy = sy(n.target * n.target); svg.appendChild(svgEl('circle', {cx: sx(n.target), cy: dy, r: 14, class: 'bg-drone-ring'})); svg.appendChild(svgEl('rect', {x: sx(n.target) - 10, y: dy - 5, width: 20, height: 10, rx: 3, class: 'bg-drone'})); }
      s.ghosts.forEach(function(g){ svg.appendChild(svgEl('path', {d: curvePath(g, g), class: 'bg-ghost'})); var gt = svgEl('text', {x: sx(Math.min(g, 12.5)), y: 244, class: 'bg-ghost-t'}); gt.textContent = String(g); svg.appendChild(gt); });
      if (flyB !== undefined) {
        var upto = flyB * progress, hx = upto * (flyB - upto);
        svg.appendChild(svgEl('path', {d: curvePath(flyB, upto), class: 'bg-trail'}));
        svg.appendChild(svgEl('rect', {x: sx(upto) - 7, y: sy(hx) - 7, width: 14, height: 14, rx: 2, class: 'bg-crate'}));
      } else if (s.last && (s.phase === 'levelWin' || s.phase === 'won')) svg.appendChild(svgEl('path', {d: curvePath(s.last.b, s.last.b), class: 'bg-trail'}));
      svg.appendChild(svgEl('rect', {x: 14, y: 238, width: 22, height: 12, rx: 3, class: 'bg-cannon'}));
      board.appendChild(svg);
      var bar = el('div', 'bg-bar bg-formula');
      bar.appendChild(el('span', 'bg-formula-t', 'h(x) = −x² +'));
      var busy = flyB !== undefined;
      var dec = btn('secondary', '−', function(){ if (engine.setB(-1)) { show(''); speak('setB'); renderLauncher(); } }); dec.setAttribute('aria-label', 'Bajar el número del lanzador'); dec.disabled = busy || s.won || s.phase === 'levelWin';
      var out = el('output', 'bg-formula-b', String(s.b)); out.setAttribute('aria-label', 'Número del lanzador');
      var inc = btn('secondary', '+', function(){ if (engine.setB(1)) { show(''); speak('setB'); renderLauncher(); } }); inc.setAttribute('aria-label', 'Subir el número del lanzador'); inc.disabled = dec.disabled;
      bar.appendChild(dec); bar.appendChild(out); bar.appendChild(inc); bar.appendChild(el('span', 'bg-formula-t', '· x'));
      if (s.phase === 'levelWin') bar.appendChild(btn('bg-go', 'Siguiente nivel ›', function(){ engine.next(); show(''); speak('start'); renderLauncher(); }));
      else {
        var go = btn('bg-go', '¡Lanzar!', function(){
          if (flying) return;
          var b = s.b, t0 = 0, reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
          function done(){
            flying = 0;
            var res = engine.launch(); emit(res);
            if (res.type === 'wrong') { show(res.result.titulo + '. ' + res.result.texto, 'bad'); speak('wrong'); }
            if (res.type === 'out') { show(res.result.titulo + '. ' + res.result.texto + ' Se terminaron las cajas: ' + L.VIVERES_TRUCO + ' Te llegan cajas nuevas.', 'bad'); speak('out'); }
            if (res.type === 'level' || res.type === 'won') {
              var lesson = engine.nivel().lesson ? ' ' + engine.nivel().lesson : '';
              show('¡Entrega completa! Con b = ' + res.b + ' la caja cae en x = ' + res.b + ' y su cima queda en x = ' + String(res.b / 2).replace('.', ',') + '.' + lesson, 'ok');
              speak(res.type === 'won' ? 'win' : 'level');
              if (res.type === 'won') win();
            }
            renderLauncher();
          }
          if (reduce) { done(); return; }
          function step(now){
            if (!t0) t0 = now;
            var pgr = Math.min(1, (now - t0) / 900);
            renderLauncher(b, pgr);
            if (pgr < 1) flying = requestAnimationFrame(step); else done();
          }
          flying = requestAnimationFrame(step);
        });
        go.disabled = busy || s.won;
        bar.appendChild(go);
      }
      board.appendChild(bar);
    }
    var render = game.kind === 'base-sequence' ? renderSequence : game.kind === 'base-sort' ? renderSort : game.kind === 'base-greenhouse' ? renderGreenhouse : game.kind === 'base-launcher' ? function(){ renderLauncher(); } : renderEscoba;
    speak(game.kind === 'base-greenhouse' && game.levels[0].plans ? 'planStart' : 'start');
    render();
    return {engine: engine, destroy: function(){ clearTimeout(timer); if (flying) cancelAnimationFrame(flying); flying = 0; container.replaceChildren(); }};
  }

  root.CRIOS_BASE_GAMES = Object.freeze({mount: mount, createEngine: createEngine, total: total, KINDS: Object.freeze(['base-sequence', 'base-sort', 'base-escoba', 'base-greenhouse', 'base-launcher'])});
})(typeof window !== 'undefined' ? window : this);
