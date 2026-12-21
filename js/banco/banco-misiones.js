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
      {id: 'funciones-cuadraticas', nombre: 'Funciones de segundo grado', resumen: 'Parábolas: abertura, raíces, vértice y problemas de altura máxima.'}
    ],
    fisica: [
      {id: 'movimiento', nombre: 'Movimiento', resumen: 'Velocidad, tiro vertical y caída libre.'}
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
    minijuego: 'Minijuego'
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
    return {formato: formato, formatoNombre: FORMATOS[formato], icono: m.icono, gancho: m.gancho, personaje: PERSONAJES[m.personaje],
      recompensa: m.recompensa, ubicaciones: m.ubicaciones};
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
