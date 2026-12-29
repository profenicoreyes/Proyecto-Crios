/* CRIOS Studio — misiones que arma el docente (modelo, sin pantalla)
 *
 * Los tres juegos de la base (Ordená y ejecutá, Repartí en la base y La
 * escoba) se pueden armar desde cero ("vacía") o a partir de una misión del
 * banco ("Ajustar"). El docente escribe solo lo pedagógico: título, consigna,
 * pista, referencia curricular y los datos del juego. Este módulo completa el
 * resto, valida todo con las mismas reglas que el juego y arma:
 *   - la misión publicable (missionSpec) que juega el estudiante, y
 *   - la misión del borrador de campaña, que queda guardada en Mis campañas.
 *
 * El formulario guarda su modelo dentro de la misión (campo docente) para
 * poder volver a editarla.
 */
(function(){
  'use strict';

  var FORMATOS = Object.freeze({
    ordenar: Object.freeze({handlerId: 'crios.game.sequence', nombre: 'Ordená y ejecutá', icono: '🔢', minutos: 6, unidad: 'pasos', mapa: 'm-workshop',
      queEs: 'El alumno ordena pasos. Sirve para procedimientos, ciclos, líneas de tiempo o algoritmos.'}),
    repartir: Object.freeze({handlerId: 'crios.game.sort', nombre: 'Repartí en la base', icono: '📦', minutos: 6, unidad: 'cosas', mapa: 'm-lab',
      queEs: 'El alumno reparte cosas en 2 o 3 módulos con su regla. Sirve para clasificar.'}),
    escoba: Object.freeze({handlerId: 'crios.game.escoba', nombre: 'La escoba', icono: '🧹', minutos: 7, unidad: 'rondas', mapa: 'm-kitchen',
      queEs: 'El alumno junta cartas que lleguen justo a un objetivo: números o fracciones, iones con carga 0, fuerzas en equilibrio o energía.'}),
    invernadero: Object.freeze({handlerId: 'crios.game.greenhouse', nombre: 'El invernadero', icono: '🌱', minutos: 10, unidad: 'niveles', mapa: 'm-green',
      queEs: 'El alumno marca rectángulos en una cuadrícula: superficie pedida y caño que alcance para el borde. Solo para áreas y perímetros.'}),
    viveres: Object.freeze({handlerId: 'crios.game.launcher', nombre: 'Víveres a la cumbre', icono: '📦', minutos: 10, unidad: 'niveles', mapa: 'm-hangar',
      queEs: 'El alumno elige b en h(x) = −x² + b·x para llegar al refugio o al dron. Solo para raíces y vértice de la parábola (o tiro).'})
  });
  var MODOS_ESCOBA = Object.freeze({
    numero: Object.freeze({nombre: 'Números o fracciones', objetivo: 'suma exacta'}),
    ion: Object.freeze({nombre: 'Iones: carga total 0', objetivo: 'carga total 0'}),
    vector: Object.freeze({nombre: 'Fuerzas: neta (0; 0)', objetivo: 'fuerza neta (0; 0)'}),
    energia: Object.freeze({nombre: 'Energía: abajo = arriba', objetivo: 'abajo = arriba (en J)'})
  });
  var ARIA = {
    ordenar: 'Se mezclaron los pasos y la máquina no arranca. Ordenalos y ejecutá.',
    repartir: 'Llegó un pedido y quedó todo mezclado en la mesa. Repartilo en los módulos.',
    escoba: 'Te desafío a la escoba: juntá cartas que lleguen justo al objetivo.',
    invernadero: 'La Dra. Sosa quiere un invernadero, pero el caño de calefacción no da para cualquier forma.',
    viveres: 'El refugio se quedó sin víveres. Vos elegís el número del lanzador.'
  };
  var INSTRUCCIONES = {
    ordenar: 'Tocá los pasos en el orden en que hay que hacerlos y apretá Ejecutar. Si uno está fuera de lugar, la máquina se traba ahí y te explica por qué.',
    repartir: 'Elegí cada cosa de la mesa y tocá el módulo donde va. Cuando esté todo repartido, cerrá las escotillas.',
    escoba: 'Elegí cartas de la mesa para juntarlas con la tuya. Cuando creas que llegan justo al objetivo, cantá ¡Escoba!',
    invernadero: 'Tocá una casilla del terreno para la primera esquina y otra para la esquina opuesta. Cuando creas que da la superficie y alcanza el caño, tocá ¡Construir!',
    viveres: 'Cambiá el número del lanzador con − y + y tocá ¡Lanzar! Si fallás, la línea punteada te muestra tu tiro anterior.'
  };

  function L(){ return window.CRIOS_BASE_GAMES_LOGIC; }
  // La taxonomía es una constante global del juego (no siempre está en window).
  function tax(){ return typeof TAXONOMIA_CRIOS !== 'undefined' ? TAXONOMIA_CRIOS : (window.TAXONOMIA_CRIOS || null); }
  function clone(v){ return JSON.parse(JSON.stringify(v)); }
  function txt(v){ return typeof v === 'string' ? v.trim() : ''; }
  function nuevoId(){ return 'docente-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // ---------- Cartas de La escoba ----------
  var SUP = {'0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴'};
  function textoIon(simbolo, carga){
    var n = Math.abs(carga);
    return simbolo + (n === 1 ? '' : SUP[String(n)] || '') + (carga > 0 ? '⁺' : '⁻');
  }
  function textoVector(x, y){ var f = function(n){ return n < 0 ? '−' + (-n) : String(n); }; return '(' + f(x) + '; ' + f(y) + ')'; }
  function cartaVacia(modo, esMano){
    if (modo === 'ion') return {text: '', value: esMano ? 1 : -1, symbol: ''};
    if (modo === 'vector') return {text: textoVector(0, 0), value: [0, 0]};
    if (modo === 'energia') return esMano ? {text: '', value: 0, label: ''} : {text: '', value: 0, kind: 'ec'};
    return {text: '', value: ''};
  }
  // Completa el texto que se ve en la carta cuando sale de los datos (iones, vectores, números).
  function normalizarCarta(modo, c, esMano){
    var out = clone(c || {});
    if (modo === 'numero') { out.value = txt(String(out.value === undefined ? '' : out.value)); out.text = out.value; return {text: out.text, value: out.value}; }
    if (modo === 'ion') { out.symbol = txt(out.symbol); out.value = Number(out.value); out.text = out.symbol ? textoIon(out.symbol, out.value) : ''; return {text: out.text, value: out.value, symbol: out.symbol}; }
    if (modo === 'vector') { var v = Array.isArray(out.value) ? out.value.map(Number) : [0, 0]; return {text: textoVector(v[0], v[1]), value: v}; }
    var e = {text: txt(out.text), value: Number(out.value)};
    if (esMano) { if (txt(out.label)) e.label = txt(out.label); }
    else e.kind = out.kind === 'calor' ? 'calor' : 'ec';
    return e;
  }

  // ---------- Modelos del formulario ----------
  function juegoVacio(formato, modo){
    if (formato === 'ordenar') return {steps: [0, 1, 2].map(function(){ return {text: '', why: ''}; })};
    if (formato === 'invernadero') return {levels: [nivelVacio('invernadero')]};
    if (formato === 'viveres') return {levels: [nivelVacio('viveres')]};
    if (formato === 'repartir') return {bins: [{key: 'm1', label: '', rule: ''}, {key: 'm2', label: '', rule: ''}], items: [0, 1, 2, 3].map(function(i){ return {text: '', bin: i % 2 ? 'm2' : 'm1', why: ''}; })};
    var m = modo || 'numero';
    return {mode: m, target: m === 'numero' ? '1' : '0', goalText: m === 'numero' ? '1' : MODOS_ESCOBA[m].objetivo,
      rounds: [{hand: cartaVacia(m, true), table: [0, 1, 2, 3].map(function(){ return cartaVacia(m, false); })}]};
  }
  function nivelVacio(formato){
    if (formato === 'invernadero') return {name: '', goal: '', area: 12, stock: 14, rocks: []};
    return {name: '', goal: '', kind: 'hut', target: 8, crates: 3};
  }
  function vacia(formato){
    if (!FORMATOS[formato]) throw new Error('Formato desconocido: ' + formato);
    return {id: null, formato: formato, titulo: '', referencia: '', contenido: '', dificultad: 3, minutos: FORMATOS[formato].minutos,
      consigna: '', aria: '', pista: '', juego: juegoVacio(formato), origen: null};
  }
  function formatoDeHandler(handlerId){ return Object.keys(FORMATOS).filter(function(f){ return FORMATOS[f].handlerId === handlerId; })[0] || null; }
  // Desde una misión del banco (Ajustar): se copia todo y queda como misión propia.
  function desdeBanco(item){
    var formato = formatoDeHandler(item && item.handlerId);
    if (!formato) return null;
    var p = item.payload, c = p.metadata.classification;
    return {id: null, formato: formato, titulo: p.metadata.title + ' (ajustada)', referencia: item.curriculumId || '', contenido: c.subject + '.' + c.topic + '.' + c.subtopic,
      dificultad: c.difficulty, minutos: p.metadata.activity.durationMinutes, consigna: p.presentation.statement, aria: p.presentation.ariaMessage, pista: p.presentation.hint,
      juego: clone(p.game), origen: item.missionId};
  }
  function desdeBorrador(mision){ return mision && mision.docente && mision.docente.modelo ? clone(mision.docente.modelo) : null; }
  function esDelDocente(mision){ return Boolean(mision && mision.docente && mision.docente.modelo); }

  // ---------- Referencias y contenidos ----------
  function referencias(){
    var C = window.CRIOS_CURRICULUM;
    if (!C || typeof C.listReferences !== 'function') return [];
    return C.listReferences().map(function(r){
      var grados = r.gradosSugeridos.map(function(g){ return r.nivelCodigo === 'EMS' ? g + '.º EMS' : g + '.º'; }).join(' y ');
      return {id: r.referenceId, asignatura: r.unidadCurricular, texto: r.unidadCurricular + ' · ' + grados + ' · ' + r.contenido, referencia: r};
    }).sort(function(a, b){ return a.texto.localeCompare(b.texto, 'es'); });
  }
  function materiaDeReferencia(refId){
    var C = window.CRIOS_CURRICULUM, T = tax();
    var r = C && C.getReference(refId);
    if (!r || !T) return null;
    return Object.keys(T.materias).filter(function(k){ return T.materias[k].etiqueta === r.unidadCurricular; })[0] || null;
  }
  // Contenidos de la taxonomía para la asignatura de la referencia: "materia.tema.subtema".
  function contenidos(refId){
    var T = tax(), materia = materiaDeReferencia(refId);
    if (!T || !materia) return [];
    var out = [], temas = T.materias[materia].temas;
    Object.keys(temas).forEach(function(t){
      Object.keys(temas[t].subtemas).forEach(function(s){
        var sub = temas[t].subtemas[s];
        out.push({id: materia + '.' + t + '.' + s, texto: (temas[t].etiqueta || t) + ' · ' + (typeof sub === 'string' ? sub : (sub && sub.etiqueta) || s)});
      });
    });
    return out;
  }
  function nivelDe(r){
    if (r.nivelCodigo === 'EMS') return 'educacion-media-superior';
    return Math.max.apply(null, r.gradosSugeridos) <= 6 ? 'educacion-primaria' : 'educacion-media';
  }

  // ---------- Validar y armar ----------
  function juegoNormalizado(formato, juego){
    var j = clone(juego || {});
    if (formato === 'ordenar') {
      j.steps = (j.steps || []).map(function(s){ var o = {text: txt(s.text), why: txt(s.why)}; if (txt(s.reveal)) o.reveal = txt(s.reveal); return o; });
      return {steps: j.steps};
    }
    if (formato === 'repartir') {
      return {bins: (j.bins || []).map(function(b){ return {key: b.key, label: txt(b.label), rule: txt(b.rule)}; }),
        items: (j.items || []).map(function(it){ return {text: txt(it.text), bin: it.bin, why: txt(it.why)}; })};
    }
    if (formato === 'invernadero') return {levels: (j.levels || []).map(function(n){
      var o = {name: txt(n.name), goal: txt(n.goal), area: n.area === null || n.area === '' ? null : Number(n.area), stock: Number(n.stock), rocks: (n.rocks || []).map(function(r){ return [Number(r[0]), Number(r[1])]; })};
      if (n.plans) o.plans = n.plans.map(function(p){ return {id: txt(p.id), who: txt(p.who), r0: Number(p.r0), c0: Number(p.c0), r1: Number(p.r1), c1: Number(p.c1)}; });
      if (txt(n.lesson)) o.lesson = txt(n.lesson);
      return o;
    })};
    if (formato === 'viveres') return {levels: (j.levels || []).map(function(n){
      var o = {name: txt(n.name), goal: txt(n.goal), kind: n.kind, target: Number(n.target), crates: Number(n.crates)};
      if (txt(n.lesson)) o.lesson = txt(n.lesson);
      return o;
    })};
    var modo = j.mode;
    return {mode: modo, target: modo === 'numero' ? txt(String(j.target || '')) : '0',
      goalText: txt(j.goalText) || (modo === 'numero' ? txt(String(j.target || '')) : (MODOS_ESCOBA[modo] || {}).objetivo || ''),
      rounds: (j.rounds || []).map(function(r){ return {hand: normalizarCarta(modo, r.hand, true), table: (r.table || []).map(function(c){ return normalizarCarta(modo, c, false); })}; })};
  }

  function validar(modelo){
    var problemas = [];
    var f = modelo && FORMATOS[modelo.formato];
    if (!f) return {ok: false, problemas: ['Elegí un formato de juego.']};
    var C = window.CRIOS_CURRICULUM;
    var ref = C && modelo.referencia ? C.getReference(modelo.referencia) : null;
    if (!txt(modelo.titulo) || txt(modelo.titulo).length > 60) problemas.push('Escribí un título (hasta 60 caracteres).');
    if (!ref) problemas.push('Elegí la referencia curricular (asignatura y grado).');
    var partes = String(modelo.contenido || '').split('.');
    var T = tax();
    var okContenido = partes.length === 3 && T && T.materias[partes[0]] && T.materias[partes[0]].temas[partes[1]] && T.materias[partes[0]].temas[partes[1]].subtemas[partes[2]];
    if (!okContenido) problemas.push('Elegí el contenido que trabaja la misión.');
    if (!txt(modelo.consigna) || /[<>{}]/.test(modelo.consigna)) problemas.push('Escribí la consigna que lee el alumno (sin < > { }).');
    if (!txt(modelo.pista) || /[<>{}]/.test(modelo.pista)) problemas.push('Escribí la pista que A.R.I.A. le da al alumno si la pide (sin < > { }).');
    if (txt(modelo.aria) && /[<>{}]/.test(modelo.aria)) problemas.push('El mensaje de A.R.I.A. no puede tener < > { }.');
    var dif = Number(modelo.dificultad), min = Number(modelo.minutos);
    if (!Number.isInteger(dif) || dif < 1 || dif > 6) problemas.push('La dificultad va de 1 a 6.');
    if (!Number.isInteger(min) || min < 2 || min > 30) problemas.push('La duración va de 2 a 30 minutos.');
    var juego = juegoNormalizado(modelo.formato, modelo.juego);
    problemas = problemas.concat(L().validar(modelo.formato, juego));
    if (problemas.length) return {ok: false, problemas: problemas};
    var spec = armarSpec(modelo, juego, ref, partes);
    var runtime = window.CRIOS_RUNTIME_MISSION_HANDLERS;
    if (runtime) {
      var created = runtime.createPublishedMissionSpec(spec);
      if (!created.success) return {ok: false, problemas: ['No se pudo armar la misión: ' + created.error.message]};
      var mat = runtime.createMissionMaterializer().materialize(created.spec, {});
      if (!mat.success) return {ok: false, problemas: ['No se pudo armar la misión: ' + (mat.error && mat.error.message)]};
      spec = created.spec;
    }
    return {ok: true, problemas: [], spec: spec, juego: juego};
  }

  function armarSpec(modelo, juego, ref, partes){
    var f = FORMATOS[modelo.formato], titulo = txt(modelo.titulo);
    return {missionId: modelo.id, handlerId: f.handlerId, handlerVersion: '1.0.0', payload: {
      metadata: {number: 'D', title: titulo, shortTitle: titulo.slice(0, 40), map: {title: titulo, subtitle: f.nombre, styleToken: f.mapa},
        classification: {subject: partes[0], topic: partes[1], subtopic: partes[2], level: nivelDe(ref), difficulty: Number(modelo.dificultad)},
        narrative: {location: 'Base', objective: txt(modelo.consigna).slice(0, 200)},
        activity: {type: L().FORMATOS[modelo.formato], durationMinutes: Number(modelo.minutos), tags: ['docente', modelo.formato]}},
      game: juego,
      presentation: {ariaMessage: txt(modelo.aria) || ARIA[modelo.formato], statement: txt(modelo.consigna), instructions: INSTRUCCIONES[modelo.formato], hint: txt(modelo.pista)}
    }};
  }

  // Misión para el borrador de campaña. Si el modelo no tiene id, se le asigna uno nuevo.
  function armarMision(modelo){
    var m = clone(modelo);
    if (!m.id) m.id = nuevoId();
    var res = validar(m);
    if (!res.ok) return res;
    var spec = res.spec, md = spec.payload.metadata, f = FORMATOS[m.formato];
    m.juego = res.juego;
    var mision = {
      id: m.id, numero: md.number, titulo: md.title, nombreCorto: md.shortTitle,
      mapa: {titulo: md.map.title, subtitulo: md.map.subtitle, clase: md.map.styleToken},
      clasificacion: {materia: md.classification.subject, tema: md.classification.topic, subtema: md.classification.subtopic, nivel: md.classification.level, dificultad: md.classification.difficulty},
      curriculum: window.CRIOS_CURRICULUM.createMissionReference(m.referencia),
      narrativa: {ubicacion: md.narrative.location, objetivo: md.narrative.objective},
      tipoActividad: md.activity.type, duracionEstimadaMinutos: md.activity.durationMinutes, etiquetas: md.activity.tags.slice(),
      mensajeAria: spec.payload.presentation.ariaMessage, unidad: f.unidad,
      banco: {formato: m.formato, formatoNombre: f.nombre, icono: f.icono, gancho: txt(m.consigna).slice(0, 140), personaje: {nombre: 'Docente', rol: 'misión propia'}, recompensa: 'Módulo recuperado.', ubicaciones: []},
      docente: {formato: m.formato, modelo: m, origen: m.origen || null},
      missionSpec: clone(spec)
    };
    return {ok: true, problemas: [], mision: mision, spec: spec};
  }

  // Contenido de prueba para jugar la misión dentro del formulario.
  function contenidoDePrueba(modelo){
    var res = validar(Object.assign({}, modelo, {id: modelo.id || 'docente-prueba'}));
    if (!res.ok) return res;
    var mat = window.CRIOS_RUNTIME_MISSION_HANDLERS.createMissionMaterializer().materialize(res.spec, {});
    var gen = mat.mission.generar(Math.random, 1);
    return {ok: true, problemas: [], contenido: mat.mission.contenido(gen)};
  }

  window.CRIOS_TEACHER_MISSIONS = Object.freeze({
    FORMATOS: FORMATOS, MODOS_ESCOBA: MODOS_ESCOBA,
    vacia: vacia, juegoVacio: juegoVacio, nivelVacio: nivelVacio, cartaVacia: cartaVacia, desdeBanco: desdeBanco, desdeBorrador: desdeBorrador, esDelDocente: esDelDocente,
    referencias: referencias, contenidos: contenidos, validar: validar, armarMision: armarMision, contenidoDePrueba: contenidoDePrueba,
    textoIon: textoIon, textoVector: textoVector, formatoDeHandler: formatoDeHandler
  });
})();
