/* CRIOS — misiones de los módulos nuevos de la base (datos declarativos) */
(function(){
  'use strict';

  // One area mission for each module that had no content yet, written once in
  // the published declarative format (handler crios.geometry.declarative-area).
  // Studio's mission bank and spec catalog are both built from this list.
  // All values keep the answer an integer: halves use even numbers and pi = 3.

  function number(value){ return {type: 'number', value: value}; }
  function variable(name){ return {type: 'variable', name: name}; }
  function op(type, left, right){ return {type: type, left: left, right: right}; }
  function add(l, r){ return op('add', l, r); }
  function sub(l, r){ return op('subtract', l, r); }
  function mul(l, r){ return op('multiply', l, r); }
  function div(l, r){ return op('divide', l, r); }
  var v = variable;

  function metadata(num, title, shortTitle, subtitle, token, location, objective, difficulty, minutes, tags){
    return {number: num, title: title, shortTitle: shortTitle, map: {title: title, subtitle: subtitle, styleToken: token},
      classification: {subject: 'matematica', topic: 'geometria', subtopic: 'calculoAreas', level: 'educacion-media', difficulty: difficulty},
      narrative: {location: location, objective: objective},
      activity: {type: 'respuesta-numerica-con-procedimiento', durationMinutes: minutes, tags: tags}};
  }
  function vars(map){ return Object.keys(map).map(function(name){ return {name: name, values: map[name]}; }); }
  function mission(missionId, moduleId, meta, generation, assessment, presentation){
    return {missionId: missionId, moduleId: moduleId, handlerId: 'crios.geometry.declarative-area', handlerVersion: '1.0.0',
      payload: {metadata: meta, generation: generation, assessment: assessment, presentation: presentation}};
  }
  function gen(variables, constants, derived){ return {rngPolicy: 'SEEDED_SEQUENCE_V1', variables: vars(variables), constants: constants || [], derived: derived || []}; }
  function assess(answer, operands, alternatives){ return {responseType: 'NUMERIC_WITH_PROCEDURE', tolerance: 1e-9, unit: 'm2', answerExpression: answer, operands: operands, alternativeOperands: alternatives || []}; }
  function present(aria, statement, question, hint, placeholder, primitives){
    return {ariaMessage: aria, statement: statement, question: question, hint: hint, procedurePlaceholder: placeholder, scene: {width: 700, height: 430, primitives: primitives}};
  }
  function rect(role, x, y, w, h){ return {type: 'rect', role: role, x: x, y: y, width: w, height: h}; }
  function circle(role, cx, cy, r){ return {type: 'circle', role: role, cx: cx, cy: cy, r: r}; }
  function line(role, x1, y1, x2, y2){ return {type: 'line', role: role, x1: x1, y1: y1, x2: x2, y2: y2}; }
  function poly(role, points){ return {type: 'polygon', role: role, points: points.map(function(p){ return {x: p[0], y: p[1]}; })}; }
  function label(role, x, y, text){ return {type: 'text', role: role, x: x, y: y, text: text}; }
  var PI = [{name: 'pi', value: 3}];

  var MISSIONS = [
    mission('comms', 'comunicaciones',
      metadata('05', 'Comunicaciones', 'Comunicaciones', 'Antenas', 'm-comms', 'Comunicaciones', 'Calcular la superficie útil de la plataforma de antenas.', 3, 15, ['areas', 'trapecio', 'circulo', 'sustraccion-de-areas']),
      gen({big: [18, 20, 22, 24], small: [10, 12, 14], height: [8, 10, 12], diam: [4, 6]}, PI, [{name: 'rad', expression: div(v('diam'), number(2))}]),
      assess(sub(div(mul(add(v('big'), v('small')), v('height')), number(2)), mul(v('pi'), mul(v('rad'), v('rad')))), ['big', 'small', 'height', 'pi', 'diam'], [['big', 'small', 'height', 'pi', 'rad', 'rad']]),
      present('Sin la superficie útil no puedo ubicar las antenas nuevas.',
        'La plataforma de antenas es un trapecio con bases de {big} m y {small} m, y {height} m de altura. En el centro hay una base circular de {diam} m de diámetro que no se usa. Usá pi igual a {pi}.',
        '¿Qué superficie queda útil para las antenas?',
        'El área del trapecio es (base mayor + base menor) × altura ÷ 2. El radio es la mitad del diámetro.',
        'Ejemplo: (20+12)*10/2 - 3*3*3',
        [poly('primary', [[110, 340], [590, 340], [480, 110], [220, 110]]), circle('accent', 350, 240, 40), label('label', 350, 380, 'base mayor: {big} m'), label('label', 350, 90, 'base menor: {small} m'), label('label', 640, 230, '{height} m'), label('label', 350, 300, '{diam} m')])),

    mission('infirmary', 'enfermeria',
      metadata('06', 'Enfermería', 'Enfermería', 'Sala médica', 'm-med', 'Enfermería', 'Calcular el piso libre de la sala médica.', 2, 12, ['areas', 'rectangulo', 'multiplicacion', 'sustraccion-de-areas']),
      gen({width: [10, 12, 14], length: [8, 9, 10], beds: [2, 3, 4], bedW: [1, 2], bedL: [2, 3]}),
      assess(sub(mul(v('width'), v('length')), mul(v('beds'), mul(v('bedW'), v('bedL')))), ['width', 'length', 'beds', 'bedW', 'bedL']),
      present('Necesito saber cuánto piso queda libre para mover las camillas.',
        'La sala médica mide {width} m por {length} m. Hay {beds} camas iguales, cada una de {bedW} m por {bedL} m.',
        '¿Qué superficie de piso queda libre?',
        'Calculá el área de la sala y restale el área de todas las camas juntas.',
        'Ejemplo: 12*9 - 3*2*3',
        [rect('primary', 140, 80, 420, 280), rect('accent', 170, 110, 60, 100), rect('accent', 250, 110, 60, 100), rect('accent', 330, 110, 60, 100), label('label', 350, 60, '{width} m'), label('label', 600, 225, '{length} m'), label('muted', 280, 240, '{beds} camas de {bedW} m × {bedL} m')])),

    mission('lab', 'laboratorio',
      metadata('07', 'Laboratorio', 'Laboratorio', 'Muestras', 'm-lab', 'Laboratorio', 'Calcular la superficie total del laboratorio con su anexo.', 2, 12, ['areas', 'rectangulo', 'triangulo', 'figura-compuesta']),
      gen({width: [12, 14, 16], height: [8, 10], base: [6, 8, 10], triH: [4, 6]}),
      assess(add(mul(v('width'), v('height')), div(mul(v('base'), v('triH')), number(2))), ['width', 'height', 'base', 'triH']),
      present('Para ordenar las muestras necesito la superficie total del laboratorio.',
        'El laboratorio es un rectángulo de {width} m por {height} m. Pegado a un lado tiene un anexo triangular de {base} m de base y {triH} m de altura.',
        '¿Cuál es la superficie total del laboratorio?',
        'Sumá el área del rectángulo y la del triángulo (base × altura ÷ 2).',
        'Ejemplo: 14*10 + 8*6/2',
        [rect('primary', 110, 110, 360, 240), poly('accent', [[470, 150], [470, 330], [600, 240]]), label('label', 290, 90, '{width} m'), label('label', 80, 230, '{height} m'), label('label', 500, 370, 'base: {base} m'), label('label', 560, 200, 'altura: {triH} m')])),

    mission('weather', 'meteorologia',
      metadata('08', 'Meteorología', 'Meteorología', 'Paneles', 'm-meteo', 'Estación meteorológica', 'Calcular la superficie de paneles que sigue funcionando.', 3, 15, ['areas', 'paralelogramo', 'triangulo', 'sustraccion-de-areas']),
      gen({base: [16, 18, 20], height: [8, 10, 12], cut: [4, 6], cutH: [2, 4]}),
      assess(sub(mul(v('base'), v('height')), div(mul(v('cut'), v('cutH')), number(2))), ['base', 'height', 'cut', 'cutH']),
      present('Los paneles alimentan los sensores: necesito saber cuánto sigue activo.',
        'El campo de paneles tiene forma de paralelogramo de {base} m de base y {height} m de altura. Una esquina triangular de {cut} m de base y {cutH} m de altura se rompió con el viento.',
        '¿Qué superficie de paneles sigue funcionando?',
        'El área del paralelogramo es base × altura. Restale el triángulo roto.',
        'Ejemplo: 18*10 - 4*2/2',
        [poly('primary', [[140, 330], [500, 330], [580, 120], [220, 120]]), poly('danger', [[500, 330], [440, 330], [520, 280]]), line('muted', 220, 120, 220, 330), label('label', 320, 370, 'base: {base} m'), label('label', 190, 230, '{height} m'), label('danger', 470, 300, 'rota')])),

    mission('fuel', 'combustible',
      metadata('09', 'Depósito de combustible', 'Combustible', 'Tanques', 'm-fuel', 'Depósito de combustible', 'Calcular la superficie libre alrededor de los tanques.', 3, 15, ['areas', 'rectangulo', 'circulo', 'radio-y-diametro']),
      gen({width: [20, 22, 24], length: [12, 14], tanks: [2, 3], diam: [4, 6]}, PI, [{name: 'rad', expression: div(v('diam'), number(2))}]),
      assess(sub(mul(v('width'), v('length')), mul(v('tanks'), mul(v('pi'), mul(v('rad'), v('rad'))))), ['width', 'length', 'tanks', 'pi', 'diam'], [['width', 'length', 'tanks', 'pi', 'rad', 'rad']]),
      present('Necesito la superficie libre para que circulen los vehículos.',
        'El patio del depósito mide {width} m por {length} m. Tiene {tanks} tanques circulares iguales de {diam} m de diámetro. Usá pi igual a {pi}.',
        '¿Qué superficie del patio queda libre?',
        'El área de cada tanque es pi × radio × radio. Multiplicala por la cantidad de tanques y restala al patio.',
        'Ejemplo: 22*14 - 3*3*3*3',
        [rect('primary', 100, 90, 500, 270), circle('accent', 220, 225, 50), circle('accent', 350, 225, 50), circle('accent', 480, 225, 50), label('label', 350, 70, '{width} m'), label('label', 640, 230, '{length} m'), label('muted', 350, 320, '{tanks} tanques de {diam} m')])),

    mission('kitchen', 'cocina',
      metadata('10', 'Cocina', 'Cocina', 'Comedor', 'm-kitchen', 'Cocina y comedor', 'Calcular la superficie del comedor con su ventanal semicircular.', 3, 15, ['areas', 'rectangulo', 'semicirculo', 'figura-compuesta']),
      gen({width: [12, 14, 16], length: [8, 10], diam: [4, 8]}, PI, [{name: 'rad', expression: div(v('diam'), number(2))}]),
      assess(add(mul(v('width'), v('length')), div(mul(v('pi'), mul(v('rad'), v('rad'))), number(2))), ['width', 'length', 'pi', 'diam'], [['width', 'length', 'pi', 'rad', 'rad']]),
      present('Para acomodar las mesas necesito la superficie total del comedor.',
        'El comedor es un rectángulo de {width} m por {length} m. En un lado tiene un ventanal en forma de semicírculo de {diam} m de diámetro. Usá pi igual a {pi}.',
        '¿Cuál es la superficie total del comedor?',
        'El semicírculo es la mitad de un círculo: pi × radio × radio ÷ 2.',
        'Ejemplo: 14*10 + 3*3*3/2',
        [rect('primary', 120, 100, 400, 250), circle('accent', 520, 225, 60), rect('muted', 440, 160, 80, 130), label('label', 320, 80, '{width} m'), label('label', 90, 230, '{length} m'), label('label', 610, 230, '{diam} m')])),

    mission('workshop', 'taller',
      metadata('11', 'Taller', 'Taller', 'Chapas', 'm-workshop', 'Taller mecánico', 'Calcular cuánta chapa se necesita para las piezas en forma de rombo.', 2, 12, ['areas', 'rombo', 'diagonales', 'multiplicacion']),
      gen({pieces: [3, 4, 5, 6], bigD: [4, 6, 8], smallD: [2, 4]}),
      assess(mul(v('pieces'), div(mul(v('bigD'), v('smallD')), number(2))), ['pieces', 'bigD', 'smallD']),
      present('Para reparar el vehículo necesito cortar piezas de chapa.',
        'Hay que cortar {pieces} piezas iguales en forma de rombo. Cada una tiene una diagonal mayor de {bigD} m y una diagonal menor de {smallD} m.',
        '¿Cuánta chapa se necesita en total?',
        'El área de un rombo es diagonal mayor × diagonal menor ÷ 2. Después multiplicá por la cantidad de piezas.',
        'Ejemplo: 4*6*2/2',
        [poly('primary', [[350, 80], [500, 215], [350, 350], [200, 215]]), line('accent', 350, 80, 350, 350), line('accent', 200, 215, 500, 215), label('label', 380, 150, '{bigD} m'), label('label', 270, 200, '{smallD} m'), label('muted', 350, 395, '{pieces} piezas iguales')])),

    mission('dorms', 'dormitorios',
      metadata('12', 'Dormitorios', 'Dormitorios', 'Descanso', 'm-dorms', 'Dormitorios', 'Calcular la superficie que hay que calefaccionar en los dormitorios.', 2, 12, ['areas', 'rectangulo', 'figura-compuesta', 'suma-de-areas']),
      gen({rooms: [2, 3, 4], roomW: [3, 4], roomL: [4, 5], hallW: [2], hallL: [10, 12, 14]}),
      assess(add(mul(v('rooms'), mul(v('roomW'), v('roomL'))), mul(v('hallW'), v('hallL'))), ['rooms', 'roomW', 'roomL', 'hallW', 'hallL']),
      present('Antes de la noche polar tengo que calefaccionar los dormitorios.',
        'Hay {rooms} habitaciones iguales de {roomW} m por {roomL} m, y un pasillo de {hallW} m por {hallL} m que las une.',
        '¿Qué superficie hay que calefaccionar en total?',
        'Calculá el área de una habitación, multiplicala por la cantidad y sumale el pasillo.',
        'Ejemplo: 3*4*5 + 2*12',
        [rect('primary', 120, 90, 140, 150), rect('primary', 280, 90, 140, 150), rect('primary', 440, 90, 140, 150), rect('accent', 120, 260, 460, 60), label('label', 190, 70, '{roomW} m × {roomL} m'), label('label', 350, 350, 'pasillo: {hallW} m × {hallL} m'), label('muted', 350, 395, '{rooms} habitaciones')]))
  ];

  function freeze(value){
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  window.CRIOS_BASE_MODULE_MISSIONS = freeze({
    version: '1.0.0',
    list: function(){ return MISSIONS; },
    get: function(missionId){ return MISSIONS.filter(function(m){ return m.missionId === missionId; })[0] || null; }
  });
  freeze(MISSIONS);
})();
