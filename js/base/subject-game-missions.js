/* CRIOS — minijuegos "Pingüinos a la colonia" (formato publicable)
 *
 * Handler crios.game.penguin-colonies. Cada juego trae colonias (categorías)
 * y una lista de pingüinos con una palabra o un dato; cada estudiante recibe
 * una tanda sorteada de esa lista.
 */
(function(){
  'use strict';

  function metadata(num, title, shortTitle, subtitle, token, location, objective, c, difficulty, minutes, tags){
    return {number: num, title: title, shortTitle: shortTitle, map: {title: title, subtitle: subtitle, styleToken: token},
      classification: {subject: c[0], topic: c[1], subtopic: c[2], level: c[3], difficulty: difficulty},
      narrative: {location: location, objective: objective},
      activity: {type: 'minijuego-clasificar', durationMinutes: minutes, tags: tags}};
  }
  function penguins(map){
    var out = [];
    Object.keys(map).forEach(function(colony){ map[colony].forEach(function(text){ out.push({text: text, colony: colony}); }); });
    return out;
  }
  function mission(missionId, curriculumId, meta, game, presentation){
    return {missionId: missionId, moduleId: null, curriculumId: curriculumId, handlerId: 'crios.game.penguin-colonies', handlerVersion: '1.0.0',
      payload: {metadata: meta, game: game, presentation: presentation}};
  }
  var MEDIA = 'educacion-media';

  var MISSIONS = [
    mission('juego-palabras', 'anep-ebi-lengua-t5-g7',
      metadata('J1', 'Colonia de las palabras', 'Palabras', 'Minijuego', 'm-dorms', 'Colonia norte', 'Llevar cada palabra a su colonia: sustantivos, verbos y adjetivos.', ['lengua', 'gramatica', 'clasesPalabras', MEDIA], 1, 6, ['minijuego', 'sustantivos', 'verbos', 'adjetivos']),
      {colonies: [{key: 'sustantivo', label: 'Sustantivos'}, {key: 'verbo', label: 'Verbos'}, {key: 'adjetivo', label: 'Adjetivos'}],
       penguins: penguins({
         sustantivo: ['hielo', 'pingüino', 'tormenta', 'antena', 'brújula', 'nieve', 'trineo', 'témpano'],
         verbo: ['nadar', 'medir', 'investigar', 'congelar', 'explorar', 'resbalar', 'observar', 'navegar'],
         adjetivo: ['gélido', 'valiente', 'resbaladizo', 'enorme', 'silencioso', 'brillante', 'veloz', 'polar']
       }),
       roundSize: 10, mistakesAllowed: 3, laneSeconds: 9},
      {ariaMessage: 'Se mezclaron los pingüinos de las tres colonias. Cada uno lleva una palabra: ayudalos a volver.',
       statement: 'Cada pingüino lleva una palabra. Los sustantivos nombran cosas, los verbos son acciones y los adjetivos dicen cómo son las cosas.',
       instructions: 'Tocá la colonia de cada pingüino antes de que se pase. Usá el témpano para frenar la fila y la brújula si dudás.',
       hint: 'Probá la palabra en una frase: si va después de el o la es un sustantivo, si termina en ar, er o ir es un verbo, y si podés decir es muy... es un adjetivo.'}),

    mission('juego-trama', 'anep-ebi-biologia-t5-g8',
      metadata('J2', 'Colonia de la trama trófica', 'Trama trófica', 'Minijuego', 'm-ice', 'Costa', 'Ubicar cada ser vivo antártico en su lugar de la trama trófica.', ['biologia', 'ecosistemas', 'tramasTroficas', MEDIA], 3, 8, ['minijuego', 'productores', 'consumidores', 'descomponedores']),
      {colonies: [{key: 'productor', label: 'Productores'}, {key: 'consumidor', label: 'Consumidores'}, {key: 'descomponedor', label: 'Descomponedores'}],
       penguins: penguins({
         productor: ['fitoplancton', 'algas de hielo', 'musgo antártico', 'pasto antártico'],
         consumidor: ['kril', 'pingüino emperador', 'foca leopardo', 'orca', 'ballena azul', 'skúa', 'petrel', 'calamar'],
         descomponedor: ['bacterias del suelo', 'hongos del suelo', 'bacterias del fondo marino']
       }),
       roundSize: 10, mistakesAllowed: 2, laneSeconds: 8},
      {ariaMessage: 'Estoy armando el mapa de la trama trófica de la costa. Cada pingüino trae un ser vivo.',
       statement: 'Los productores fabrican su alimento con la luz del sol, los consumidores se alimentan de otros seres vivos y los descomponedores transforman los restos.',
       instructions: 'Mandá cada ser vivo a su colonia antes de que se pase. Tenés pocos errores permitidos.',
       hint: 'Preguntate de dónde saca su energía: si hace fotosíntesis es productor, si come a otros es consumidor y si se alimenta de restos es descomponedor.'}),

    mission('juego-mezclas', 'anep-ebi-fisicoquimica-t5-g8',
      metadata('J3', 'Colonia de las mezclas', 'Mezclas', 'Minijuego', 'm-lab', 'Laboratorio', 'Clasificar las mezclas del laboratorio en homogéneas y heterogéneas.', ['fisicoQuimica', 'materia', 'mezclas', MEDIA], 5, 8, ['minijuego', 'mezclas-homogeneas', 'mezclas-heterogeneas']),
      {colonies: [{key: 'homogenea', label: 'Homogéneas'}, {key: 'heterogenea', label: 'Heterogéneas'}],
       penguins: penguins({
         homogenea: ['aire', 'agua de mar filtrada', 'té con azúcar', 'acero', 'suero fisiológico', 'vinagre', 'bronce'],
         heterogenea: ['agua y aceite', 'arena con agua', 'granito', 'ensalada', 'sopa de verduras', 'nieve con piedras', 'barro']
       }),
       roundSize: 12, mistakesAllowed: 1, laneSeconds: 6},
      {ariaMessage: 'En el laboratorio se mezclaron las muestras. Rápido: la fila se mueve ligero.',
       statement: 'En una mezcla homogénea no se distinguen sus componentes, ni con lupa. En una heterogénea se ven las partes o las fases.',
       instructions: 'Tocá Homogéneas o Heterogéneas para cada muestra. Solo podés equivocarte una vez.',
       hint: 'Imaginá la muestra en un frasco transparente: si se ven capas, granos o pedazos distintos, es heterogénea.'})
  ];

  function freeze(value){
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(function(key){ freeze(value[key]); });
    return Object.freeze(value);
  }

  window.CRIOS_SUBJECT_GAME_MISSIONS = freeze({
    version: '1.0.0',
    list: function(){ return MISSIONS; },
    get: function(missionId){ return MISSIONS.filter(function(m){ return m.missionId === missionId; })[0] || null; }
  });
  freeze(MISSIONS);
})();
