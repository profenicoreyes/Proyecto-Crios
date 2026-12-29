/* CRIOS — lógica de los juegos de la base que sirven para cualquier asignatura
 *
 * Tres formatos, sin DOM, para que el handler, el registro del juego, la vista y
 * las pruebas usen exactamente las mismas reglas:
 *   ordenar  → "Ordená y ejecutá": tarjetas que se ponen en orden; la máquina
 *              se traba en el primer paso fuera de lugar y explica por qué.
 *   repartir → "Repartí en la base": cosas que van a módulos con su regla; al
 *              cerrar las escotillas se explica la primera mal ubicada.
 *   escoba   → "La escoba": la carta de la mano más cartas de la mesa tienen que
 *              llegar justo al objetivo. Modos: numero (enteros, fracciones o
 *              decimales con coma), ion (cargas que suman 0 y forman un
 *              compuesto binario), vector (componentes que suman (0; 0)) y
 *              energia (velocidad abajo + calor por roce = energía arriba).
 *   invernadero → "El invernadero": en una cuadrícula de 1 m se marca un
 *              rectángulo que tenga la superficie pedida y cuyo borde alcance
 *              con el caño disponible (o el más grande posible con ese caño).
 *   viveres  → "Víveres a la cumbre": h(x) = −x² + b·x; el alumno elige b para
 *              que la caja caiga en el refugio (x = b), pase por el dron en la
 *              cima (x = b/2) o las dos cosas.
 *
 * validar(formato, juego) devuelve la lista de problemas (vacía si está bien):
 * la usan el handler y el formulario del docente, así que los mensajes están en
 * castellano. Cada ronda de La escoba se valida buscando al menos una escoba.
 */
(function(root){
  'use strict';

  var FORMATOS = Object.freeze({ordenar: 'minijuego-ordenar', repartir: 'minijuego-repartir', escoba: 'minijuego-escoba', invernadero: 'minijuego-invernadero', viveres: 'minijuego-viveres'});
  var KIND = Object.freeze({ordenar: 'base-sequence', repartir: 'base-sort', escoba: 'base-escoba', invernadero: 'base-greenhouse', viveres: 'base-launcher'});
  var MODOS = Object.freeze(['numero', 'ion', 'vector', 'energia']);
  var LIMITES = Object.freeze({texto: 80, porque: 240, pasosMin: 3, pasosMax: 8, modulosMin: 2, modulosMax: 3, cosasMin: 4, cosasMax: 12,
    rondasMin: 1, rondasMax: 5, mesaMin: 3, mesaMax: 8});

  function texto(v, max){ return typeof v === 'string' && v.trim() !== '' && v.length <= (max || LIMITES.texto) && !/[<>{}]/.test(v); }
  function esObjeto(v){ return Boolean(v) && typeof v === 'object' && !Array.isArray(v); }
  function claves(obj, permitidas, requeridas){
    if (!esObjeto(obj)) return false;
    var ks = Object.keys(obj);
    return ks.every(function(k){ return permitidas.indexOf(k) !== -1; }) && (requeridas || permitidas).every(function(k){ return ks.indexOf(k) !== -1; });
  }

  // ---------- Números racionales (para el modo numero) ----------
  function mcd(a, b){ a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function frac(n, d){ d = d === undefined ? 1 : d; if (d < 0) { n = -n; d = -d; } var g = mcd(n, d); return [n / g, d / g]; }
  function sumar(a, b){ return frac(a[0] * b[1] + b[0] * a[1], a[1] * b[1]); }
  // "3", "-2", "1/4", "0,25", "0.125" → [num, den]; cualquier otra cosa → null.
  function leerNumero(valor){
    var s = String(valor === undefined || valor === null ? '' : valor).trim().replace('−', '-');
    var m = /^(-?\d{1,6})\s*\/\s*(\d{1,6})$/.exec(s);
    if (m) return Number(m[2]) === 0 ? null : frac(Number(m[1]), Number(m[2]));
    m = /^(-?)(\d{1,6})(?:[.,](\d{1,4}))?$/.exec(s);
    if (!m) return null;
    var dec = m[3] || '', den = Math.pow(10, dec.length), num = Number(m[2]) * den + (dec ? Number(dec) : 0);
    return frac(m[1] ? -num : num, den);
  }
  function verFraccion(r){ var x = frac(r[0], r[1]); var t = x[1] === 1 ? String(x[0]) : x[0] + '/' + x[1]; return t.replace('-', '−'); }

  var SUB = '₀₁₂₃₄₅₆₇₈₉';
  function subindice(n){ return n === 1 ? '' : String(n).split('').map(function(c){ return SUB[Number(c)]; }).join(''); }

  // ---------- Validación ----------
  function validarOrdenar(j, p){
    if (!claves(j, ['steps'])) { p.push('El juego tiene que traer solo la lista de pasos.'); return; }
    if (!Array.isArray(j.steps) || j.steps.length < LIMITES.pasosMin || j.steps.length > LIMITES.pasosMax) { p.push('Tiene que haber entre ' + LIMITES.pasosMin + ' y ' + LIMITES.pasosMax + ' pasos.'); return; }
    var vistos = {};
    j.steps.forEach(function(s, i){
      var n = 'Paso ' + (i + 1);
      if (!claves(s, ['text', 'why', 'reveal'], ['text', 'why'])) { p.push(n + ': tiene datos de más o de menos.'); return; }
      if (!texto(s.text)) p.push(n + ': escribí el texto de la tarjeta (hasta ' + LIMITES.texto + ' caracteres, sin < > { }).');
      if (!texto(s.why, LIMITES.porque)) p.push(n + ': escribí por qué va en ese lugar; es lo que lee el alumno si se equivoca.');
      if (s.reveal !== undefined && !texto(s.reveal, 30)) p.push(n + ': el dato que se revela al acertar es inválido.');
      var k = texto(s.text) ? s.text.trim().toLowerCase() : '';
      if (k && vistos[k]) p.push(n + ': repite el texto de otra tarjeta; así no se pueden distinguir.');
      vistos[k] = true;
    });
  }
  function validarRepartir(j, p){
    if (!claves(j, ['bins', 'items'])) { p.push('El juego tiene que traer los módulos y las cosas para repartir.'); return; }
    var keys = [];
    if (!Array.isArray(j.bins) || j.bins.length < LIMITES.modulosMin || j.bins.length > LIMITES.modulosMax) p.push('Tiene que haber entre ' + LIMITES.modulosMin + ' y ' + LIMITES.modulosMax + ' módulos.');
    else j.bins.forEach(function(b, i){
      var n = 'Módulo ' + (i + 1);
      if (!claves(b, ['key', 'label', 'rule']) || !/^[a-z][a-z0-9-]{0,30}$/.test(b.key || '') || keys.indexOf(b.key) !== -1) { p.push(n + ': le falta un identificador propio.'); return; }
      keys.push(b.key);
      if (!texto(b.label, 40)) p.push(n + ': escribí el nombre del módulo (hasta 40 caracteres).');
      if (!texto(b.rule, 120)) p.push(n + ': escribí la regla del módulo (hasta 120 caracteres).');
    });
    if (!Array.isArray(j.items) || j.items.length < LIMITES.cosasMin || j.items.length > LIMITES.cosasMax) { p.push('Tiene que haber entre ' + LIMITES.cosasMin + ' y ' + LIMITES.cosasMax + ' cosas para repartir.'); return; }
    var vistos = {};
    j.items.forEach(function(it, i){
      var n = 'Cosa ' + (i + 1);
      if (!claves(it, ['text', 'bin', 'why'])) { p.push(n + ': tiene datos de más o de menos.'); return; }
      if (!texto(it.text, 40)) p.push(n + ': escribí su nombre (hasta 40 caracteres).');
      if (keys.indexOf(it.bin) === -1) p.push(n + ': elegí a qué módulo va.');
      if (!texto(it.why, LIMITES.porque)) p.push(n + ': escribí por qué va en ese módulo; es lo que lee el alumno si se equivoca.');
      var k = texto(it.text, 40) ? it.text.trim().toLowerCase() : '';
      if (k && vistos[k]) p.push(n + ': repite el nombre de otra cosa.');
      vistos[k] = true;
    });
    keys.forEach(function(k, i){ if (!j.items.some(function(it){ return it.bin === k; })) p.push('Módulo ' + (i + 1) + ': ninguna cosa va ahí; cada módulo necesita al menos una.'); });
  }

  // Lee el valor de una carta según el modo; null si no se puede.
  function valorCarta(modo, c, esMano){
    if (modo === 'numero') return leerNumero(c.value);
    if (modo === 'ion') return Number.isInteger(c.value) && c.value !== 0 && Math.abs(c.value) <= 4 && /^[A-Z][a-z]?$/.test(c.symbol || '') ? c.value : null;
    if (modo === 'vector') return Array.isArray(c.value) && c.value.length === 2 && c.value.every(function(n){ return Number.isInteger(n) && Math.abs(n) <= 20; }) ? c.value : null;
    if (modo === 'energia') {
      if (!Number.isFinite(c.value) || c.value < 0 || c.value > 100000) return null;
      if (esMano) return c.value;
      return c.kind === 'ec' || c.kind === 'calor' ? c.value : null;
    }
    return null;
  }
  function clavesCarta(modo, esMano){
    if (modo === 'ion') return [['text', 'value', 'symbol'], ['text', 'value', 'symbol']];
    if (modo === 'energia' && !esMano) return [['text', 'value', 'kind'], ['text', 'value', 'kind']];
    if (modo === 'energia') return [['text', 'value', 'label'], ['text', 'value']];
    return [['text', 'value'], ['text', 'value']];
  }

  function validarEscoba(j, p){
    if (!claves(j, ['mode', 'target', 'goalText', 'rounds'])) { p.push('El juego tiene que traer el modo, el objetivo y las rondas.'); return; }
    if (MODOS.indexOf(j.mode) === -1) { p.push('El modo de La escoba es inválido.'); return; }
    if (!texto(j.goalText, 40)) p.push('Escribí cómo se muestra el objetivo (hasta 40 caracteres).');
    var objetivoOk = j.mode === 'numero' ? Boolean(leerNumero(j.target)) : j.target === '0';
    if (!objetivoOk) p.push(j.mode === 'numero' ? 'El objetivo tiene que ser un número: entero, fracción (3/4) o decimal con coma (0,5).' : 'En este modo el objetivo es 0.');
    if (!Array.isArray(j.rounds) || j.rounds.length < LIMITES.rondasMin || j.rounds.length > LIMITES.rondasMax) { p.push('Tiene que haber entre ' + LIMITES.rondasMin + ' y ' + LIMITES.rondasMax + ' rondas.'); return; }
    j.rounds.forEach(function(r, i){
      var n = 'Ronda ' + (i + 1);
      if (!claves(r, ['hand', 'table'])) { p.push(n + ': tiene que traer la carta de la mano y las de la mesa.'); return; }
      var ok = true;
      [r.hand].concat(Array.isArray(r.table) ? r.table : []).forEach(function(c, k){
        var esMano = k === 0, ck = clavesCarta(j.mode, esMano), nombre = esMano ? n + ', carta de la mano' : n + ', carta ' + k + ' de la mesa';
        if (!claves(c, ck[0], ck[1]) || !texto(c.text, 24)) { p.push(nombre + ': escribí lo que dice la carta (hasta 24 caracteres).'); ok = false; return; }
        if (valorCarta(j.mode, c, esMano) === null) { p.push(nombre + ': su valor es inválido.'); ok = false; }
        if (c.label !== undefined && !texto(c.label, 24)) { p.push(nombre + ': la etiqueta es inválida.'); ok = false; }
      });
      if (!Array.isArray(r.table) || r.table.length < LIMITES.mesaMin || r.table.length > LIMITES.mesaMax) { p.push(n + ': la mesa tiene que tener entre ' + LIMITES.mesaMin + ' y ' + LIMITES.mesaMax + ' cartas.'); return; }
      if (ok && objetivoOk && !hayEscoba(j, r)) p.push(n + ': ninguna combinación de la mesa llega justo al objetivo. Cambiá alguna carta.');
    });
  }


  // ---------- El invernadero ----------
  var GRILLA = Object.freeze({ancho: 14, alto: 8});
  function hayPiedra(nivel, r){
    return (nivel.rocks || []).some(function(p){ return p[0] >= r.r0 && p[0] <= r.r1 && p[1] >= r.c0 && p[1] <= r.c1; });
  }
  function rectangulos(nivel){
    var out = [];
    for (var h = 1; h <= GRILLA.alto; h += 1) for (var w = 1; w <= GRILLA.ancho; w += 1)
      for (var r0 = 0; r0 + h <= GRILLA.alto; r0 += 1) for (var c0 = 0; c0 + w <= GRILLA.ancho; c0 += 1) {
        var r = {r0: r0, c0: c0, r1: r0 + h - 1, c1: c0 + w - 1};
        if (!hayPiedra(nivel, r)) { out.push({w: w, h: h}); break; }
      }
    return out;
  }
  // Superficie más grande que se puede encerrar con el caño (sin piedras en el medio).
  function areaMaxima(nivel){
    return rectangulos(nivel).filter(function(x){ return 2 * (x.w + x.h) <= nivel.stock; }).reduce(function(m, x){ return Math.max(m, x.w * x.h); }, 0);
  }
  function evaluarInvernadero(nivel, rect){
    if (!rect) return {ok: false, aviso: 'Primero marcá el invernadero en el terreno.'};
    if (hayPiedra(nivel, rect)) return {ok: false, aviso: 'Ese invernadero tapa una piedra. Movelo o cambiá la forma.'};
    var w = rect.c1 - rect.c0 + 1, h = rect.r1 - rect.r0 + 1, area = w * h, per = 2 * (w + h);
    var base = {w: w, h: h, area: area, per: per};
    if (per > nivel.stock) return Object.assign(base, {ok: false, titulo: '¡No alcanzó el caño!',
      cuenta: 'La vuelta: ' + w + ' + ' + h + ' + ' + w + ' + ' + h + ' = ' + per + ' m · hay ' + nivel.stock + ' m',
      texto: nivel.plans ? 'La superficie estaba bien, pero ese borde es muy largo. Probá con el otro plano.' : nivel.area !== null && area === nivel.area ? 'La superficie estaba bien (' + area + ' m²). Buscá otra forma con la misma superficie que tenga menos borde.' : 'Probá una forma con menos borde.'});
    if (nivel.area === null) {
      var max = areaMaxima(nivel);
      if (area < max) return Object.assign(base, {ok: false, titulo: 'Entra, pero se puede más grande', cuenta: w + ' × ' + h + ' = ' + area + ' m² · caño: ' + per + ' m de ' + nivel.stock,
        texto: 'Con los mismos ' + nivel.stock + ' m de caño se puede encerrar más superficie. ¿Qué forma probarías?'});
    } else if (area !== nivel.area) {
      return Object.assign(base, {ok: false, titulo: 'No es la superficie que pidió', cuenta: w + ' × ' + h + ' = ' + area + ' m² · se necesitan ' + nivel.area + ' m²',
        texto: area < nivel.area ? 'Quedó chico: faltan ' + (nivel.area - area) + ' m².' : 'Quedó grande: sobran ' + (area - nivel.area) + ' m². El calefactor no llega a todo.'});
    }
    return Object.assign(base, {ok: true, titulo: '¡Invernadero en marcha!', cuenta: w + ' × ' + h + ' = ' + area + ' m²  ·  caño: ' + per + ' m de ' + nivel.stock});
  }
  function validarInvernadero(j, p){
    if (!claves(j, ['levels'])) { p.push('El juego tiene que traer solo la lista de niveles.'); return; }
    if (!Array.isArray(j.levels) || j.levels.length < 1 || j.levels.length > 6) { p.push('Tiene que haber entre 1 y 6 niveles.'); return; }
    j.levels.forEach(function(n, i){
      var t = 'Nivel ' + (i + 1);
      if (!claves(n, ['name', 'goal', 'area', 'stock', 'rocks', 'plans', 'lesson'], ['name', 'goal', 'area', 'stock', 'rocks'])) { p.push(t + ': tiene datos de más o de menos.'); return; }
      if (!texto(n.name, 30)) p.push(t + ': escribí el nombre del nivel (hasta 30 caracteres).');
      if (!texto(n.goal, 160)) p.push(t + ': escribí qué pide el nivel (hasta 160 caracteres).');
      if (n.lesson !== undefined && !texto(n.lesson, LIMITES.porque)) p.push(t + ': lo que se aprende al ganar es inválido.');
      if (!(n.area === null || (Number.isInteger(n.area) && n.area >= 1 && n.area <= GRILLA.ancho * GRILLA.alto))) { p.push(t + ': la superficie pedida va de 1 a ' + GRILLA.ancho * GRILLA.alto + ' m² (o vacía para "el más grande").'); return; }
      if (!Number.isInteger(n.stock) || n.stock < 4 || n.stock > 2 * (GRILLA.ancho + GRILLA.alto)) { p.push(t + ': los metros de caño van de 4 a ' + 2 * (GRILLA.ancho + GRILLA.alto) + '.'); return; }
      if (!Array.isArray(n.rocks) || n.rocks.length > 40 || n.rocks.some(function(r){ return !Array.isArray(r) || r.length !== 2 || !Number.isInteger(r[0]) || !Number.isInteger(r[1]) || r[0] < 0 || r[0] >= GRILLA.alto || r[1] < 0 || r[1] >= GRILLA.ancho; })) { p.push(t + ': hay piedras fuera del terreno (o más de 40).'); return; }
      if (n.plans !== undefined) {
        if (!Array.isArray(n.plans) || n.plans.length !== 2 || n.area === null) { p.push(t + ': para elegir entre planos hacen falta exactamente 2 planos y una superficie pedida.'); return; }
        var buenos = 0, ok = true;
        n.plans.forEach(function(pl, k){
          if (!claves(pl, ['id', 'who', 'r0', 'c0', 'r1', 'c1']) || !texto(pl.id, 3) || !texto(pl.who, 20) || ![pl.r0, pl.r1].every(function(x){ return Number.isInteger(x) && x >= 0 && x < GRILLA.alto; }) || ![pl.c0, pl.c1].every(function(x){ return Number.isInteger(x) && x >= 0 && x < GRILLA.ancho; }) || pl.r0 > pl.r1 || pl.c0 > pl.c1) { p.push(t + ', plano ' + (k + 1) + ': revisá su nombre, quién lo dibujó y sus esquinas.'); ok = false; return; }
          var ev = evaluarInvernadero(n, pl);
          if (ev.ok) buenos += 1;
          if ((pl.c1 - pl.c0 + 1) * (pl.r1 - pl.r0 + 1) !== n.area) { p.push(t + ', plano ' + (k + 1) + ': tiene que tener la superficie pedida; lo que cambia es el borde.'); ok = false; }
        });
        if (ok && buenos !== 1) p.push(t + ': exactamente uno de los dos planos tiene que alcanzar con el caño.');
        return;
      }
      var posibles = rectangulos(n);
      if (n.area === null) { if (!areaMaxima(n)) p.push(t + ': con ese caño no entra ningún invernadero.'); }
      else if (!posibles.some(function(x){ return x.w * x.h === n.area && 2 * (x.w + x.h) <= n.stock; })) p.push(t + ': no hay ninguna forma con ' + n.area + ' m² cuyo borde alcance con ' + n.stock + ' m de caño. Subí el caño o cambiá la superficie.');
    });
  }

  // ---------- Víveres a la cumbre ----------
  var LANZADOR = Object.freeze({bMin: 1, bMax: 14, xMax: 12});
  function aciertaViveres(nivel, b){
    if (nivel.kind === 'hut') return b === nivel.target;
    if (nivel.kind === 'drone') return b === 2 * nivel.target;
    return b === 2 * nivel.target;
  }
  function evaluarViveres(nivel, b){
    if (aciertaViveres(nivel, b)) return {ok: true};
    if (nivel.kind === 'hut') return {ok: false, titulo: b < nivel.target ? 'Se quedó corta' : 'Se pasó',
      texto: 'Con ' + b + ' en el lanzador, la caja cayó en x = ' + b + '. El refugio está en x = ' + nivel.target + '. ¿Notás algo entre los dos números?'};
    var cima = b / 2, cimaTxt = String(cima).replace('.', ',');
    if (nivel.kind === 'drone') return {ok: false, titulo: cima < nivel.target ? 'Pasó antes del dron' : 'Pasó después del dron',
      texto: 'Lo más alto del vuelo quedó en x = ' + cimaTxt + ', a ' + String(b * b / 4).replace('.', ',') + ' m. El dron está en x = ' + nivel.target + '. La cima siempre queda a mitad de camino.'};
    return {ok: false, titulo: 'Casi', texto: 'Cayó en x = ' + b + ' y su cima quedó en x = ' + cimaTxt + '. El refugio está en x = ' + 2 * nivel.target + ' y el dron en x = ' + nivel.target + ': necesitás las dos cosas a la vez.'};
  }
  var VIVERES_TRUCO = 'La caja vuelve al suelo cuando −x² + bx = 0, o sea x · (b − x) = 0: cae en x = b. Y lo más alto queda en la mitad, en x = b ÷ 2.';
  function validarViveres(j, p){
    if (!claves(j, ['levels'])) { p.push('El juego tiene que traer solo la lista de niveles.'); return; }
    if (!Array.isArray(j.levels) || j.levels.length < 1 || j.levels.length > 6) { p.push('Tiene que haber entre 1 y 6 niveles.'); return; }
    j.levels.forEach(function(n, i){
      var t = 'Nivel ' + (i + 1);
      if (!claves(n, ['name', 'goal', 'kind', 'target', 'crates', 'lesson'], ['name', 'goal', 'kind', 'target', 'crates'])) { p.push(t + ': tiene datos de más o de menos.'); return; }
      if (!texto(n.name, 30)) p.push(t + ': escribí el nombre del nivel (hasta 30 caracteres).');
      if (!texto(n.goal, 160)) p.push(t + ': escribí qué pide el nivel (hasta 160 caracteres).');
      if (n.lesson !== undefined && !texto(n.lesson, LIMITES.porque)) p.push(t + ': lo que se aprende al ganar es inválido.');
      if (['hut', 'drone', 'both'].indexOf(n.kind) === -1) { p.push(t + ': elegí el objetivo: refugio, dron o los dos.'); return; }
      if (n.kind === 'hut' && !(Number.isInteger(n.target) && n.target >= 2 && n.target <= LANZADOR.xMax)) p.push(t + ': el refugio va de x = 2 a x = ' + LANZADOR.xMax + '.');
      if (n.kind !== 'hut' && !(Number.isInteger(n.target) && n.target >= 1 && n.target <= LANZADOR.xMax / 2)) p.push(t + ': el dron va de x = 1 a x = ' + LANZADOR.xMax / 2 + ' (el refugio queda al doble).');
      if (!Number.isInteger(n.crates) || n.crates < 1 || n.crates > 5) p.push(t + ': las cajas por intento van de 1 a 5.');
    });
  }

  function validar(formato, juego){
    var p = [];
    if (formato === 'ordenar') validarOrdenar(juego, p);
    else if (formato === 'repartir') validarRepartir(juego, p);
    else if (formato === 'escoba') validarEscoba(juego, p);
    else if (formato === 'invernadero') validarInvernadero(juego, p);
    else if (formato === 'viveres') validarViveres(juego, p);
    else p.push('Formato desconocido.');
    return p;
  }

  // ---------- La escoba: evaluar una jugada ----------
  // Devuelve {ok, texto}: texto es la explicación del cartel (acierto o error).
  function evaluarEscoba(j, ronda, elegidas){
    var mesa = elegidas.map(function(i){ return ronda.table[i]; });
    if (!mesa.length) return {ok: false, vacio: true, texto: 'Elegí al menos una carta de la mesa para juntar con la tuya.'};
    if (j.mode === 'numero') {
      var todas = [ronda.hand].concat(mesa);
      var total = todas.reduce(function(s, c){ return sumar(s, leerNumero(c.value)); }, frac(0));
      var obj = leerNumero(j.target), dif = sumar(obj, [-total[0], total[1]]);
      if (dif[0] > 0) return {ok: false, texto: 'Te dio ' + verFraccion(total) + ': te falta ' + verFraccion(dif) + ' para llegar a ' + verFraccion(obj) + '.' + (total[1] !== 1 || obj[1] !== 1 ? ' Pasá las cartas a un mismo denominador para comparar.' : '')};
      if (dif[0] < 0) return {ok: false, texto: 'Te dio ' + verFraccion(total) + ': te pasaste por ' + verFraccion([-dif[0], dif[1]]) + '. Sacá alguna carta o cambiala por una más chica.'};
      return {ok: true, texto: todas.map(function(c){ return c.text; }).join(' + ') + ' = ' + verFraccion(obj) + '.'};
    }
    if (j.mode === 'ion') {
      var iones = [ronda.hand].concat(mesa), carga = 0, cat = {}, an = {};
      iones.forEach(function(c){ carga += c.value; var b = c.value > 0 ? cat : an; b[c.symbol] = (b[c.symbol] || 0) + 1; });
      var cn = Object.keys(cat), anl = Object.keys(an);
      if (carga > 0) return {ok: false, texto: 'La carga total quedó +' + carga + ': sobra carga positiva. Falta sumar aniones, que tienen carga negativa.'};
      if (carga < 0) return {ok: false, texto: 'La carga total quedó −' + (-carga) + ': sobra carga negativa. Sacá algún anión o sumá un catión.'};
      if (!anl.length || !cn.length) return {ok: false, texto: 'Un compuesto iónico necesita un catión y un anión.'};
      if (anl.length > 1) return {ok: false, texto: 'La carga da 0, pero mezclaste dos aniones distintos (' + anl.join(' y ') + '). En estos compuestos binarios va un solo tipo de anión.'};
      if (cn.length > 1) return {ok: false, texto: 'La carga da 0, pero mezclaste dos cationes distintos (' + cn.join(' y ') + '). En estos compuestos binarios va un solo tipo de catión.'};
      return {ok: true, texto: 'Se formó ' + cn[0] + subindice(cat[cn[0]]) + anl[0] + subindice(an[anl[0]]) + ': ' + iones.map(function(c){ return c.text; }).join(' + ') + ' da carga 0.'};
    }
    if (j.mode === 'vector') {
      var vs = [ronda.hand].concat(mesa), x = 0, y = 0;
      vs.forEach(function(c){ x += c.value[0]; y += c.value[1]; });
      if (x || y) {
        var parte = function(eje, n, pos, neg){ if (!n) return 'en ' + eje + ' quedó 0'; var a = Math.abs(n); return 'en ' + eje + ' ' + (a === 1 ? 'sobra ' : 'sobran ') + a + ' N hacia ' + (n > 0 ? pos : neg); };
        var neg = function(n){ return n < 0 ? '−' + (-n) : String(n); };
        return {ok: false, texto: 'La fuerza neta quedó (' + neg(x) + '; ' + neg(y) + '): ' + parte('x', x, 'la derecha', 'la izquierda') + ' y ' + parte('y', y, 'arriba', 'abajo') + '. Cada componente tiene que dar 0 por separado.'};
      }
      return {ok: true, texto: vs.map(function(c){ return c.text; }).join(' + ') + ' = (0; 0): queda en equilibrio.'};
    }
    // energia
    var arriba = ronda.hand.value, abajo = mesa.reduce(function(s, c){ return s + c.value; }, 0);
    var ecs = mesa.filter(function(c){ return c.kind === 'ec'; });
    if (ecs.length > 1) return {ok: false, texto: 'Elegiste dos velocidades para abajo (' + ecs.map(function(c){ return c.text; }).join(' y ') + '): llega con una sola.'};
    if (!ecs.length) return {ok: false, texto: 'Falta decir con qué velocidad llega abajo: elegí una carta de velocidad.'};
    if (abajo < arriba) return {ok: false, texto: 'Abajo contaste ' + abajo + ' J, pero arriba había ' + arriba + ' J: faltan ' + (arriba - abajo) + ' J. La energía no desaparece: ¿adónde fue el resto?'};
    if (abajo > arriba) return {ok: false, texto: 'Abajo contaste ' + abajo + ' J, pero arriba había solo ' + arriba + ' J: sobran ' + (abajo - arriba) + ' J. No se puede crear energía.'};
    return {ok: true, texto: 'Arriba: ' + arriba + ' J. Abajo: ' + mesa.map(function(c){ return c.value + ' J ' + (c.kind === 'ec' ? 'de cinética (' + c.text + ')' : 'de calor por roce'); }).join(' + ') + ' = ' + abajo + ' J. La energía se conservó.'};
  }
  function hayEscoba(j, ronda){
    var n = ronda.table.length;
    for (var mask = 1; mask < (1 << n); mask += 1) {
      var elegidas = [];
      for (var i = 0; i < n; i += 1) if (mask & (1 << i)) elegidas.push(i);
      if (evaluarEscoba(j, ronda, elegidas).ok) return true;
    }
    return false;
  }

  // ---------- Ordená y Repartí: evaluar ----------
  // Ordená: secuencia de índices (en el orden correcto, el paso i es el índice i).
  function primerPasoMal(secuencia){ for (var i = 0; i < secuencia.length; i += 1) if (secuencia[i] !== i) return i; return -1; }
  function malUbicadas(juego, ubicacion){ return juego.items.map(function(_, i){ return i; }).filter(function(i){ return ubicacion[i] !== undefined && ubicacion[i] !== juego.items[i].bin; }); }

  // ---------- Generar y armar el contenido ----------
  function barajar(n, random){
    var orden = [];
    for (var i = 0; i < n; i += 1) orden.push(i);
    for (var k = n - 1; k > 0; k -= 1) {
      var s = random();
      if (!(s >= 0 && s < 1)) throw new Error('RNG must return a finite value in [0, 1).');
      var r = Math.floor(s * (k + 1)), t = orden[k]; orden[k] = orden[r]; orden[r] = t;
    }
    // Nunca mostrar los pasos ya ordenados: si salió así, se rota uno.
    if (orden.every(function(v, i){ return v === i; }) && n > 1) orden.push(orden.shift());
    return orden;
  }
  // Valores generados para cada variante (el orden en que se muestran las cosas).
  function generar(formato, juego, random){
    if (formato === 'ordenar') return {order: barajar(juego.steps.length, random)};
    if (formato === 'repartir') return {order: barajar(juego.items.length, random)};
    if (formato === 'invernadero' || formato === 'viveres') return {};
    return {tables: juego.rounds.map(function(r){ return barajar(r.table.length, random); })};
  }
  function esperado(formato, juego){
    if (formato === 'ordenar') return juego.steps.length;
    if (formato === 'repartir') return juego.items.length;
    if (formato === 'invernadero' || formato === 'viveres') return juego.levels.length;
    return juego.rounds.length;
  }
  function copia(v){ return JSON.parse(JSON.stringify(v)); }
  // content.game que recibe la vista del alumno.
  function contenidoJuego(formato, juego, presentacion, valores){
    var base = {kind: KIND[formato], instructions: presentacion.instructions, statement: presentacion.statement};
    if (formato === 'ordenar') { base.steps = copia(juego.steps); base.order = valores.order.slice(); return base; }
    if (formato === 'repartir') { base.bins = copia(juego.bins); base.items = copia(juego.items); base.order = valores.order.slice(); return base; }
    if (formato === 'invernadero' || formato === 'viveres') { base.levels = copia(juego.levels); return base; }
    base.mode = juego.mode; base.target = juego.target; base.goalText = juego.goalText;
    base.rounds = juego.rounds.map(function(r, i){
      var orden = valores.tables && valores.tables[i] ? valores.tables[i] : r.table.map(function(_, k){ return k; });
      return {hand: copia(r.hand), table: orden.map(function(k){ return copia(r.table[k]); })};
    });
    return base;
  }
  function formatoDeKind(kind){ return Object.keys(KIND).filter(function(f){ return KIND[f] === kind; })[0] || null; }

  root.CRIOS_BASE_GAMES_LOGIC = Object.freeze({
    FORMATOS: FORMATOS, KIND: KIND, MODOS: MODOS, LIMITES: LIMITES,
    validar: validar, generar: generar, esperado: esperado, contenidoJuego: contenidoJuego, formatoDeKind: formatoDeKind,
    evaluarEscoba: evaluarEscoba, hayEscoba: hayEscoba,
    GRILLA: GRILLA, LANZADOR: LANZADOR, evaluarInvernadero: evaluarInvernadero, areaMaxima: areaMaxima, evaluarViveres: evaluarViveres, aciertaViveres: aciertaViveres, VIVERES_TRUCO: VIVERES_TRUCO, primerPasoMal: primerPasoMal, malUbicadas: malUbicadas,
    leerNumero: leerNumero, verFraccion: verFraccion
  });
})(typeof window !== 'undefined' ? window : this);
