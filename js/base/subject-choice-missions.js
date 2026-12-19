/* CRIOS — ejercicios de opción múltiple (segundo lote)
 *
 * Formato publicable del handler crios.choice.declarative: cada ejercicio
 * trae varias preguntas y cada estudiante recibe una (según su variante).
 * La respuesta es el número de la opción correcta, contando desde 1.
 */
(function(){
  'use strict';

  function metadata(num, title, shortTitle, subtitle, token, location, objective, c, difficulty, minutes, tags){
    return {number: num, title: title, shortTitle: shortTitle, map: {title: title, subtitle: subtitle, styleToken: token},
      classification: {subject: c[0], topic: c[1], subtopic: c[2], level: c[3], difficulty: difficulty},
      narrative: {location: location, objective: objective},
      activity: {type: 'opcion-multiple', durationMinutes: minutes, tags: tags}};
  }
  function q(statement, question, options, answer){ return {statement: statement, question: question, options: options, correct: answer}; }
  function mission(missionId, curriculumId, meta, aria, hint, items){
    return {missionId: missionId, moduleId: null, curriculumId: curriculumId, handlerId: 'crios.choice.declarative', handlerVersion: '1.0.0',
      payload: {metadata: meta, items: items, presentation: {ariaMessage: aria, hint: hint}}};
  }
  var PRIMARIA = 'educacion-primaria';
  var MEDIA = 'educacion-media';
  var BACH = 'educacion-media-superior';

  var MISSIONS = [
    mission('tierra-movimientos', 'anep-ebi-tierra-espacio-t4-g6',
      metadata('T2', 'Día polar', 'Día polar', 'Sistema solar', 'm-meteo', 'Observatorio', 'Explicar el día y la noche y el día polar.', ['cienciasTierra', 'espacio', 'movimientos', PRIMARIA], 1, 6, ['rotacion', 'traslacion', 'sistema-solar']),
      'En verano el sol no se pone nunca acá. Ayudame a explicárselo a los visitantes.',
      'Pensá en cómo gira la Tierra sobre sí misma y en que su eje está inclinado.',
      [q('En la base, durante el verano, hay sol las 24 horas.', '¿Por qué pasa esto en la Antártida?', ['Por la inclinación del eje de la Tierra', 'Porque la Antártida está más cerca del Sol', 'Porque la Luna refleja la luz del Sol', 'Porque la Tierra deja de girar'], 1),
       q('Todos los días el Sol sale y se pone.', '¿Qué movimiento de la Tierra produce el día y la noche?', ['La traslación', 'La rotación', 'La inclinación', 'La órbita de la Luna'], 2),
       q('El observatorio estudia los planetas del sistema solar.', '¿Cuál es el planeta más cercano al Sol?', ['Venus', 'Marte', 'Mercurio', 'Tierra'], 3)]),

    mission('lengua-bitacora', 'anep-ebi-lengua-t5-g7',
      metadata('L1', 'Bitácora de la base', 'Bitácora', 'Escritura', 'm-dorms', 'Dormitorios', 'Revisar la bitácora de la base antes de enviarla.', ['lengua', 'escritura', 'ortografia', MEDIA], 1, 6, ['ortografia', 'verbos', 'tipos-de-texto']),
      'La bitácora sale hoy para el continente y no puede tener errores.',
      'Leé cada opción en voz alta y pensá qué función cumple cada palabra.',
      [q('Hay que copiar una frase en la bitácora.', '¿Cuál está bien escrita?', ['Mañana hay tormenta de nieve.', 'Mañana ay tormenta de nieve.', 'Mañana ahí tormenta de nieve.', 'Mañana hai tormenta de nieve.'], 1),
       q('En la bitácora dice: Los científicos midieron el hielo del glaciar.', '¿Cuál es el verbo de la oración?', ['científicos', 'midieron', 'hielo', 'glaciar'], 2),
       q('En la pared hay una lista de pasos numerados para armar una carpa de emergencia.', '¿Qué tipo de texto es?', ['Narrativo', 'Poético', 'Instructivo', 'Argumentativo'], 3),
       q('La bitácora dice que el viento era gélido.', '¿Qué palabra significa lo mismo que gélido?', ['Helado', 'Fuerte', 'Suave', 'Húmedo'], 1)]),

    mission('visual-color', 'anep-ebi-comunicacion-visual-t5-g7',
      metadata('V1', 'Señales de colores', 'Colores', 'Lenguaje visual', 'm-workshop', 'Taller', 'Elegir los colores de las señales de la base.', ['artesVisuales', 'lenguaje', 'color', MEDIA], 1, 6, ['color', 'mezclas', 'colores-frios']),
      'Hay que pintar señales nuevas y se me mezclaron los tarros de pintura.',
      'Recordá el círculo cromático: qué colores no se obtienen mezclando y cuáles dan sensación de frío.',
      [q('En el taller hay pinturas para mezclar.', 'Tradicionalmente, ¿cuáles son los colores primarios de los pigmentos?', ['Rojo, amarillo y azul', 'Verde, naranja y violeta', 'Blanco, negro y gris', 'Rojo, verde y blanco'], 1),
       q('Para una señal hace falta un color que no está en los tarros.', '¿Qué color se obtiene al mezclar azul y amarillo?', ['Naranja', 'Verde', 'Violeta', 'Marrón'], 2),
       q('La señal del depósito de hielo tiene que transmitir frío.', '¿Cuál de estos es un color frío?', ['Rojo', 'Naranja', 'Azul', 'Amarillo'], 3)]),

    mission('ingles-reporte', 'anep-ebi-ingles-t5-g8',
      metadata('I1', 'Reporte internacional', 'Inglés', 'Comunicación', 'm-comms', 'Comunicaciones', 'Completar el reporte en inglés para las otras bases.', ['ingles', 'gramatica', 'pasado', MEDIA], 2, 8, ['vocabulario', 'pasado-simple', 'comparativos']),
      'Las otras bases del continente leen nuestro reporte en inglés. Ayudame a completarlo.',
      'Fijate si la oración habla del pasado y si compara dos cosas.',
      [q('Weather report: the temperature is minus 25 degrees.', 'Complete: It is very ___ today.', ['cold', 'hot', 'sunny', 'dry'], 1),
       q('Science report: yesterday we visited the coast.', 'Complete: Yesterday the scientists ___ a penguin colony.', ['see', 'saw', 'seeing', 'sees'], 2),
       q('Geography note: we compare Antarctica and Uruguay.', 'Complete: Antarctica is ___ than Uruguay.', ['cold', 'coldest', 'colder', 'more cold'], 3),
       q('Supply list: we need boots for the ice.', 'Which word means nieve in English?', ['snow', 'rain', 'wind', 'cloud'], 1)]),

    mission('musica-candombe', 'anep-ebi-musica-t5-g8',
      metadata('M1', 'Noche de candombe', 'Música', 'Lenguaje musical', 'm-kitchen', 'Comedor', 'Preparar la fiesta uruguaya de la base.', ['musica', 'cultura', 'candombe', MEDIA], 2, 8, ['candombe', 'escala', 'compas']),
      'Para el fin de invierno vamos a armar una cuerda de tambores en el comedor.',
      'Pensá en la llamada de los barrios de Montevideo y en cómo se cuentan los tiempos de un compás.',
      [q('Para la llamada hacen falta los tres tambores del candombe.', '¿Cuáles son?', ['Chico, repique y piano', 'Bombo, caja y platillo', 'Redoblante, timbal y güiro', 'Surdo, tamborim y cuíca'], 1),
       q('Para afinar la guitarra cantamos do, re, mi, fa, sol, la, si.', '¿Cuántas notas distintas tiene esa escala?', ['Cinco', 'Siete', 'Ocho', 'Doce'], 2),
       q('La canción de la fiesta está en compás de 4/4.', '¿Cuántos tiempos tiene cada compás?', ['Dos', 'Tres', 'Cuatro', 'Seis'], 3)]),

    mission('historia-antartida', 'anep-ebi-historia-t5-g7',
      metadata('H1', 'Archivo histórico', 'Historia antártica', 'Exploración', 'm-ice', 'Archivo', 'Ordenar el archivo histórico de la Antártida.', ['historia', 'antartida', 'tratado', MEDIA], 2, 8, ['tratado-antartico', 'exploracion', 'base-artigas']),
      'El archivo histórico se desordenó con la tormenta. Necesito recuperar los datos.',
      'Recordá que la Antártida no pertenece a un solo país y que Uruguay tiene su base en las islas Shetland del Sur.',
      [q('Un documento del archivo habla del acuerdo internacional que rige la Antártida.', '¿En qué año se firmó el Tratado Antártico?', ['1959', '1945', '1982', '2001'], 1),
       q('El Tratado Antártico regula cómo se puede usar el continente.', '¿Qué establece sobre la Antártida?', ['Que se divide entre los países más cercanos', 'Que se usa solo con fines pacíficos y para la ciencia', 'Que se puede explotar el petróleo libremente', 'Que pertenece a Naciones Unidas'], 2),
       q('Uruguay tiene una base científica permanente en la Antártida desde 1984.', '¿En qué isla está la Base Científica Antártica Artigas?', ['Isla Decepción', 'Isla Livingston', 'Isla Rey Jorge', 'Isla Ross'], 3),
       q('En 1911 una expedición llegó por primera vez al Polo Sur.', '¿Quién la dirigía?', ['Roald Amundsen', 'Robert Scott', 'Ernest Shackleton', 'Cristóbal Colón'], 1)]),

    mission('historia-artigas', 'anep-ebi-historia-t5-g8',
      metadata('H2', 'Base Artigas', 'Artiguismo', 'Historia del Uruguay', 'm-hangar', 'Sala de reuniones', 'Preparar la muestra sobre José Artigas para el aniversario de la base.', ['historia', 'uruguay', 'artiguismo', MEDIA], 3, 10, ['artigas', 'revolucion', 'documentos']),
      'La base lleva el nombre de Artigas. Para el aniversario armamos una muestra sobre él.',
      'Ubicá cada hecho entre 1811 y 1815, en la Banda Oriental y las Provincias Unidas.',
      [q('En 1813 Artigas redactó instrucciones para sus diputados.', '¿A qué asamblea iban dirigidas las Instrucciones del Año XIII?', ['A la Asamblea Constituyente reunida en Buenos Aires', 'A las Cortes de Cádiz', 'Al Congreso de Tucumán de 1816', 'A la Asamblea de Florida de 1825'], 1),
       q('En 1815 se aprobó un reglamento para repartir tierras en la campaña.', '¿Cuál era su idea central?', ['Vender las tierras a quien pagara más', 'Que los más infelices fueran los más privilegiados', 'Devolver todas las tierras a la corona española', 'Prohibir la cría de ganado'], 2),
       q('El 18 de mayo de 1811 las fuerzas de Artigas lograron una victoria importante.', '¿Cómo se llama esa batalla?', ['Batalla de Sarandí', 'Batalla de Ituzaingó', 'Batalla de Las Piedras', 'Batalla de Cagancha'], 3)]),

    mission('ciudadania-consejo', 'anep-ebi-ciudadania-t6-g9',
      metadata('D1', 'Consejo de la base', 'Ciudadanía', 'Democracia', 'm-dorms', 'Sala común', 'Organizar el consejo de convivencia de la base.', ['ciudadania', 'democracia', 'poderes', MEDIA], 3, 10, ['constitucion', 'derechos-humanos', 'voto']),
      'Vamos a organizar la convivencia de la base como se organiza un país.',
      'Pensá en la Constitución de Uruguay y en los acuerdos internacionales después de la Segunda Guerra Mundial.',
      [q('El consejo copia la forma en que se reparte el poder en Uruguay.', '¿Cuáles son los poderes del Estado según la Constitución?', ['Legislativo, Ejecutivo y Judicial', 'Municipal, Departamental y Nacional', 'Electoral, Militar y Policial', 'Público, Privado y Mixto'], 1),
       q('Para elegir al coordinador de la base se vota como en las elecciones nacionales.', '¿Desde qué edad se puede votar en Uruguay?', ['16 años', '18 años', '21 años', '25 años'], 2),
       q('En la entrada de la base hay una copia de un documento aprobado por Naciones Unidas en 1948.', '¿Qué documento es?', ['El Tratado Antártico', 'La Constitución de Uruguay', 'La Declaración Universal de Derechos Humanos', 'El Protocolo de Kioto'], 3)]),

    mission('literatura-biblioteca', 'anep-ems-literatura-t7-g1',
      metadata('L2', 'Biblioteca de la base', 'Literatura', 'Autores uruguayos', 'm-lab', 'Biblioteca', 'Ordenar la biblioteca de autores uruguayos.', ['literatura', 'autores', 'uruguaya', BACH], 3, 10, ['literatura-uruguaya', 'figuras-retoricas']),
      'La biblioteca de la base tiene libros de autores uruguayos sin etiquetar.',
      'Recordá a los autores del Novecientos y de la Generación del 45, y cómo se le dan rasgos humanos a las cosas.',
      [q('Un libro de cuentos de 1917 tiene historias de la selva de Misiones.', '¿Quién escribió Cuentos de amor de locura y de muerte?', ['Horacio Quiroga', 'Juan Carlos Onetti', 'Eduardo Galeano', 'Felisberto Hernández'], 1),
       q('Una novela en forma de diario cuenta los últimos meses de trabajo de un oficinista.', '¿Quién escribió La tregua?', ['Idea Vilariño', 'Mario Benedetti', 'Delmira Agustini', 'Juan Zorrilla de San Martín'], 2),
       q('Un libro de poemas de 1919 hizo famosa a una poeta uruguaya.', '¿Quién escribió Las lenguas de diamante?', ['Delmira Agustini', 'María Eugenia Vaz Ferreira', 'Juana de Ibarbourou', 'Circe Maia'], 3),
       q('Un poema del diario de la base dice: el hielo lloraba bajo el sol.', '¿Qué recurso literario se usa?', ['Personificación', 'Hipérbole', 'Onomatopeya', 'Aliteración'], 1)]),

    mission('filosofia-debate', 'anep-ems-filosofia-t7-g1',
      metadata('P1', 'Debate en la base', 'Filosofía', 'Argumentación', 'm-green', 'Sala común', 'Analizar los argumentos del debate de la base.', ['filosofia', 'logica', 'falacias', BACH], 5, 12, ['razonamiento-deductivo', 'falacias', 'argumentacion']),
      'En el debate de anoche hubo argumentos buenos y otros tramposos. Analicémoslos.',
      'Preguntate si la conclusión se sigue necesariamente de las premisas o si el argumento ataca a la persona o se apoya en lo que no se sabe.',
      [q('Todos los pingüinos son aves. Pepe es un pingüino. Por lo tanto, Pepe es un ave.', '¿Qué tipo de razonamiento es?', ['Deductivo', 'Inductivo', 'Una falacia ad hominem', 'Una analogía'], 1),
       q('Alguien dijo: nadie probó que no haya vida extraterrestre bajo el hielo, entonces la hay.', '¿Qué falacia comete?', ['Ad hominem', 'Apelación a la ignorancia', 'Falsa causa', 'Generalización apresurada'], 2),
       q('Otro dijo: no le hagan caso a la bióloga sobre el kril, porque llegó tarde a la reunión.', '¿Qué falacia comete?', ['Apelación a la ignorancia', 'Generalización apresurada', 'Ad hominem', 'Pendiente resbaladiza'], 3)])
  ];

  function freeze(value){
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  window.CRIOS_SUBJECT_CHOICE_MISSIONS = freeze({
    version: '1.0.0',
    list: function(){ return MISSIONS; },
    get: function(missionId){ return MISSIONS.filter(function(m){ return m.missionId === missionId; })[0] || null; }
  });
  freeze(MISSIONS);
})();
