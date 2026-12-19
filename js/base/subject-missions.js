/* CRIOS — ejercicios de otras asignaturas (datos declarativos, primer lote)
 *
 * Mismo formato publicable que js/base/base-module-missions.js
 * (handler crios.geometry.declarative-area, que sirve para cualquier problema
 * con respuesta numérica y procedimiento). Cada ejercicio dice su unidad y su
 * referencia curricular de ANEP. Todas las variantes dan respuesta entera.
 */
(function(){
  'use strict';

  function number(value){ return {type: 'number', value: value}; }
  function variable(name){ return {type: 'variable', name: name}; }
  function op(type, left, right){ return {type: type, left: left, right: right}; }
  function add(l, r){ return op('add', l, r); }
  function sub(l, r){ return op('subtract', l, r); }
  function mul(l, r){ return op('multiply', l, r); }
  function div(l, r){ return op('divide', l, r); }
  var v = variable;

  function metadata(num, title, shortTitle, subtitle, token, location, objective, c, difficulty, minutes, tags){
    return {number: num, title: title, shortTitle: shortTitle, map: {title: title, subtitle: subtitle, styleToken: token},
      classification: {subject: c[0], topic: c[1], subtopic: c[2], level: c[3], difficulty: difficulty},
      narrative: {location: location, objective: objective},
      activity: {type: 'respuesta-numerica-con-procedimiento', durationMinutes: minutes, tags: tags}};
  }
  function vars(map){ return Object.keys(map).map(function(name){ return {name: name, values: map[name]}; }); }
  function gen(variables, constants, derived){ return {rngPolicy: 'SEEDED_SEQUENCE_V1', variables: vars(variables), constants: constants || [], derived: derived || []}; }
  function assess(unit, answer, operands, alternatives){ return {responseType: 'NUMERIC_WITH_PROCEDURE', tolerance: 1e-9, unit: unit, answerExpression: answer, operands: operands, alternativeOperands: alternatives || []}; }
  function present(aria, statement, question, hint, placeholder, primitives){
    return {ariaMessage: aria, statement: statement, question: question, hint: hint, procedurePlaceholder: placeholder, scene: {width: 700, height: 430, primitives: primitives}};
  }
  function rect(role, x, y, w, h){ return {type: 'rect', role: role, x: x, y: y, width: w, height: h}; }
  function circle(role, cx, cy, r){ return {type: 'circle', role: role, cx: cx, cy: cy, r: r}; }
  function line(role, x1, y1, x2, y2){ return {type: 'line', role: role, x1: x1, y1: y1, x2: x2, y2: y2}; }
  function label(role, x, y, text){ return {type: 'text', role: role, x: x, y: y, text: text}; }
  function mission(missionId, curriculumId, meta, generation, assessment, presentation){
    return {missionId: missionId, moduleId: null, curriculumId: curriculumId, handlerId: 'crios.geometry.declarative-area', handlerVersion: '1.0.0',
      payload: {metadata: meta, generation: generation, assessment: assessment, presentation: presentation}};
  }
  var MEDIA = 'educacion-media';
  var BACH = 'educacion-media-superior';

  var MISSIONS = [
    // ---------- Inicial (dificultad 1 y 2) ----------
    mission('geo-amplitud', 'anep-ebi-geografia-t5-g7',
      metadata('G1', 'Registro meteorológico', 'Amplitud térmica', 'Temperaturas', 'm-meteo', 'Estación meteorológica', 'Calcular la amplitud térmica del día.', ['geografia', 'clima', 'temperatura', MEDIA], 1, 8, ['temperatura', 'amplitud-termica', 'numeros-enteros']),
      gen({max: [1, 2, 3, 4], min: [12, 18, 21, 25]}),
      assess('°C', add(v('max'), v('min')), ['max', 'min']),
      present('El registro de hoy quedó incompleto: falta la amplitud térmica.',
        'Hoy la temperatura máxima fue de {max} °C y la mínima fue de {min} °C bajo cero.',
        '¿Cuál fue la amplitud térmica del día (máxima menos mínima)?',
        'Restar una temperatura bajo cero es sumar su valor: contá los grados desde la mínima hasta 0 y después desde 0 hasta la máxima.',
        'Ejemplo: 3 + 20',
        [line('primary', 350, 60, 350, 380), line('muted', 330, 260, 370, 260), label('label', 420, 265, '0 °C'), circle('accent', 350, 200, 10), label('label', 440, 205, 'máx: {max} °C'), circle('danger', 350, 360, 10), label('label', 450, 365, 'mín: −{min} °C')])),

    mission('edfis-pulso', 'anep-ebi-educacion-fisica-t5-g8',
      metadata('E1', 'Control médico', 'Pulso', 'Frecuencia cardíaca', 'm-med', 'Enfermería', 'Calcular la frecuencia cardíaca después del entrenamiento.', ['educacionFisica', 'salud', 'frecuencia', MEDIA], 1, 8, ['frecuencia-cardiaca', 'multiplicacion', 'salud']),
      gen({beats: [18, 20, 24, 27, 30], seconds: [15]}, [{name: 'minute', value: 60}], [{name: 'times', expression: div(v('minute'), v('seconds'))}]),
      assess('ppm', mul(v('beats'), v('times')), ['beats', 'minute', 'seconds'], [['beats', 'times']]),
      present('Después del entrenamiento en la nieve tengo que registrar tu pulso.',
        'Contaste {beats} latidos en {seconds} segundos. Un minuto tiene {minute} segundos.',
        '¿Cuál es tu frecuencia cardíaca en pulsaciones por minuto (ppm)?',
        '¿Cuántas veces entra ese tiempo en un minuto? Multiplicá los latidos por ese número.',
        'Ejemplo: 20 * 60 / 15',
        [circle('danger', 350, 210, 90), label('label', 350, 215, '{beats} latidos'), label('muted', 350, 350, 'en {seconds} segundos')])),

    mission('fis-velocidad', 'anep-ebi-fisica-t6-g9',
      metadata('F1', 'Moto de nieve', 'Velocidad', 'Traslado', 'm-hangar', 'Hangar', 'Calcular la velocidad media de la moto de nieve.', ['fisica', 'movimiento', 'velocidad', MEDIA], 2, 10, ['velocidad', 'division', 'movimiento-rectilineo']),
      gen({dist: [60, 90, 120, 150], hours: [2, 3]}),
      assess('km/h', div(v('dist'), v('hours')), ['dist', 'hours']),
      present('La moto de nieve volvió del glaciar. Necesito su velocidad media para el informe.',
        'La moto recorrió {dist} km en {hours} horas sin detenerse.',
        '¿Cuál fue su velocidad media en km/h?',
        'La velocidad media es la distancia dividida entre el tiempo.',
        'Ejemplo: 90 / 3',
        [line('primary', 80, 300, 620, 300), circle('accent', 80, 300, 12), circle('accent', 620, 300, 12), label('label', 350, 270, '{dist} km'), label('muted', 350, 350, 'tiempo: {hours} h')])),

    mission('qui-densidad', 'anep-ebi-quimica-t6-g9',
      metadata('Q1', 'Muestra de roca', 'Densidad', 'Laboratorio', 'm-lab', 'Laboratorio', 'Calcular la masa de una muestra a partir de su densidad.', ['quimica', 'materia', 'densidad', MEDIA], 2, 10, ['densidad', 'masa', 'volumen']),
      gen({dens: [2, 3, 5, 8], vol: [40, 60, 75, 120]}),
      assess('g', mul(v('dens'), v('vol')), ['dens', 'vol']),
      present('Trajeron una roca del glaciar y la balanza está rota.',
        'La roca tiene una densidad de {dens} g/cm³ y, al sumergirla, desplazó {vol} cm³ de agua.',
        '¿Cuál es la masa de la roca en gramos?',
        'Densidad = masa ÷ volumen, así que masa = densidad × volumen.',
        'Ejemplo: 3 * 60',
        [rect('primary', 230, 120, 240, 240), line('accent', 230, 200, 470, 200), circle('label', 350, 290, 40), label('label', 350, 100, 'V = {vol} cm³'), label('muted', 350, 400, 'densidad: {dens} g/cm³')])),

    mission('bio-raciones', 'anep-ebi-biologia-t5-g8',
      metadata('B1', 'Raciones de invierno', 'Raciones', 'Nutrición', 'm-kitchen', 'Cocina', 'Calcular la energía de los alimentos para el invierno.', ['biologia', 'cuerpoHumano', 'nutricion', MEDIA], 2, 10, ['nutricion', 'energia', 'multiplicacion']),
      gen({kcal: [3000, 3500, 4000], people: [4, 6, 8], days: [7, 10]}),
      assess('kcal', mul(mul(v('kcal'), v('people')), v('days')), ['kcal', 'people', 'days']),
      present('Con este frío cada persona gasta mucha más energía. Hay que planificar los víveres.',
        'En la base hay {people} personas. Cada una necesita {kcal} kcal por día y faltan {days} días para el próximo abastecimiento.',
        '¿Cuántas kilocalorías hay que tener en víveres?',
        'Multiplicá lo que necesita una persona por día por la cantidad de personas y por la cantidad de días.',
        'Ejemplo: 3500 * 6 * 7',
        [rect('primary', 140, 120, 420, 200), label('label', 350, 180, '{people} personas'), label('label', 350, 230, '{kcal} kcal por día'), label('accent', 350, 280, '{days} días')])),

    mission('comp-memoria', 'anep-ebi-computacion-t5-g8',
      metadata('C1', 'Cámara del dron', 'Memoria', 'Datos', 'm-comms', 'Comunicaciones', 'Calcular cuántas fotos entran en la memoria del dron.', ['computacion', 'datos', 'almacenamiento', MEDIA], 2, 8, ['almacenamiento', 'megabytes', 'division']),
      gen({card: [256, 512, 1024], photo: [4, 8, 16]}),
      assess('fotos', div(v('card'), v('photo')), ['card', 'photo']),
      present('El dron va a fotografiar la grieta del glaciar. ¿Le alcanza la memoria?',
        'La memoria del dron tiene {card} MB libres y cada foto ocupa {photo} MB.',
        '¿Cuántas fotos entran como máximo?',
        'Dividí el espacio libre entre lo que ocupa cada foto.',
        'Ejemplo: 512 / 8',
        [rect('primary', 200, 110, 300, 200), rect('accent', 220, 130, 60, 40), rect('accent', 290, 130, 60, 40), label('label', 350, 350, '{card} MB libres'), label('muted', 350, 390, 'cada foto: {photo} MB')])),

    mission('utu-ceramicos', 'anep-ems-tecnica-construccion-t8-g2',
      metadata('T1', 'Piso del taller', 'Cerámicos', 'Obra', 'm-workshop', 'Taller', 'Calcular cuántas cajas de cerámicos hay que pedir.', ['educacionTecnica', 'construccion', 'calculo', BACH], 2, 12, ['computo-de-materiales', 'area', 'division']),
      gen({len: [4, 6, 8, 10], wid: [3, 5, 7], box: [2]}),
      assess('cajas', div(mul(v('len'), v('wid')), v('box')), ['len', 'wid', 'box']),
      present('Vamos a cambiar el piso del taller antes de la tormenta.',
        'El taller mide {len} m por {wid} m. Cada caja de cerámicos cubre {box} m².',
        '¿Cuántas cajas hay que pedir?',
        'Calculá la superficie del piso y dividila entre lo que cubre una caja.',
        'Ejemplo: 6 * 5 / 2',
        [rect('primary', 150, 100, 400, 240), label('label', 350, 90, '{len} m'), label('label', 590, 225, '{wid} m'), label('muted', 350, 390, 'cada caja cubre {box} m²')])),

    // ---------- Intermedio (dificultad 3 y 4) ----------
    mission('geo-escala', 'anep-ebi-geografia-t5-g7',
      metadata('G2', 'Mapa de la expedición', 'Escala', 'Cartografía', 'm-fuel', 'Sala de mapas', 'Calcular la distancia real entre dos refugios usando la escala.', ['geografia', 'cartografia', 'escalas', MEDIA], 3, 12, ['escala', 'proporcionalidad', 'conversion-de-unidades']),
      gen({cm: [3, 4, 6, 7], scale: [100000, 200000, 500000]}, [{name: 'cmPerKm', value: 100000}], [{name: 'kmPerCm', expression: div(v('scale'), v('cmPerKm'))}]),
      assess('km', mul(v('cm'), v('kmPerCm')), ['cm', 'scale', 'cmPerKm'], [['cm', 'kmPerCm']]),
      present('La expedición sale mañana. Tengo el mapa, pero no la distancia real.',
        'En el mapa, a escala 1:{scale}, los dos refugios están a {cm} cm. Un kilómetro tiene {cmPerKm} cm.',
        '¿A cuántos kilómetros están en la realidad?',
        'Cada centímetro del mapa equivale al número de la escala en centímetros reales. Después pasá de centímetros a kilómetros.',
        'Ejemplo: 4 * 200000 / 100000',
        [rect('primary', 100, 80, 500, 280), circle('accent', 200, 220, 10), circle('accent', 500, 220, 10), line('accent', 200, 220, 500, 220), label('label', 350, 205, '{cm} cm'), label('muted', 350, 400, 'escala 1:{scale}')])),

    mission('bio-trama', 'anep-ebi-biologia-t5-g8',
      metadata('B2', 'Trama trófica antártica', 'Trama trófica', 'Ecosistema', 'm-ice', 'Banco de hielo', 'Calcular la energía que llega a la foca a través de la trama trófica.', ['biologia', 'ecosistemas', 'tramasTroficas', MEDIA], 3, 12, ['regla-del-10', 'energia', 'porcentajes']),
      gen({krill: [10000, 20000, 50000, 80000]}, [{name: 'pct', value: 10}, {name: 'whole', value: 100}]),
      assess('kcal', div(div(mul(mul(v('krill'), v('pct')), v('pct')), v('whole')), v('whole')), ['krill', 'pct', 'whole']),
      present('Estoy estudiando cómo pasa la energía del kril a las focas.',
        'El kril de la zona acumula {krill} kcal. Los pingüinos que lo comen aprovechan solo el {pct} % de esa energía, y las focas que comen pingüinos aprovechan el {pct} % de lo que tienen los pingüinos.',
        '¿Cuántas kilocalorías llegan a las focas?',
        'Calculá el porcentaje dos veces seguidas: primero del kril y después de lo que quedó en los pingüinos.',
        'Ejemplo: 20000 * 10 / 100 * 10 / 100',
        [circle('primary', 130, 220, 50), circle('primary', 350, 220, 50), circle('primary', 570, 220, 50), line('accent', 180, 220, 300, 220), line('accent', 400, 220, 520, 220), label('label', 130, 225, 'kril'), label('label', 350, 225, 'pingüino'), label('label', 570, 225, 'foca'), label('muted', 350, 330, '{pct} % pasa a cada nivel')])),

    mission('fis-potencia', 'anep-ebi-fisica-t6-g9',
      metadata('F2', 'Calefactor de emergencia', 'Corriente', 'Electricidad', 'm-energy', 'Centro de Energía', 'Calcular la corriente que consume el calefactor.', ['fisica', 'electricidad', 'consumo', MEDIA], 3, 12, ['potencia', 'corriente', 'tension']),
      gen({power: [480, 720, 960], volt: [24, 48]}),
      assess('A', div(v('power'), v('volt')), ['power', 'volt']),
      present('Si el calefactor pide más corriente de la que aguanta el cable, se corta todo.',
        'El calefactor de emergencia tiene una potencia de {power} W y se conecta a las baterías de {volt} V.',
        '¿Qué corriente, en amperes, consume?',
        'La potencia es tensión por corriente (P = V × I), así que la corriente es la potencia dividida entre la tensión.',
        'Ejemplo: 720 / 24',
        [rect('primary', 120, 140, 160, 160), rect('accent', 420, 140, 160, 160), line('label', 280, 180, 420, 180), line('label', 280, 260, 420, 260), label('label', 200, 230, '{volt} V'), label('label', 500, 230, '{power} W')])),

    mission('qui-suero', 'anep-ems-quimica-t7-g1',
      metadata('Q2', 'Suero fisiológico', 'Concentración', 'Soluciones', 'm-med', 'Enfermería', 'Calcular cuánta sal hace falta para preparar suero.', ['quimica', 'soluciones', 'concentracion', BACH], 3, 12, ['concentracion', 'soluciones', 'g/L']),
      gen({conc: [9, 18, 35], liters: [2, 3, 4, 5]}),
      assess('g', mul(v('conc'), v('liters')), ['conc', 'liters']),
      present('Se nos terminó el suero y hay que prepararlo en la enfermería.',
        'La solución tiene que tener una concentración de {conc} g/L de sal y hay que preparar {liters} litros.',
        '¿Cuántos gramos de sal hay que disolver?',
        'La concentración dice cuántos gramos hay en cada litro.',
        'Ejemplo: 9 * 3',
        [rect('primary', 260, 90, 180, 280), line('accent', 260, 170, 440, 170), label('label', 350, 270, '{liters} L'), label('muted', 350, 410, '{conc} g/L')])),

    mission('eco-viveres', 'anep-ems-economia-t7-g1',
      metadata('X1', 'Compra de víveres', 'Presupuesto', 'Economía', 'm-dorms', 'Administración', 'Calcular el costo de una compra con descuento.', ['economia', 'basica', 'presupuesto', BACH], 4, 12, ['porcentajes', 'descuento', 'presupuesto']),
      gen({price: [200, 400, 600], qty: [5, 10, 15], off: [10, 20, 25]}, [{name: 'whole', value: 100}]),
      assess('$', sub(mul(v('price'), v('qty')), div(mul(mul(v('price'), v('qty')), v('off')), v('whole'))), ['price', 'qty', 'off', 'whole']),
      present('El presupuesto de la base es justo. Revisemos la compra antes de pagar.',
        'Hay que comprar {qty} cajas de alimentos a ${price} cada una. El proveedor hace un descuento del {off} % sobre el total.',
        '¿Cuánto se paga en total, con el descuento?',
        'Calculá el total sin descuento, después el porcentaje de descuento sobre ese total, y restalo.',
        'Ejemplo: 400 * 10 - 400 * 10 * 20 / 100',
        [rect('primary', 160, 110, 380, 220), label('label', 350, 170, '{qty} cajas × ${price}'), label('accent', 350, 240, 'descuento: {off} %')])),

    mission('fis-caida', 'anep-ems-fisica-t7-g1',
      metadata('F3', 'Grieta en el hielo', 'Caída libre', 'Mecánica', 'm-green', 'Glaciar', 'Calcular la profundidad de una grieta a partir del tiempo de caída.', ['fisica', 'movimiento', 'caidaLibre', BACH], 4, 15, ['caida-libre', 'aceleracion', 'potencias']),
      gen({time: [2, 3, 4, 5]}, [{name: 'g', value: 10}, {name: 'two', value: 2}], [{name: 'halfG', expression: div(v('g'), v('two'))}]),
      assess('m', mul(v('halfG'), mul(v('time'), v('time'))), ['g', 'time', 'two'], [['halfG', 'time']]),
      present('Encontramos una grieta y no sabemos qué tan profunda es.',
        'Soltamos una piedra en la grieta y tardó {time} segundos en llegar al fondo. Tomá g = {g} m/s² y no tengas en cuenta el aire.',
        '¿Qué profundidad tiene la grieta, en metros?',
        'En caída libre desde el reposo, la distancia es g × t² ÷ 2.',
        'Ejemplo: 10 * 3 * 3 / 2',
        [line('primary', 250, 60, 300, 380), line('primary', 450, 60, 400, 380), circle('accent', 350, 120, 12), line('accent', 350, 140, 350, 340), label('label', 520, 220, '{time} s')])),

    mission('astro-luz', 'anep-ems-astronomia-t7-g1',
      metadata('A1', 'Señal del espacio', 'Luz solar', 'Astronomía', 'm-comms', 'Observatorio', 'Calcular cuánto tarda la luz en llegar desde el Sol a un planeta.', ['astronomia', 'universo', 'luz', BACH], 4, 15, ['velocidad-de-la-luz', 'distancias', 'notacion-en-millones']),
      gen({millions: [150, 228, 780]}, [{name: 'million', value: 1000000}, {name: 'light', value: 300000}]),
      assess('s', div(mul(v('millions'), v('million')), v('light')), ['millions', 'million', 'light']),
      present('El observatorio quiere saber cuánto tarda la luz del Sol en llegar a cada planeta.',
        'El planeta está a {millions} millones de km del Sol. La luz viaja a {light} km por segundo.',
        '¿Cuántos segundos tarda la luz del Sol en llegar al planeta?',
        'Pasá los millones de km a km (multiplicando por un millón) y dividí entre la velocidad de la luz.',
        'Ejemplo: 150 * 1000000 / 300000',
        [circle('accent', 110, 215, 60), circle('primary', 600, 215, 25), line('muted', 170, 215, 575, 215), label('label', 380, 195, '{millions} millones de km')])),

    // ---------- Avanzado (dificultad 5 y 6) ----------
    mission('fis-calor', 'anep-ems-fisica-t7-g1',
      metadata('F4', 'Agua de deshielo', 'Calor', 'Energía', 'm-energy', 'Centro de Energía', 'Calcular el calor necesario para calentar el agua de deshielo.', ['fisica', 'energia', 'calor', BACH], 5, 15, ['calor-especifico', 'energia', 'temperatura']),
      gen({mass: [2, 4, 5, 10], delta: [10, 20, 30, 40]}, [{name: 'c', value: 4200}]),
      assess('J', mul(mul(v('mass'), v('c')), v('delta')), ['mass', 'c', 'delta']),
      present('Para tener agua caliente hay que calentar el agua de deshielo, y la energía es limitada.',
        'Hay que calentar {mass} kg de agua y subir su temperatura {delta} °C. El calor específico del agua es {c} J/(kg·°C).',
        '¿Cuántos joules de calor hacen falta?',
        'Q = m × c × ΔT: masa por calor específico por variación de temperatura.',
        'Ejemplo: 4 * 4200 * 20',
        [rect('primary', 230, 140, 240, 200), line('danger', 260, 360, 440, 360), label('label', 350, 240, '{mass} kg'), label('accent', 350, 110, 'ΔT = {delta} °C')]))
  ];

  function freeze(value){
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  window.CRIOS_SUBJECT_MISSIONS = freeze({
    version: '1.0.0',
    list: function(){ return MISSIONS; },
    get: function(missionId){ return MISSIONS.filter(function(m){ return m.missionId === missionId; })[0] || null; }
  });
  freeze(MISSIONS);
})();
