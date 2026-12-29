/* CRIOS — banco de misiones por tema (nuevo, lote 1)
 *
 * Cada misión se escribe una sola vez y se ubica en una o varias listas:
 * asignatura → tema → nivel y grados (ubicaciones). Así la misma misión
 * aparece, por ejemplo, en Matemática 9.º · Funciones de segundo grado y en
 * Física 1.º EMS · Movimiento, y si se corrige, se corrige en todas.
 *
 * Formato de juego: cada misión tiene un personaje de la base que la pide,
 * un gancho (lo que se ve en la tarjeta de Studio), la historia, el desafío y
 * una recompensa. Se juegan con los formatos que ya tiene el juego:
 *   problema   → crios.geometry.declarative-area (respuesta numérica con procedimiento)
 *   preguntas  → crios.choice.declarative (opción múltiple)
 *   minijuego  → crios.game.penguin-colonies (Pingüinos a la colonia)
 *   ordenar    → crios.game.sequence (Ordená y ejecutá)
 *   repartir   → crios.game.sort (Repartí en la base)
 *   escoba     → crios.game.escoba (La escoba)
 *   invernadero → crios.game.greenhouse (El invernadero)
 *   viveres    → crios.game.launcher (Víveres a la cumbre)
 *
 * Fuentes: cada misión de los formatos nuevos dice de dónde salió en su campo
 * fuente. Los ítems que se agregaron para completar un juego están marcados ahí.
 *
 * Personajes de la base: A.R.I.A. (la inteligencia de la base), Rulo (el
 * cocinero), Tano (el mecánico), la Dra. Sosa (la bióloga) y Pipo (el
 * pingüino que se mudó a la base y opina de todo).
 */
(function(){
  'use strict';

  // ---------- Temas de cada asignatura ----------
  var TEMAS = {
    matematica: [
      {id: 'areas', nombre: 'Áreas y perímetros', resumen: 'Superficies, bordes, figuras compuestas, círculo y Pitágoras.'},
      {id: 'funciones-cuadraticas', nombre: 'Funciones de segundo grado', resumen: 'Parábolas: abertura, raíces, vértice y problemas de altura máxima.'},
      {id: 'ecuaciones', nombre: 'Ecuaciones y sistemas', resumen: 'Ecuaciones de segundo grado y sistemas de dos ecuaciones.'},
      {id: 'fracciones', nombre: 'Fracciones y decimales', resumen: 'Sumar fracciones y decimales, y compararlos.'}
    ],
    fisica: [
      {id: 'movimiento', nombre: 'Movimiento', resumen: 'Velocidad, tiro vertical y caída libre.'},
      {id: 'energia', nombre: 'Energía mecánica', resumen: 'Energía potencial y cinética, conservación y pérdidas por roce.'},
      {id: 'fuerzas', nombre: 'Fuerzas y equilibrio', resumen: 'Fuerzas como vectores y condición de equilibrio de traslación.'}
    ],
    quimica: [
      {id: 'sistemas-materiales', nombre: 'Sistemas materiales', resumen: 'Sustancias simples, compuestas y mezclas.'},
      {id: 'enlaces', nombre: 'Enlaces y compuestos', resumen: 'Enlace iónico y covalente, iones y fórmulas de compuestos.'}
    ],
    biologia: [
      {id: 'metabolismo', nombre: 'Metabolismo', resumen: 'Anabolismo y catabolismo: procesos que arman o rompen moléculas.'}
    ],
    historia: [
      {id: 'antartida', nombre: 'La Antártida', resumen: 'Exploración del continente, Tratado Antártico y presencia uruguaya.'}
    ]
  };

  var PERSONAJES = {
    aria: {nombre: 'A.R.I.A.', rol: 'la inteligencia de la base'},
    rulo: {nombre: 'Rulo', rol: 'el cocinero'},
    tano: {nombre: 'Tano', rol: 'el mecánico'},
    sosa: {nombre: 'Dra. Sosa', rol: 'la bióloga'},
    pipo: {nombre: 'Pipo', rol: 'el pingüino de la base'},
    todos: {nombre: 'La dotación', rol: 'todos discuten'}
  };

  var FORMATOS = {
    problema: 'Problema con procedimiento',
    preguntas: 'Desafío de preguntas',
    minijuego: 'Minijuego',
    ordenar: 'Ordená y ejecutá',
    repartir: 'Repartí en la base',
    escoba: 'La escoba',
    invernadero: 'El invernadero',
    viveres: 'Víveres a la cumbre'
  };

  // ---------- Ayudas para escribir las misiones ----------
  function number(value){ return {type: 'number', value: value}; }
  function v(name){ return {type: 'variable', name: name}; }
  function op(type, l, r){ return {type: type, left: l, right: r}; }
  function add(l, r){ return op('add', l, r); }
  function sub(l, r){ return op('subtract', l, r); }
  function mul(l, r){ return op('multiply', l, r); }
  function div(l, r){ return op('divide', l, r); }

  function u(materia, tema, nivel, grados){ return {materia: materia, tema: tema, nivel: nivel, grados: grados}; }
  var PRIMARIA = 'educacion-primaria', MEDIA = 'educacion-media', BACH = 'educacion-media-superior';

  function metadata(m, type){
    return {number: m.numero, title: m.titulo, shortTitle: m.corto, map: {title: m.titulo, subtitle: m.subtitulo, styleToken: m.mapa},
      classification: {subject: m.clase[0], topic: m.clase[1], subtopic: m.clase[2], level: m.clase[3], difficulty: m.dificultad},
      narrative: {location: m.lugar, objective: m.objetivo},
      activity: {type: type, durationMinutes: m.minutos, tags: m.etiquetas}};
  }
  function banco(m, formato){
    var card = {formato: formato, formatoNombre: FORMATOS[formato], icono: m.icono, gancho: m.gancho, personaje: PERSONAJES[m.personaje],
      recompensa: m.recompensa, ubicaciones: m.ubicaciones};
    if (m.fuente) card.fuente = m.fuente;
    return card;
  }
  function vars(map){ return Object.keys(map).map(function(name){ return {name: name, values: map[name]}; }); }

  function problema(m){
    return {missionId: m.id, moduleId: null, curriculumId: m.curriculo, handlerId: 'crios.geometry.declarative-area', handlerVersion: '1.0.0',
      payload: {
        metadata: metadata(m, 'respuesta-numerica-con-procedimiento'),
        generation: {rngPolicy: 'SEEDED_SEQUENCE_V1', variables: vars(m.variables), constants: m.constantes || [], derived: m.derivadas || []},
        assessment: {responseType: 'NUMERIC_WITH_PROCEDURE', tolerance: 1e-9, unit: m.unidad, answerExpression: m.respuesta, operands: m.datos, alternativeOperands: m.otrosDatos || []},
        presentation: {ariaMessage: m.aria, statement: m.historia, question: m.desafio, hint: m.pista, procedurePlaceholder: m.ejemplo,
          scene: {width: 700, height: 430, primitives: m.dibujo}}
      },
      banco: banco(m, 'problema')};
  }
  function q(statement, question, options, correct){ return {statement: statement, question: question, options: options, correct: correct}; }
  function preguntas(m){
    return {missionId: m.id, moduleId: null, curriculumId: m.curriculo, handlerId: 'crios.choice.declarative', handlerVersion: '1.0.0',
      payload: {metadata: metadata(m, 'opcion-multiple'), items: m.preguntas, presentation: {ariaMessage: m.aria, hint: m.pista}},
      banco: banco(m, 'preguntas')};
  }
  function minijuego(m){
    var penguins = [];
    Object.keys(m.pinguinos).forEach(function(colony){ m.pinguinos[colony].forEach(function(text){ penguins.push({text: text, colony: colony}); }); });
    return {missionId: m.id, moduleId: null, curriculumId: m.curriculo, handlerId: 'crios.game.penguin-colonies', handlerVersion: '1.0.0',
      payload: {metadata: metadata(m, 'minijuego-clasificar'),
        game: {colonies: m.colonias, penguins: penguins, roundSize: m.tanda, mistakesAllowed: m.errores, laneSeconds: m.segundos},
        presentation: {ariaMessage: m.aria, statement: m.historia, instructions: 'Tocá la colonia de cada pingüino antes de que se pase. Usá el témpano para frenar la fila y la brújula si dudás.', hint: m.pista}},
      banco: banco(m, 'minijuego')};
  }


  // Juegos de la base para cualquier asignatura (js/runtime/minigames/base-games-logic.js).
  var INSTRUCCIONES = {
    ordenar: 'Tocá los pasos en el orden en que hay que hacerlos y apretá Ejecutar. Si uno está fuera de lugar, la máquina se traba ahí y te explica por qué.',
    repartir: 'Elegí cada cosa de la mesa y tocá el módulo donde va. Cuando esté todo repartido, cerrá las escotillas.',
    escoba: 'Elegí cartas de la mesa para juntarlas con la tuya. Cuando creas que llegan justo al objetivo, cantá ¡Escoba!',
    invernadero: 'Tocá una casilla del terreno para la primera esquina y otra para la esquina opuesta. Cuando creas que da la superficie y alcanza el caño, tocá ¡Construir!',
    viveres: 'Cambiá el número del lanzador con − y + y tocá ¡Lanzar! Si fallás, la línea punteada te muestra tu tiro anterior.'
  };
  var HANDLERS = {ordenar: 'crios.game.sequence', repartir: 'crios.game.sort', escoba: 'crios.game.escoba', invernadero: 'crios.game.greenhouse', viveres: 'crios.game.launcher'};
  var ACTIVIDADES = {ordenar: 'minijuego-ordenar', repartir: 'minijuego-repartir', escoba: 'minijuego-escoba', invernadero: 'minijuego-invernadero', viveres: 'minijuego-viveres'};
  function juegoBase(formato, m, game){
    return {missionId: m.id, moduleId: null, curriculumId: m.curriculo, handlerId: HANDLERS[formato], handlerVersion: '1.0.0',
      payload: {metadata: metadata(m, ACTIVIDADES[formato]), game: game,
        presentation: {ariaMessage: m.aria, statement: m.historia, instructions: m.instrucciones || INSTRUCCIONES[formato], hint: m.pista}},
      banco: banco(m, formato)};
  }
  // pasos: [[texto, por qué va ahí, dato que se revela (opcional)], ...] en el orden correcto.
  function ordenar(m){
    return juegoBase('ordenar', m, {steps: m.pasos.map(function(p){ var s = {text: p[0], why: p[1]}; if (p[2]) s.reveal = p[2]; return s; })});
  }
  // modulos: [[clave, nombre, regla]]; cosas: [[texto, clave del módulo, por qué va ahí]].
  function repartir(m){
    return juegoBase('repartir', m, {bins: m.modulos.map(function(b){ return {key: b[0], label: b[1], rule: b[2]}; }),
      items: m.cosas.map(function(c){ return {text: c[0], bin: c[1], why: c[2]}; })});
  }
  // rondas: [{mano: carta, mesa: [cartas]}]; cada carta según el modo (ver cartas abajo).
  function escoba(m){
    return juegoBase('escoba', m, {mode: m.modo, target: m.objetivoValor || '0', goalText: m.objetivoTexto,
      rounds: m.rondas.map(function(r){ return {hand: r[0], table: r[1]}; })});
  }
  // niveles: ver base-games-logic.js (invernadero: area, stock, rocks, plans; víveres: kind, target, crates).
  function invernadero(m){ return juegoBase('invernadero', m, {levels: m.niveles}); }
  function viveres(m){ return juegoBase('viveres', m, {levels: m.niveles}); }
  function nro(t){ return {text: t, value: t}; }
  function ion(t, carga, simbolo){ return {text: t, value: carga, symbol: simbolo}; }
  function vec(x, y){ var f = function(n){ return n < 0 ? '−' + (-n) : String(n); }; return {text: '(' + f(x) + '; ' + f(y) + ')', value: [x, y]}; }
  function arriba(t, joules, etiqueta){ return {text: t, value: joules, label: etiqueta}; }
  function llega(t, joules){ return {text: t, value: joules, kind: 'ec'}; }
  function roce(joules){ return {text: joules + ' J', value: joules, kind: 'calor'}; }

  // Dibujos
  function rect(role, x, y, w, h){ return {type: 'rect', role: role, x: x, y: y, width: w, height: h}; }
  function circle(role, cx, cy, r){ return {type: 'circle', role: role, cx: cx, cy: cy, r: r}; }
  function line(role, x1, y1, x2, y2){ return {type: 'line', role: role, x1: x1, y1: y1, x2: x2, y2: y2}; }
  function poly(role, points){ return {type: 'polygon', role: role, points: points.map(function(p){ return {x: p[0], y: p[1]}; })}; }
  function text(role, x, y, t){ return {type: 'text', role: role, x: x, y: y, text: t}; }
  // Un arco de parábola entre x0 y x1, con base en y0 y altura alto (cerrado por la base).
  function arco(role, x0, x1, y0, alto){
    var pts = [];
    for (var i = 0; i <= 12; i += 1) {
      var x = x0 + (x1 - x0) * i / 12, s = (2 * i / 12) - 1;
      pts.push([Math.round(x), Math.round(y0 - alto * (1 - s * s))]);
    }
    return poly(role, pts);
  }

  // ---------- Misiones ----------
  var MISIONES = [

    // ===== Matemática · Áreas y perímetros =====
    minijuego({
      id: 'bk-pinguinos-area-perimetro', numero: 'A1', titulo: 'Los primos de Pipo', corto: '¿Área o perímetro?', subtitulo: 'Minijuego', mapa: 'm-ice',
      icono: '🐧', personaje: 'pipo',
      gancho: 'Pipo invitó a sus primos y cada uno trae una tarea. ¿Hay que cubrir o rodear?',
      recompensa: 'Los pingüinos vuelven a sus colonias y la base queda en orden.',
      lugar: 'Costa de la base', objetivo: 'Decidir si cada tarea pide calcular un área o un perímetro.',
      clase: ['matematica', 'geometria', 'perimetros', PRIMARIA], dificultad: 1, minutos: 6,
      etiquetas: ['minijuego', 'area', 'perimetro'],
      ubicaciones: [u('matematica', 'areas', 'EBI', [5, 6]), u('matematica', 'areas', 'EBI', [7])],
      curriculo: 'anep-ebi-matematica-t4-g5g6',
      aria: 'Pipo invitó a sus primos y la base se llenó de pingüinos con tareas. Mandalos a su colonia antes de que se pasen.',
      historia: 'Cada pingüino trae un trabajo para hacer en la base. Si hay que cubrir toda una superficie es área. Si hay que recorrer el borde es perímetro.',
      pista: 'Preguntate: ¿voy a tapar todo el espacio o solo a dar la vuelta por el borde?',
      colonias: [{key: 'area', label: 'Área: cubrir'}, {key: 'perimetro', label: 'Perímetro: rodear'}],
      pinguinos: {
        area: ['pintar el piso del comedor', 'alfombra para el dormitorio', 'césped para el invernadero', 'baldosas de la cocina', 'lona para tapar el trineo', 'vidrio para una ventana', 'tela para una bandera', 'nieve a despejar en la pista'],
        perimetro: ['cerco para los perros', 'cinta alrededor de la torta', 'guirnalda en el borde del techo', 'zócalo de la habitación', 'marco para un cuadro', 'dar una vuelta corriendo a la pista', 'luces en el borde de la ventana', 'soga para marcar el helipuerto']
      },
      tanda: 10, errores: 3, segundos: 9
    }),

    problema({
      id: 'bk-pista-patinaje', numero: 'A2', titulo: 'La pista de Rulo', corto: 'Pista de patinaje', subtitulo: 'Fiesta', mapa: 'm-dorms',
      icono: '⛸️', personaje: 'rulo',
      gancho: 'Rulo quiere inundar el patio para patinar en la fiesta, pero hay una carpa en el medio.',
      recompensa: 'Se habilita la pista de patinaje para la fiesta del sábado.',
      lugar: 'Patio central', objetivo: 'Calcular la superficie de hielo de la pista sin la carpa.',
      clase: ['matematica', 'geometria', 'calculoAreas', PRIMARIA], dificultad: 1, minutos: 8,
      etiquetas: ['area', 'rectangulo', 'cuadrado', 'sustraccion-de-areas'],
      ubicaciones: [u('matematica', 'areas', 'EBI', [5, 6]), u('matematica', 'areas', 'EBI', [7])],
      curriculo: 'anep-ebi-matematica-t4-g5g6',
      variables: {L: [20, 24, 30, 36], A: [12, 15, 18], c: [3, 4, 5]},
      unidad: 'm²', respuesta: sub(mul(v('L'), v('A')), mul(v('c'), v('c'))), datos: ['L', 'A', 'c'],
      aria: 'Rulo necesita saber cuánto hielo hacer. Si se pasa con el agua, inunda los dormitorios.',
      historia: 'Rulo quiere inundar el patio para que se congele y armar una pista de patinaje para la fiesta. El patio es un rectángulo de {L} m por {A} m, pero en el medio quedó la carpa de los trineos: un cuadrado de {c} m de lado que no se puede mover.',
      desafio: '¿Cuántos metros cuadrados de hielo van a tener para patinar?',
      pista: 'Calculá el área de todo el patio (largo por ancho) y restale el área de la carpa (lado por lado).',
      ejemplo: 'Ejemplo: 20*12 - 3*3',
      dibujo: [rect('primary', 110, 90, 480, 260), rect('accent', 300, 170, 100, 100), text('label', 350, 70, '{L} m'), text('label', 70, 225, '{A} m'),
        text('label', 350, 215, 'carpa'), text('label', 350, 245, '{c} m × {c} m'), circle('muted', 180, 150, 10), circle('muted', 520, 300, 10), text('muted', 350, 390, 'pista de hielo')]
    }),

    problema({
      id: 'bk-noche-pizza', numero: 'A3', titulo: 'Noche de pizza', corto: 'Noche de pizza', subtitulo: 'Comedor', mapa: 'm-kitchen',
      icono: '🍕', personaje: 'rulo',
      gancho: 'Dos pizzas redondas y una rectangular. ¿Cuánta pizza hay para la dotación?',
      recompensa: 'Noche de pizza asegurada: nadie se queda con hambre.',
      lugar: 'Cocina', objetivo: 'Calcular la superficie total de pizza con círculos y un rectángulo.',
      clase: ['matematica', 'geometria', 'calculoAreas', MEDIA], dificultad: 2, minutos: 10,
      etiquetas: ['area', 'circulo', 'rectangulo', 'radio-y-diametro'],
      ubicaciones: [u('matematica', 'areas', 'EBI', [7]), u('matematica', 'areas', 'EBI', [8])],
      curriculo: 'anep-ebi-matematica-t5-g7-areas',
      variables: {d: [20, 30, 40], L: [30, 40], A: [20, 25]}, constantes: [{name: 'pi', value: 3}], derivadas: [{name: 'r', expression: div(v('d'), number(2))}],
      unidad: 'cm²', respuesta: add(mul(number(2), mul(v('pi'), mul(v('r'), v('r')))), mul(v('L'), v('A'))),
      datos: ['pi', 'r', 'L', 'A'], otrosDatos: [['pi', 'd', 'L', 'A']],
      aria: 'Es noche de pizza y Pipo jura que la rectangular es la más grande. Hagamos las cuentas.',
      historia: 'Rulo hornea 2 pizzas redondas de {d} cm de diámetro y una pizza rectangular de {L} cm por {A} cm. Usen π ≈ {pi}.',
      desafio: '¿Cuántos cm² de pizza hay en total?',
      pista: 'El área del círculo es π por radio por radio, y el radio es la mitad del diámetro. No te olvides de que son 2 pizzas redondas.',
      ejemplo: 'Ejemplo: 2*3*10*10 + 30*20',
      dibujo: [circle('primary', 150, 120, 75), line('accent', 75, 120, 225, 120), text('label', 150, 110, '{d} cm'),
        circle('primary', 150, 305, 75), line('accent', 75, 305, 225, 305), text('label', 150, 295, '{d} cm'),
        rect('primary', 340, 130, 300, 190), text('label', 490, 115, '{L} cm'), text('label', 685, 230, '{A} cm'), text('muted', 490, 360, 'π ≈ {pi}')]
    }),

    preguntas({
      id: 'bk-quien-tiene-razon-areas', numero: 'A4', titulo: '¿Quién tiene razón?', corto: 'Discusión de áreas', subtitulo: 'Debate', mapa: 'm-workshop',
      icono: '⚖️', personaje: 'todos',
      gancho: 'En la base nadie se pone de acuerdo con las áreas. Vos sos el juez.',
      recompensa: 'Se termina la discusión y vuelve la paz a la base.',
      lugar: 'Taller', objetivo: 'Resolver discusiones sobre áreas y perímetros.',
      clase: ['matematica', 'geometria', 'calculoAreas', MEDIA], dificultad: 2, minutos: 6,
      etiquetas: ['area', 'perimetro', 'unidades', 'razonamiento'],
      ubicaciones: [u('matematica', 'areas', 'EBI', [6]), u('matematica', 'areas', 'EBI', [7, 8])],
      curriculo: 'anep-ebi-matematica-t4-g5g6',
      aria: 'Se armó una discusión sobre áreas y nadie se pone de acuerdo. Vos sos el juez.',
      pista: 'Hacé un dibujo rápido con números fáciles y calculá las dos cosas antes de elegir.',
      preguntas: [
        q('Tano duplicó el lado de un panel solar cuadrado. Rulo dice que ahora tiene el doble de área. Pipo grazna que tiene cuatro veces más.', '¿Quién tiene razón?', ['Rulo: el doble', 'Pipo: cuatro veces más', 'Ninguno: queda igual', 'Los dos, depende del panel'], 2),
        q('Hay que poner un cerco alrededor del corral de los perros de trineo. Rulo quiere calcular el área y Tano el perímetro.', '¿Quién tiene razón?', ['Rulo: el área', 'Tano: el perímetro', 'Ninguno: hay que calcular el volumen', 'Ninguno: hay que medir la diagonal'], 2),
        q('Rulo tiene dos manteles: uno de 4 m por 9 m y otro cuadrado de 6 m de lado. La Dra. Sosa dice que el cuadrado tapa más mesa.', '¿Qué mantel cubre más?', ['El de 4 m por 9 m', 'El cuadrado de 6 m', 'Los dos cubren lo mismo', 'No se puede saber'], 3),
        q('Un triángulo y un rectángulo tienen la misma base y la misma altura. Pipo dice que el triángulo es más grande porque es más puntiagudo.', '¿Cómo es el área del triángulo comparada con la del rectángulo?', ['Igual', 'El doble', 'La mitad', 'La cuarta parte'], 3),
        q('A.R.I.A. tiene que pasar el piso del laboratorio de metros cuadrados a centímetros cuadrados. Tano dice que alcanza con multiplicar por 100.', '¿Cuántos cm² hay en 1 m²?', ['100', '1000', '10 000', '1 000 000'], 3)
      ]
    }),

    problema({
      id: 'bk-vela-trineo', numero: 'A5', titulo: 'El trineo a vela', corto: 'Vela del trineo', subtitulo: 'Hangar', mapa: 'm-hangar',
      icono: '⛵', personaje: 'tano',
      gancho: 'Tano le pone una vela al trineo para que el viento lo lleve. Falta un lado: Pitágoras al rescate.',
      recompensa: 'El trineo a vela sale a recorrer el glaciar.',
      lugar: 'Hangar', objetivo: 'Encontrar un cateto con Pitágoras y calcular el área de un triángulo rectángulo.',
      clase: ['matematica', 'geometria', 'pitagoras', MEDIA], dificultad: 4, minutos: 12,
      etiquetas: ['area', 'triangulo', 'teorema-de-pitagoras'],
      ubicaciones: [u('matematica', 'areas', 'EBI', [9])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      variables: {k: [1, 2, 3, 4]},
      derivadas: [{name: 'a', expression: mul(number(3), v('k'))}, {name: 'b', expression: mul(number(4), v('k'))}, {name: 'c', expression: mul(number(5), v('k'))}],
      unidad: 'm²', respuesta: div(mul(v('a'), v('b')), number(2)), datos: ['a', 'b'],
      aria: 'Tano quiere comprar la lona justa para la vela. Si sobra, Rulo la usa de mantel.',
      historia: 'Tano le puso una vela al trineo para que el viento lo empuje por el hielo. La vela es un triángulo rectángulo: el mástil (un cateto) mide {a} m y el borde más largo (la hipotenusa) mide {c} m. Nadie midió el otro cateto, el de abajo.',
      desafio: '¿Cuántos metros cuadrados de lona tiene la vela?',
      pista: 'Primero encontrá el cateto que falta con Pitágoras: hipotenusa al cuadrado es igual a la suma de los cuadrados de los catetos. Después, el área es cateto por cateto dividido 2.',
      ejemplo: 'Ejemplo: 6*8/2',
      dibujo: [poly('primary', [[230, 360], [230, 70], [500, 360]]), line('accent', 230, 70, 230, 360), rect('muted', 230, 335, 25, 25),
        line('muted', 150, 375, 580, 375), text('label', 190, 220, '{a} m'), text('label', 400, 200, '{c} m'), text('label', 365, 395, '¿?')]
    }),

    // ===== Matemática · Funciones de segundo grado =====
    minijuego({
      id: 'bk-pinguinos-parabolas', numero: 'F1', titulo: '¿Sonríe o frunce?', corto: 'Sonríe o frunce', subtitulo: 'Minijuego', mapa: 'm-meteo',
      icono: '😀', personaje: 'pipo',
      gancho: 'Cada pingüino lleva una función. ¿Su parábola sonríe, frunce el ceño o ni siquiera es parábola?',
      recompensa: 'Pipo aprende a leer parábolas y deja de hacer berrinche.',
      lugar: 'Estación meteorológica', objetivo: 'Reconocer la abertura de una parábola por el signo del término cuadrático.',
      clase: ['matematica', 'algebra', 'funcionesCuadraticas', MEDIA], dificultad: 3, minutos: 6,
      etiquetas: ['minijuego', 'parabola', 'concavidad'],
      ubicaciones: [u('matematica', 'funciones-cuadraticas', 'EBI', [9]), u('matematica', 'funciones-cuadraticas', 'EMS', [1])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      aria: 'Los pingüinos se pusieron a escribir funciones en la nieve. Ordenalos antes de que se pasen.',
      historia: 'Cada pingüino lleva una función. Si su parábola sonríe (ramas hacia arriba) va a una colonia, si frunce el ceño (ramas hacia abajo) va a otra, y si ni siquiera es una parábola, a la tercera.',
      pista: 'Desarrollá si hace falta y mirá el número que multiplica a x²: positivo sonríe, negativo frunce. Si no hay x², no es parábola.',
      colonias: [{key: 'arriba', label: 'Sonríe: ramas arriba'}, {key: 'abajo', label: 'Frunce: ramas abajo'}, {key: 'recta', label: 'No es parábola'}],
      pinguinos: {
        arriba: ['y = x²', 'y = 3x² − 1', 'y = x² + 5x', 'y = (x − 1)(x + 4)', 'y = 0,5x² + 2', 'y = 2x² − 8x'],
        abajo: ['y = −x²', 'y = −2x² + 3', 'y = 4x − x²', 'y = −(x − 3)²', 'y = 1 − x²', 'y = −0,5x² + x'],
        recta: ['y = 2x + 1', 'y = −3x', 'y = 5', 'y = x − 7', 'y = 4 − x']
      },
      tanda: 10, errores: 2, segundos: 10
    }),

    problema({
      id: 'bk-bengala-rescate', numero: 'F2', titulo: 'Bengala de rescate', corto: 'Bengala de rescate', subtitulo: 'Rescate', mapa: 'm-comms',
      icono: '🎆', personaje: 'aria',
      gancho: 'El equipo de la Dra. Sosa se perdió en la niebla. ¿Hasta dónde sube la bengala?',
      recompensa: 'El equipo ve la bengala y vuelve sano y salvo.',
      lugar: 'Torre de comunicaciones', objetivo: 'Calcular la altura máxima de un tiro vertical con el vértice de la parábola.',
      clase: ['matematica', 'algebra', 'funcionesCuadraticas', MEDIA], dificultad: 3, minutos: 10,
      etiquetas: ['parabola', 'vertice', 'altura-maxima', 'tiro-vertical'],
      ubicaciones: [u('matematica', 'funciones-cuadraticas', 'EBI', [9]), u('matematica', 'funciones-cuadraticas', 'EMS', [1]), u('fisica', 'movimiento', 'EMS', [1])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      variables: {vel: [20, 30, 40, 50]},
      unidad: 'm', respuesta: div(mul(v('vel'), v('vel')), number(20)), datos: ['vel'],
      aria: '¡El equipo de la Dra. Sosa se perdió en la niebla! Voy a lanzar una bengala, pero necesito saber si sube por encima de la niebla.',
      historia: 'A.R.I.A. lanza una bengala hacia arriba. Su altura, en metros, a los t segundos es h(t) = {vel}t − 5t².',
      desafio: '¿Cuál es la altura máxima que alcanza la bengala?',
      pista: 'La parábola tiene las ramas hacia abajo, así que el máximo está en el vértice. Buscá cuándo la altura vale 0 (las dos raíces): el vértice está justo en el medio, y ahí calculás la altura.',
      ejemplo: 'Ejemplo: 30*3 - 5*3*3',
      dibujo: [line('muted', 100, 380, 620, 380), line('muted', 120, 400, 120, 50), arco('accent', 120, 580, 380, 290), line('primary', 350, 90, 350, 380),
        circle('danger', 350, 90, 9), text('label', 350, 60, '¿altura máxima?'), text('label', 575, 150, 'h(t) = {vel}t − 5t²'), text('muted', 640, 395, 't'), text('muted', 100, 60, 'h')]
    }),

    problema({
      id: 'bk-catapulta-nieve', numero: 'F3', titulo: 'Guerra de bolas de nieve', corto: 'Catapulta de nieve', subtitulo: 'Invernadero', mapa: 'm-green',
      icono: '❄️', personaje: 'tano',
      gancho: 'La catapulta de Tano dispara siguiendo una parábola. ¿Dónde está la bandera enemiga?',
      recompensa: 'La base gana la guerra de bolas de nieve contra los vecinos.',
      lugar: 'Detrás del invernadero', objetivo: 'Encontrar la raíz de una función cuadrática dada en forma canónica.',
      clase: ['matematica', 'algebra', 'funcionesCuadraticas', MEDIA], dificultad: 4, minutos: 10,
      etiquetas: ['parabola', 'raices', 'forma-canonica'],
      ubicaciones: [u('matematica', 'funciones-cuadraticas', 'EBI', [9]), u('matematica', 'funciones-cuadraticas', 'EMS', [1])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      variables: {d: [5, 6, 7, 8], r: [3, 4, 5]}, derivadas: [{name: 'H', expression: mul(v('r'), v('r'))}],
      unidad: 'm', respuesta: add(v('d'), v('r')), datos: ['d', 'r'],
      aria: 'Guerra de bolas de nieve contra la base vecina. Tano calibró la catapulta, pero no sabe dónde apuntar.',
      historia: 'La bola de la catapulta sigue la parábola y = −(x − {d})² + {H}, con x e y en metros. La bandera enemiga está justo donde la bola vuelve a tocar el suelo, del lado más lejano.',
      desafio: '¿A qué distancia x está la bandera enemiga?',
      pista: 'La bola toca el suelo cuando y = 0. Pasá el número suelto al otro lado y pensá qué número al cuadrado da ese valor. Hay dos raíces: la bandera está en la más grande.',
      ejemplo: 'Ejemplo: 6 + 4',
      dibujo: [line('muted', 60, 370, 660, 370), arco('accent', 140, 560, 370, 250), circle('primary', 350, 120, 12), text('label', 350, 95, 'vértice'),
        line('danger', 560, 370, 560, 250), poly('danger', [[560, 250], [620, 270], [560, 290]]), rect('primary', 90, 330, 60, 40), text('label', 560, 400, 'x = ¿?'), text('label', 350, 240, 'y = −(x − {d})² + {H}')]
    }),

    preguntas({
      id: 'bk-parabolas-base', numero: 'F4', titulo: 'Parábolas por toda la base', corto: 'Parábolas en la base', subtitulo: 'Laboratorio', mapa: 'm-lab',
      icono: '🔐', personaje: 'sosa',
      gancho: 'La Dra. Sosa escondió parábolas por toda la base. Si las descifrás, se abre el laboratorio.',
      recompensa: 'Se abre la puerta del laboratorio.',
      lugar: 'Laboratorio', objetivo: 'Leer abertura, raíces, vértice y corte con el eje y de una parábola.',
      clase: ['matematica', 'algebra', 'funcionesCuadraticas', MEDIA], dificultad: 3, minutos: 8,
      etiquetas: ['parabola', 'raices', 'vertice', 'ordenada-al-origen'],
      ubicaciones: [u('matematica', 'funciones-cuadraticas', 'EBI', [9]), u('matematica', 'funciones-cuadraticas', 'EMS', [1])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      aria: 'La Dra. Sosa dejó parábolas escritas por toda la base. Cada una es una pista de la clave del laboratorio.',
      pista: 'Mirá el signo del número que acompaña a x² para la abertura, igualá a cero para las raíces y poné x = 0 para el corte con el eje y.',
      preguntas: [
        q('Pipo salta de un témpano a otro siguiendo la curva y = −x² + 4x.', '¿Hacia dónde abren las ramas de esa parábola?', ['Hacia arriba', 'Hacia abajo', 'Hacia la derecha', 'No es una parábola'], 2),
        q('La rampa de los trineos sigue la curva y = (x − 2)(x + 3).', '¿En qué valores de x corta al eje x?', ['x = 2 y x = 3', 'x = −2 y x = 3', 'x = 2 y x = −3', 'x = −2 y x = −3'], 3),
        q('La cúpula del observatorio, dada vuelta, tiene la forma y = x² − 9.', '¿Cuál es su vértice?', ['(0, −9)', '(−9, 0)', '(3, 0)', '(0, 9)'], 1),
        q('Rulo dibujó y = x² + 3x + 5 con chocolate sobre una torta.', '¿En qué punto corta al eje y?', ['(0, 3)', '(0, 5)', '(5, 0)', '(3, 5)'], 2),
        q('Tano compara dos antenas parabólicas: una con forma y = 2x² y otra con forma y = x².', '¿Cuál es más cerrada (más angosta)?', ['y = x²', 'Son iguales', 'y = 2x²', 'Depende del valor de x'], 3)
      ]
    }),

    // ===== Juegos de la base: Ordená y ejecutá =====
    ordenar({
      id: 'bk-ordena-esclusa', numero: 'O1', titulo: 'El código de la esclusa', corto: 'Ecuación de 2.º grado', subtitulo: 'Ordená y ejecutá', mapa: 'm-workshop',
      icono: '🔢', personaje: 'tano',
      gancho: 'La esclusa del muelle se abre con la solución de una ecuación, pero los pasos se mezclaron.',
      recompensa: 'La esclusa se abre y entra el barco de abastecimiento.',
      fuente: 'Examen de 3.er año, Liceo de Atlántida N.º 1 (3/2/2017): resolver x² + 7x = −10.',
      lugar: 'Muelle', objetivo: 'Ordenar los pasos para resolver una ecuación de segundo grado por factorización.',
      clase: ['matematica', 'algebra', 'ecuaciones', MEDIA], dificultad: 3, minutos: 6,
      etiquetas: ['ordenar', 'ecuacion-segundo-grado', 'factorizacion', 'producto-nulo'],
      ubicaciones: [u('matematica', 'ecuaciones', 'EBI', [9])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      aria: 'Tano programó la esclusa para que se abra con la solución de x² + 7x = −10, pero se le mezclaron los pasos.',
      historia: 'Ordená los pasos para resolver x² + 7x = −10. La máquina los ejecuta de arriba hacia abajo y se traba en el primero que esté fuera de lugar.',
      pista: 'Para usar que un producto da 0, primero la ecuación tiene que estar igualada a 0.',
      pasos: [
        ['x² + 7x = −10', 'Se parte de la ecuación tal como vino.'],
        ['x² + 7x + 10 = 0', 'Para usar el producto nulo, primero todo tiene que quedar igualado a 0: el −10 pasa sumando.'],
        ['(x + 2)(x + 5) = 0', 'Recién con la ecuación igualada a 0 se factoriza: 2 y 5 suman 7 y multiplican 10.'],
        ['x + 2 = 0  o  x + 5 = 0', 'Si un producto da 0, alguno de los factores vale 0.'],
        ['x = −2  o  x = −5', 'Al final se despeja cada factor.']
      ]
    }),

    ordenar({
      id: 'bk-ordena-antenas', numero: 'O2', titulo: 'Las dos antenas', corto: 'Sistema por sustitución', subtitulo: 'Ordená y ejecutá', mapa: 'm-comms',
      icono: '📡', personaje: 'aria',
      gancho: 'Dos antenas tienen que apuntar al mismo punto. Lo dice un sistema de ecuaciones.',
      recompensa: 'Las antenas se alinean y vuelve la señal con el continente.',
      fuente: 'Examen de 3.er año, Liceo de Atlántida N.º 1 (3/2/2015): resolver 8x − 5y = 13 y −x + y = −5.',
      lugar: 'Sala de comunicaciones', objetivo: 'Ordenar los pasos para resolver un sistema de dos ecuaciones por sustitución.',
      clase: ['matematica', 'algebra', 'sistemas', MEDIA], dificultad: 3, minutos: 6,
      etiquetas: ['ordenar', 'sistemas', 'sustitucion'],
      ubicaciones: [u('matematica', 'ecuaciones', 'EBI', [9])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      aria: 'Las dos antenas tienen que apuntar al punto que cumple las dos ecuaciones. Armá el programa que lo calcula.',
      historia: 'Resolvé el sistema 8x − 5y = 13 y −x + y = −5 por sustitución, ordenando los pasos.',
      pista: 'Primero se despeja la incógnita más fácil. Después se reemplaza en la otra ecuación.',
      pasos: [
        ['y = x − 5', 'Primero se despeja la incógnita más fácil: de −x + y = −5 sale y = x − 5.'],
        ['8x − 5(x − 5) = 13', 'Después se sustituye esa y en la otra ecuación.'],
        ['3x + 25 = 13', 'Se aplica la distributiva: 8x − 5x + 25. Ojo: −5 por −5 da +25.'],
        ['x = −4', 'Se despeja x: 3x = 13 − 25 = −12, así que x = −4.'],
        ['y = −9', 'Recién con x se calcula y: y = −4 − 5 = −9.']
      ]
    }),

    ordenar({
      id: 'bk-ordena-tobogan', numero: 'O3', titulo: 'La cima del tobogán de hielo', corto: 'Vértice de la parábola', subtitulo: 'Ordená y ejecutá', mapa: 'm-ice',
      icono: '🛷', personaje: 'pipo',
      gancho: 'Pipo quiere saber dónde está la cima del tobogán antes de tirarse.',
      recompensa: 'Pipo se tira del tobogán y la dotación aplaude.',
      fuente: 'Examen de 3.er año, Liceo de Atlántida N.º 1 (21/9/2017): hallar el vértice de f(x) = (5 − 2x)(x + 3).',
      lugar: 'Pista de hielo', objetivo: 'Ordenar los pasos para hallar el vértice de una parábola a partir de sus raíces.',
      clase: ['matematica', 'algebra', 'funcionesCuadraticas', MEDIA], dificultad: 4, minutos: 7,
      etiquetas: ['ordenar', 'parabola', 'raices', 'vertice'],
      ubicaciones: [u('matematica', 'funciones-cuadraticas', 'EBI', [9]), u('matematica', 'funciones-cuadraticas', 'EMS', [1])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      aria: 'El tobogán sigue la curva f(x) = (5 − 2x)(x + 3). Pipo no se tira hasta saber dónde está la cima.',
      historia: 'Hallá el vértice de f(x) = (5 − 2x)(x + 3) ordenando los pasos.',
      pista: 'El eje de simetría pasa justo por el medio de las dos raíces.',
      pasos: [
        ['5 − 2x = 0  o  x + 3 = 0', 'Las raíces salen de igualar cada factor a 0.'],
        ['Raíces: x = 5/2 y x = −3', 'Se despeja cada factor: 2x = 5 da x = 5/2, y x + 3 = 0 da x = −3.'],
        ['Eje: x = −1/4', 'El eje pasa por el punto medio de las raíces: (5/2 − 3) ÷ 2 = −1/4. Hacen falta las raíces antes.'],
        ['f(−1/4) = 11/2 · 11/4', 'La altura del vértice es la imagen del eje: 5 − 2(−1/4) = 11/2 y −1/4 + 3 = 11/4.'],
        ['Vértice: (−1/4 ; 121/8)', 'Se termina la cuenta: 11/2 · 11/4 = 121/8.']
      ]
    }),

    ordenar({
      id: 'bk-ordena-antartida', numero: 'O4', titulo: 'La Antártida en el tiempo', corto: 'Línea de tiempo antártica', subtitulo: 'Ordená y ejecutá', mapa: 'm-dorms',
      icono: '🧭', personaje: 'aria',
      gancho: 'Se desordenó el archivo de la base. ¿Qué pasó primero en la Antártida?',
      recompensa: 'El archivo queda en orden y aparece la foto de la inauguración de la Base Artigas.',
      fuente: 'Armada para CRIOS con fechas conocidas (1820, 1911, 1959, 1984); no sale de un examen.',
      lugar: 'Archivo de la base', objetivo: 'Ordenar hechos de la historia antártica del más antiguo al más reciente.',
      clase: ['historia', 'antartida', 'exploracion', MEDIA], dificultad: 1, minutos: 5,
      etiquetas: ['ordenar', 'linea-de-tiempo', 'antartida', 'tratado-antartico'],
      ubicaciones: [u('historia', 'antartida', 'EBI', [7])],
      curriculo: 'anep-ebi-historia-t5-g7',
      aria: 'Se cayó el archivo y se mezclaron las fichas. Ordenalas del hecho más antiguo al más reciente.',
      historia: 'Ordená estos hechos del más antiguo al más reciente. Cada vez que uno queda bien, aparece su año.',
      pista: 'Primero hubo que ver el continente, después explorarlo, después ponerse de acuerdo y recién ahí instalar bases.',
      pasos: [
        ['Primeros avistamientos del continente', 'Todo empieza cuando se avista el continente, en 1820.', '1820'],
        ['Amundsen llega al Polo Sur', 'La exploración vino antes que los acuerdos: Amundsen llegó al Polo Sur en 1911.', '1911'],
        ['Se firma el Tratado Antártico', 'El Tratado Antártico se firmó en 1959, después de la etapa de exploración.', '1959'],
        ['Uruguay inaugura la Base Artigas', 'La base uruguaya se inauguró en 1984, cuando Uruguay ya era parte del Tratado.', '1984']
      ]
    }),

    // ===== Juegos de la base: Repartí en la base =====
    repartir({
      id: 'bk-reparti-escuadras', numero: 'R1', titulo: 'Las escuadras del taller', corto: '¿Es rectángulo?', subtitulo: 'Repartí en la base', mapa: 'm-workshop',
      icono: '📐', personaje: 'tano',
      gancho: 'Tano solo puede usar escuadras con ángulo recto. ¿Cuáles sirven?',
      recompensa: 'Tano arma el estante del taller con las escuadras buenas.',
      fuente: 'El triángulo 20 · 21 · 29 es del examen de 3.er año del Liceo de Atlántida N.º 1 (3/2/2017). Los otros se agregaron para el juego.',
      lugar: 'Taller', objetivo: 'Usar el teorema de Pitágoras para decidir si un triángulo es rectángulo.',
      clase: ['matematica', 'geometria', 'pitagoras', MEDIA], dificultad: 3, minutos: 6,
      etiquetas: ['repartir', 'pitagoras', 'triangulo-rectangulo'],
      ubicaciones: [u('matematica', 'areas', 'EBI', [9])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      aria: 'En el taller hay escuadras de todas las medidas, en cm. Tano necesita separar las que tienen ángulo recto.',
      historia: 'Separá los triángulos en rectángulos y no rectángulos. Las medidas de sus lados están en cm.',
      pista: 'Elevá al cuadrado los dos lados más chicos y sumalos. Si da el cuadrado del lado mayor, es rectángulo.',
      modulos: [['rectangulo', 'Rectángulo', 'El cuadrado del lado mayor es igual a la suma de los cuadrados de los otros dos.'], ['no-rectangulo', 'No rectángulo', 'No se cumple el teorema de Pitágoras.']],
      cosas: [
        ['20 · 21 · 29', 'rectangulo', '20² + 21² = 400 + 441 = 841 = 29²: es rectángulo. Es el triángulo del examen.'],
        ['3 · 4 · 5', 'rectangulo', '9 + 16 = 25 = 5²: es rectángulo.'],
        ['4 · 5 · 6', 'no-rectangulo', '16 + 25 = 41 y 6² = 36: no es rectángulo.'],
        ['5 · 12 · 13', 'rectangulo', '25 + 144 = 169 = 13²: es rectángulo.'],
        ['6 · 8 · 11', 'no-rectangulo', '36 + 64 = 100 y 11² = 121: no es rectángulo.'],
        ['7 · 24 · 25', 'rectangulo', '49 + 576 = 625 = 25²: es rectángulo.'],
        ['5 · 5 · 7', 'no-rectangulo', '25 + 25 = 50 y 7² = 49: casi, pero no es rectángulo.']
      ]
    }),

    repartir({
      id: 'bk-reparti-deposito', numero: 'R2', titulo: 'El depósito del laboratorio', corto: 'Sistemas materiales', subtitulo: 'Repartí en la base', mapa: 'm-lab',
      icono: '🧪', personaje: 'sosa',
      gancho: 'La Dra. Sosa quiere el depósito ordenado: sustancias simples, compuestas y mezclas.',
      recompensa: 'El depósito queda ordenado y la Dra. Sosa puede empezar su experimento.',
      fuente: 'Armada para CRIOS; no sale de un examen.',
      lugar: 'Laboratorio', objetivo: 'Distinguir sustancias simples, sustancias compuestas y mezclas.',
      clase: ['quimica', 'materia', 'sistemasMateriales', MEDIA], dificultad: 2, minutos: 6,
      etiquetas: ['repartir', 'sustancia-simple', 'sustancia-compuesta', 'mezcla'],
      ubicaciones: [u('quimica', 'sistemas-materiales', 'EBI', [9])],
      curriculo: 'anep-ebi-quimica-t6-g9',
      aria: 'Llegó el pedido del laboratorio y quedó todo mezclado en la mesa. Guardá cada material en su estante.',
      historia: 'Guardá cada material en el estante correcto: sustancia simple, sustancia compuesta o mezcla.',
      pista: 'Mirá la fórmula: si tiene un solo elemento es simple, si tiene varios en proporción fija es compuesta. Si son varias sustancias juntas, es mezcla.',
      modulos: [['simple', 'Sustancia simple', 'Átomos de un solo elemento.'], ['compuesta', 'Sustancia compuesta', 'Átomos de dos o más elementos, en proporción fija.'], ['mezcla', 'Mezcla', 'Dos o más sustancias juntas, que se pueden separar sin reacción química.']],
      cosas: [
        ['Oxígeno · O₂', 'simple', 'O₂ tiene dos átomos, pero los dos son del mismo elemento, el oxígeno: es una sustancia simple.'],
        ['Agua pura · H₂O', 'compuesta', 'H₂O tiene átomos de hidrógeno y de oxígeno en proporción fija: sustancia compuesta.'],
        ['Helio · He', 'simple', 'El helio tiene átomos de un solo elemento: sustancia simple.'],
        ['Sal · NaCl', 'compuesta', 'NaCl tiene sodio y cloro: sustancia compuesta.'],
        ['Dióxido de carbono · CO₂', 'compuesta', 'CO₂ tiene carbono y oxígeno: sustancia compuesta.'],
        ['Hierro · Fe', 'simple', 'El hierro metálico tiene átomos de un solo elemento: sustancia simple.'],
        ['Aire', 'mezcla', 'El aire es nitrógeno, oxígeno, argón y otros gases juntos: es una mezcla.'],
        ['Agua de mar', 'mezcla', 'El agua de mar es agua con sales disueltas, que se separan al evaporarla: mezcla.'],
        ['Bronce', 'mezcla', 'El bronce es cobre con estaño, una aleación: es una mezcla, aunque parezca un solo material.']
      ]
    }),

    repartir({
      id: 'bk-reparti-tanques', numero: 'R3', titulo: 'Los tanques de reserva', corto: 'Iónico o covalente', subtitulo: 'Repartí en la base', mapa: 'm-lab',
      icono: '⚗️', personaje: 'sosa',
      gancho: 'Cada sustancia va a un tanque según su enlace. Si se mezclan, la Dra. Sosa se enoja.',
      recompensa: 'Los tanques de reserva quedan cargados.',
      fuente: 'Ozono, azufre (S₈) y dióxido de azufre son de la Olimpíada Argentina de Química, Intercolegial nivel 1 (2025). Las otras sustancias se agregaron para el juego.',
      lugar: 'Laboratorio', objetivo: 'Clasificar sustancias según su enlace: iónico o covalente.',
      clase: ['quimica', 'atomo', 'enlaces', MEDIA], dificultad: 3, minutos: 6,
      etiquetas: ['repartir', 'enlace-ionico', 'enlace-covalente'],
      ubicaciones: [u('quimica', 'enlaces', 'EBI', [9]), u('quimica', 'enlaces', 'EMS', [1])],
      curriculo: 'anep-ebi-quimica-t6-g9',
      aria: 'Hay que cargar los tanques de reserva. Cada sustancia va al tanque de su tipo de enlace.',
      historia: 'Clasificá cada sustancia según su enlace: iónico (un metal con un no metal) o covalente (no metales).',
      pista: 'Buscá si hay un metal en la fórmula. Metal con no metal es iónico; solo no metales es covalente.',
      modulos: [['ionico', 'Iónico', 'Un metal le cede electrones a un no metal.'], ['covalente', 'Covalente', 'No metales que comparten electrones.']],
      cosas: [
        ['Ozono · O₃', 'covalente', 'O₃ son solo átomos de oxígeno, un no metal: comparten electrones. Covalente.'],
        ['Azufre · S₈', 'covalente', 'S₈ son átomos de azufre, un no metal: covalente.'],
        ['Sal · NaCl', 'ionico', 'El sodio es metal y el cloro no metal: el sodio le cede un electrón al cloro. Iónico.'],
        ['Óxido de magnesio · MgO', 'ionico', 'Magnesio (metal) y oxígeno (no metal): iónico.'],
        ['Agua · H₂O', 'covalente', 'Hidrógeno y oxígeno son no metales: covalente.'],
        ['Dióxido de azufre · SO₂', 'covalente', 'Azufre y oxígeno son no metales: covalente.'],
        ['Bromuro de potasio · KBr', 'ionico', 'Potasio (metal) y bromo (no metal): iónico.']
      ]
    }),

    repartir({
      id: 'bk-reparti-energia-celula', numero: 'R4', titulo: 'La energía de la base', corto: 'Anabolismo o catabolismo', subtitulo: 'Repartí en la base', mapa: 'm-green',
      icono: '🧬', personaje: 'sosa',
      gancho: 'Como la base, la célula arma y desarma cosas. ¿Qué procesos arman y cuáles rompen?',
      recompensa: 'La Dra. Sosa termina su póster del metabolismo.',
      fuente: 'Fotosíntesis, glucólisis y oxidación de la glucosa son del examen de Biología de la Olimpiada Universitaria del Conocimiento, UNAM (2023). Los otros procesos se agregaron para el juego.',
      lugar: 'Invernadero', objetivo: 'Distinguir procesos anabólicos y catabólicos.',
      clase: ['biologia', 'celula', 'metabolismo', BACH], dificultad: 3, minutos: 6,
      etiquetas: ['repartir', 'anabolismo', 'catabolismo', 'metabolismo'],
      ubicaciones: [u('biologia', 'metabolismo', 'EMS', [2])],
      curriculo: 'anep-ems-biologia-t8-g2',
      aria: 'La Dra. Sosa está armando un póster sobre cómo la célula maneja la energía. Ayudala a separar los procesos.',
      historia: 'Separá los procesos: ¿arman moléculas grandes o las rompen?',
      pista: 'Si el proceso une piezas para formar algo más grande, gasta energía: es anabolismo. Si parte algo grande, libera energía: es catabolismo.',
      modulos: [['anabolismo', 'Anabolismo', 'Arma moléculas grandes a partir de pequeñas. Gasta energía.'], ['catabolismo', 'Catabolismo', 'Rompe moléculas grandes en pequeñas. Libera energía.']],
      cosas: [
        ['Fotosíntesis', 'anabolismo', 'Arma glucosa a partir de CO₂ y agua: anabolismo.'],
        ['Glucólisis', 'catabolismo', 'Rompe la glucosa en dos moléculas más chicas: catabolismo.'],
        ['Oxidación de la glucosa', 'catabolismo', 'Rompe la glucosa para obtener energía: catabolismo.'],
        ['Síntesis de proteínas', 'anabolismo', 'Une aminoácidos para formar una proteína: anabolismo.'],
        ['Digestión del almidón', 'catabolismo', 'Parte el almidón en glucosas: catabolismo.'],
        ['Formación de glucógeno', 'anabolismo', 'Une muchas glucosas para guardarlas: anabolismo.']
      ]
    }),

    // ===== Juegos de la base: La escoba =====
    escoba({
      id: 'bk-escoba-del-1', numero: 'E1', titulo: 'La escoba del 1', corto: 'Fracciones que suman 1', subtitulo: 'La escoba', mapa: 'm-kitchen',
      icono: '🧹', personaje: 'rulo',
      gancho: 'Rulo juega a la escoba en la cocina, pero con fracciones. Hay que llegar justo a 1.',
      recompensa: 'Rulo reparte la torta en porciones justas.',
      fuente: 'Inspirada en «La escoba del 1» de Uruguay Educa. Las manos se armaron para CRIOS.',
      lugar: 'Cocina', objetivo: 'Sumar fracciones y decimales hasta llegar exactamente a 1.',
      clase: ['matematica', 'numeros', 'fracciones', PRIMARIA], dificultad: 2, minutos: 6,
      etiquetas: ['escoba', 'fracciones', 'decimales', 'suma'],
      ubicaciones: [u('matematica', 'fracciones', 'EBI', [5, 6]), u('matematica', 'fracciones', 'EBI', [7])],
      curriculo: 'anep-ebi-matematica-t4-g5g6',
      aria: 'Rulo te desafió a la escoba del 1. Tu carta más las de la mesa tienen que sumar exactamente 1.',
      historia: 'Juntá tu carta con cartas de la mesa para que sumen exactamente 1. Hay fracciones y decimales mezclados.',
      pista: 'Pasá todo a un mismo denominador. Por ejemplo, 0,25 es 1/4 y 0,5 es 1/2.',
      modo: 'numero', objetivoValor: '1', objetivoTexto: '1',
      rondas: [
        [nro('1/2'), [nro('1/4'), nro('1/3'), nro('1/4'), nro('2/3'), nro('1/6'), nro('3/4')]],
        [nro('3/5'), [nro('1/5'), nro('3/10'), nro('1/2'), nro('1/10'), nro('3/4'), nro('2/10')]],
        [nro('0,25'), [nro('1/2'), nro('0,5'), nro('3/8'), nro('2/3'), nro('0,125'), nro('1/4')]]
      ]
    }),

    escoba({
      id: 'bk-escoba-compuestos', numero: 'E2', titulo: 'El laboratorio de compuestos', corto: 'Iones con carga 0', subtitulo: 'La escoba', mapa: 'm-lab',
      icono: '⚛️', personaje: 'sosa',
      gancho: 'La Dra. Sosa juega a la escoba con iones: gana quien arma un compuesto con carga 0.',
      recompensa: 'La Dra. Sosa guarda los compuestos en el estante.',
      fuente: 'Armada para CRIOS; no sale de un examen.',
      lugar: 'Laboratorio', objetivo: 'Combinar cationes y aniones para que la carga total sea 0 y escribir el compuesto.',
      clase: ['quimica', 'atomo', 'enlaces', MEDIA], dificultad: 3, minutos: 7,
      etiquetas: ['escoba', 'iones', 'compuestos-ionicos', 'formulas'],
      ubicaciones: [u('quimica', 'enlaces', 'EBI', [9]), u('quimica', 'enlaces', 'EMS', [1])],
      curriculo: 'anep-ebi-quimica-t6-g9',
      aria: 'En esta escoba no se suma a 15: la carga total tiene que dar 0. Si llegás, se forma un compuesto.',
      historia: 'Juntá tu ion con iones de la mesa para que la carga total sea 0. Se forma un compuesto con un tipo de catión y un tipo de anión.',
      pista: 'Sumá las cargas: cada + compensa un −. El Ca²⁺ necesita dos cargas negativas, por ejemplo dos Cl⁻.',
      modo: 'ion', objetivoTexto: 'carga total 0',
      rondas: [
        [ion('Na⁺', 1, 'Na'), [ion('Cl⁻', -1, 'Cl'), ion('O²⁻', -2, 'O'), ion('K⁺', 1, 'K'), ion('Ca²⁺', 2, 'Ca'), ion('Br⁻', -1, 'Br'), ion('S²⁻', -2, 'S')]],
        [ion('Ca²⁺', 2, 'Ca'), [ion('Cl⁻', -1, 'Cl'), ion('F⁻', -1, 'F'), ion('Cl⁻', -1, 'Cl'), ion('Na⁺', 1, 'Na'), ion('O²⁻', -2, 'O'), ion('Al³⁺', 3, 'Al')]],
        [ion('Al³⁺', 3, 'Al'), [ion('O²⁻', -2, 'O'), ion('Cl⁻', -1, 'Cl'), ion('O²⁻', -2, 'O'), ion('Al³⁺', 3, 'Al'), ion('Mg²⁺', 2, 'Mg'), ion('O²⁻', -2, 'O')]]
      ]
    }),

    escoba({
      id: 'bk-escoba-trineo', numero: 'E3', titulo: 'La bajada del trineo', corto: 'Conservación de la energía', subtitulo: 'La escoba', mapa: 'm-hangar',
      icono: '🛷', personaje: 'tano',
      gancho: 'El trineo baja la loma. ¿Con qué velocidad llega y cuánta energía se va en roce?',
      recompensa: 'Tano ajusta los frenos del trineo.',
      fuente: 'Armada para CRIOS; no sale de un examen.',
      lugar: 'Loma del hangar', objetivo: 'Usar la conservación de la energía con pérdidas por roce.',
      clase: ['fisica', 'energia', 'conservacion', MEDIA], dificultad: 4, minutos: 8,
      etiquetas: ['escoba', 'energia-potencial', 'energia-cinetica', 'roce'],
      ubicaciones: [u('fisica', 'energia', 'EBI', [9]), u('fisica', 'energia', 'EMS', [1])],
      curriculo: 'anep-ebi-fisica-t6-g9',
      aria: 'Tano largó el trineo desde la loma. Lo que tenía arriba tiene que aparecer abajo: en velocidad o en calor por roce.',
      historia: 'Trineo de 4 kg, g = 10 m/s². 1) Calculá la energía que tiene arriba: Ep = m·g·h (si arranca andando, sumá su Ec). 2) Elegí UNA velocidad de llegada (Ec = ½·m·v²) y el calor que se pierde por roce. 3) Lo de abajo tiene que sumar lo mismo que arriba.',
      instrucciones: 'Elegí una carta de velocidad y una de calor por roce. Cuando lo de abajo sume lo mismo que la energía de arriba, cantá ¡Escoba!',
      pista: 'Arriba, con h = 5 m y quieto, hay 4 · 10 · 5 = 200 J. Abajo, con v = 8 m/s, hay ½ · 4 · 64 = 128 J. ¿Cuánto falta para 200?',
      modo: 'energia', objetivoTexto: 'abajo = arriba (en J)',
      rondas: [
        [arriba('h = 5 m', 200, 'ARRANCA QUIETO'), [llega('v = 8 m/s', 128), roce(72), llega('v = 10 m/s', 200), roce(50), llega('v = 5 m/s', 50), roce(30)]],
        [arriba('h = 10 m', 400, 'ARRANCA QUIETO'), [llega('v = 12 m/s', 288), roce(8), llega('v = 14 m/s', 392), roce(112), llega('v = 13 m/s', 338), roce(100)]],
        [arriba('h = 5 m', 250, 'ARRANCA A 5 m/s'), [llega('v = 10 m/s', 200), roce(50), llega('v = 11 m/s', 242), roce(8), llega('v = 6 m/s', 72), roce(20)]]
      ]
    }),

    escoba({
      id: 'bk-escoba-frena-trineo', numero: 'E4', titulo: 'Frená el trineo', corto: 'Equilibrio de fuerzas', subtitulo: 'La escoba', mapa: 'm-hangar',
      icono: '🧲', personaje: 'tano',
      gancho: 'Un trineo tironeado para todos lados. Hay que dejarlo quieto con fuerzas que se anulen.',
      recompensa: 'El trineo queda quieto y Tano lo puede cargar.',
      fuente: 'Armada para CRIOS; no sale de un examen. Se ubica en Física Aplicada de 2.º EMS (UTU), que trabaja la condición de equilibrio de traslación.',
      lugar: 'Hangar', objetivo: 'Sumar fuerzas por componentes para que la fuerza neta sea (0; 0).',
      clase: ['fisica', 'dinamica', 'equilibrio', BACH], dificultad: 4, minutos: 8,
      etiquetas: ['escoba', 'vectores', 'componentes', 'equilibrio'],
      ubicaciones: [u('fisica', 'fuerzas', 'EMS', [2])],
      curriculo: 'anep-ems-fisica-t8-g2',
      aria: 'El trineo está atado con sogas que tiran para distintos lados. Para que quede quieto, la fuerza neta tiene que ser cero.',
      historia: 'Cada carta es una fuerza en N, con sus componentes (x; y). Juntá fuerzas para que la neta sea (0; 0) y el trineo quede quieto.',
      pista: 'Sumá las x por un lado y las y por el otro. Las dos sumas tienen que dar 0.',
      modo: 'vector', objetivoTexto: 'fuerza neta (0; 0)',
      rondas: [
        [vec(3, 4), [vec(-3, 0), vec(-4, -3), vec(0, -4), vec(3, 0), vec(-3, -4), vec(0, 4)]],
        [vec(0, -6), [vec(2, 3), vec(0, 3), vec(4, 3), vec(-2, 3), vec(1, 2), vec(-4, 3)]],
        [vec(5, 0), [vec(-3, 4), vec(-1, 0), vec(-3, -4), vec(-2, -4), vec(0, 4), vec(-2, 0)]]
      ]
    }),

    // ===== El invernadero =====
    invernadero({
      id: 'bk-invernadero-sosa', numero: 'I1', titulo: 'El invernadero de la Dra. Sosa', corto: 'Superficie y borde', subtitulo: 'El invernadero', mapa: 'm-green',
      icono: '🌱', personaje: 'sosa',
      gancho: 'La Dra. Sosa quiere cultivar verduras, pero el caño de calefacción no da para cualquier forma.',
      recompensa: 'El invernadero queda funcionando y hay verduras frescas en la base.',
      fuente: 'Armada para CRIOS; no sale de un examen.',
      lugar: 'Invernadero', objetivo: 'Diferenciar superficie y perímetro: misma superficie con distinto borde, y la mayor superficie con un borde fijo.',
      clase: ['matematica', 'geometria', 'perimetros', PRIMARIA], dificultad: 2, minutos: 10,
      etiquetas: ['invernadero', 'area', 'perimetro', 'rectangulos'],
      ubicaciones: [u('matematica', 'areas', 'EBI', [5, 6]), u('matematica', 'areas', 'EBI', [7])],
      curriculo: 'anep-ebi-matematica-t4-g5g6',
      aria: 'La Dra. Sosa quiere un invernadero. El caño de calefacción tiene que dar toda la vuelta, y hay poco.',
      historia: 'Marcá en el terreno un invernadero rectangular. Tiene que tener la superficie que pide la Dra. Sosa, y el caño de calefacción tiene que alcanzar para dar toda la vuelta.',
      pista: 'La superficie es largo por ancho. La vuelta del caño es la suma de los cuatro lados. Con la misma superficie, la forma más cuadrada gasta menos caño.',
      niveles: [
        {name: '¿Cuál plano?', goal: 'Tano y Rulo dibujaron un plano de 12 m² cada uno. Elegí el que se puede construir con 14 m de caño.', area: 12, stock: 14, rocks: [],
          plans: [{id: 'A', who: 'Tano', r0: 1, c0: 1, r1: 2, c1: 6}, {id: 'B', who: 'Rulo', r0: 3, c0: 8, r1: 6, c1: 10}],
          lesson: 'Los dos tienen 12 m², pero A necesita 6 + 2 + 6 + 2 = 16 m de caño y B solo 3 + 4 + 3 + 4 = 14 m. Misma superficie, distinto borde.'},
        {name: 'Tu primer plano', goal: 'La Dra. Sosa necesita 18 m² de cultivo. Hay 18 m de caño.', area: 18, stock: 18, rocks: [[6, 11], [1, 12]],
          lesson: '18 m² con 18 m de caño: solo 3 × 6 alcanza. 2 × 9 también da 18 m², pero pide 22 m.'},
        {name: 'Más grande', goal: 'Ahora necesita 24 m² de cultivo. Hay 20 m de caño.', area: 24, stock: 20, rocks: [[0, 5], [7, 2], [4, 12]],
          lesson: 'Mismos 24 m², muchas formas: 1 × 24 no entra, 2 × 12, 3 × 8, 4 × 6. La más cuadrada es la que menos caño gasta.'},
        {name: 'Terreno difícil', goal: 'Otra vez 24 m², pero el terreno está lleno de piedras. Hay 22 m de caño.', area: 24, stock: 22,
          rocks: [[3, 0], [3, 1], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6], [3, 7], [3, 8], [3, 9], [3, 10], [3, 11], [3, 12], [3, 13], [5, 4], [5, 9]],
          lesson: 'Las piedras no dejaban armar 4 × 6, así que hubo que buscar otra forma con la misma superficie: 3 × 8.'},
        {name: 'El más grande', goal: 'Con 16 m de caño, armá el invernadero más grande posible.', area: null, stock: 16, rocks: [],
          lesson: 'Con un borde fijo, el cuadrado encierra la mayor superficie. Para la clase: ¿y con 24 m de caño?'}
      ]
    }),

    // ===== Víveres a la cumbre =====
    viveres({
      id: 'bk-viveres-cumbre', numero: 'V1', titulo: 'Víveres a la cumbre', corto: 'Raíces y vértice', subtitulo: 'Víveres a la cumbre', mapa: 'm-hangar',
      icono: '📦', personaje: 'pipo',
      gancho: 'Pipo manda víveres al refugio de la cumbre con un lanzador. ¿Qué número tiene que poner?',
      recompensa: 'Los víveres llegan al refugio y al dron.',
      fuente: 'Armada para CRIOS; no sale de un examen.',
      lugar: 'Base de la montaña', objetivo: 'Relacionar las raíces y el vértice de h(x) = −x² + b·x con el número b.',
      clase: ['matematica', 'algebra', 'funcionesCuadraticas', MEDIA], dificultad: 3, minutos: 10,
      etiquetas: ['viveres', 'parabola', 'raices', 'vertice'],
      ubicaciones: [u('matematica', 'funciones-cuadraticas', 'EBI', [9]), u('matematica', 'funciones-cuadraticas', 'EMS', [1]), u('fisica', 'movimiento', 'EMS', [1])],
      curriculo: 'anep-ebi-matematica-t6-g9',
      aria: 'El refugio de la cumbre se quedó sin víveres. Pipo tiene un lanzador: vos elegís el número.',
      historia: 'El lanzador tira cada caja siguiendo la curva h(x) = −x² + b·x, con x en metros. Vos elegís b. Hacé que la caja llegue al refugio, pase por el dron o las dos cosas.',
      pista: 'La caja vuelve al suelo cuando h(x) = 0: x · (b − x) = 0. ¿En qué x pasa eso? La cima queda justo en la mitad.',
      niveles: [
        {name: 'Primera entrega', goal: 'Llevá la caja hasta el refugio.', kind: 'hut', target: 8, crates: 3,
          lesson: 'La caja cae en x = b: ese número es justo la distancia. ¿Por qué? Porque −x² + bx = x·(b − x) vale 0 en x = b.'},
        {name: 'Más lejos', goal: 'El refugio de la cumbre queda más lejos.', kind: 'hut', target: 11, crates: 3,
          lesson: 'Ya no hace falta probar: si el refugio está en 11, el lanzador va en 11.'},
        {name: 'El dron', goal: 'El dron escanea la caja en lo más alto del vuelo. Hacé que pase justo por él.', kind: 'drone', target: 5, crates: 3,
          lesson: 'La cima está en la mitad del tiro: x = b ÷ 2. Con b = 10, en x = 5 y a 5 × 5 = 25 m.'},
        {name: 'Doble misión', goal: 'Que pase por el dron y caiga en el refugio, con la misma caja.', kind: 'both', target: 6, crates: 3,
          lesson: 'Con b = 12 cae en 12 y su cima pasa por x = 6, a 36 m. Para la clase: ¿qué número usarían para un refugio en x = 9 y dónde pondrían el dron?'}
      ]
    })


  ];

  function freeze(value){
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }
  freeze(MISIONES);
  freeze(TEMAS);

  function temasDe(materia){ return TEMAS[materia] || []; }
  function tema(materia, id){ return temasDe(materia).filter(function(t){ return t.id === id; })[0] || null; }

  window.CRIOS_BANCO_MISIONES = freeze({
    version: '1.0.0',
    temas: TEMAS,
    formatos: FORMATOS,
    temasDe: temasDe,
    tema: tema,
    list: function(){ return MISIONES; },
    get: function(missionId){ return MISIONES.filter(function(m){ return m.missionId === missionId; })[0] || null; }
  });
})();
