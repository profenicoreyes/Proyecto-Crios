'use strict';

// Misiones de los módulos nuevos de la base, para el banco de misiones de
// Studio. Se escriben una sola vez en js/base/base-module-missions.js (formato
// publicable) y acá se registran con generar() y contenido() equivalentes.
(function registrarMisionesDeModulos(){
  const fuentes = typeof window !== 'undefined'
    ? [window.CRIOS_BASE_MODULE_MISSIONS, window.CRIOS_SUBJECT_MISSIONS, window.CRIOS_SUBJECT_CHOICE_MISSIONS, window.CRIOS_SUBJECT_GAME_MISSIONS, window.CRIOS_BANCO_MISIONES].filter(Boolean)
    : [];
  if (!fuentes.length || typeof REGISTRO_MISIONES === 'undefined') return;

  const OPERACIONES = {add: (a, b) => a + b, subtract: (a, b) => a - b, multiply: (a, b) => a * b, divide: (a, b) => a / b};
  function evaluar(nodo, valores){
    if (nodo.type === 'number') return nodo.value;
    if (nodo.type === 'variable') return valores[nodo.name];
    return OPERACIONES[nodo.type](evaluar(nodo.left, valores), evaluar(nodo.right, valores));
  }
  function completar(plantilla, valores){ return plantilla.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g, (m, nombre) => String(valores[nombre])); }
  const ESTILOS = {primary: 'fill="none" stroke="#80e8ff" stroke-width="4"', accent: 'fill="none" stroke="#ffb62e" stroke-width="4"', danger: 'fill="none" stroke="#ff5b6b" stroke-width="4"', label: 'fill="#dff9ff" font-size="18" font-family="Arial" text-anchor="middle"', muted: 'fill="#9cb8c2" font-size="16" font-family="Arial" text-anchor="middle"'};
  function dibujar(escena, valores){
    const partes = escena.primitives.map((p) => {
      const estilo = ESTILOS[p.role];
      if (p.type === 'rect') return `<rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" ${estilo}/>`;
      if (p.type === 'circle') return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" ${estilo}/>`;
      if (p.type === 'line') return `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" ${estilo}/>`;
      if (p.type === 'polygon') return `<polygon points="${p.points.map((q) => q.x + ',' + q.y).join(' ')}" ${estilo}/>`;
      if (p.type === 'text') return `<text x="${p.x}" y="${p.y}" ${estilo}>${completar(p.text, valores)}</text>`;
      return '';
    });
    return `<svg viewBox="0 0 ${escena.width} ${escena.height}">${partes.join('')}</svg>`;
  }

  function escapar(texto){ return String(texto).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function registrarOpcionMultiple(item){
    const p = item.payload;
    const m = p.metadata;
    REGISTRO_MISIONES.registrar({
      id: item.missionId,
      banco: item.banco || null,
      numero: m.number,
      titulo: m.title,
      nombreCorto: m.shortTitle,
      mapa: Object.freeze({titulo: m.map.title, subtitulo: m.map.subtitle, clase: m.map.styleToken}),
      clasificacion: Object.freeze({materia: m.classification.subject, tema: m.classification.topic, subtema: m.classification.subtopic, nivel: m.classification.level, dificultad: m.classification.difficulty}),
      curriculum: CRIOS_CURRICULUM.createMissionReference(item.curriculumId),
      narrativa: Object.freeze({ubicacion: m.narrative.location, objetivo: m.narrative.objective}),
      tipoActividad: m.activity.type,
      duracionEstimadaMinutos: m.activity.durationMinutes,
      etiquetas: Object.freeze(m.activity.tags.slice()),
      modulo: item.moduleId,
      mensajeAria: p.presentation.ariaMessage,
      ejemploProcedimiento: '',
      unidad: 'opción',
      generar(aleatorio, variante) {
        const indice = Math.floor(aleatorio() * p.items.length);
        return {variant: variante, item: indice, expected: p.items[indice].correct, required: [], alternatives: [], hint: p.presentation.hint};
      },
      contenido(d) {
        const pregunta = p.items[d.item];
        return {text: escapar(pregunta.statement), question: pregunta.question, svg: '', options: pregunta.options.slice()};
      }
    });
  }

  // Misma tanda que el handler crios.game.penguin-colonies (Fisher-Yates con la semilla
  // y al menos un pingüino de cada colonia).
  function sortearTanda(juego, aleatorio){
    const orden = juego.penguins.map((_, i) => i);
    for (let i = orden.length - 1; i > 0; i -= 1) { const j = Math.floor(aleatorio() * (i + 1)); const t = orden[i]; orden[i] = orden[j]; orden[j] = t; }
    const tanda = orden.slice(0, juego.roundSize);
    juego.colonies.forEach((colonia) => {
      if (tanda.some((i) => juego.penguins[i].colony === colonia.key)) return;
      const repuesto = orden.slice(juego.roundSize).filter((i) => juego.penguins[i].colony === colonia.key)[0];
      const cuenta = {}; tanda.forEach((i) => { const k = juego.penguins[i].colony; cuenta[k] = (cuenta[k] || 0) + 1; });
      for (let r = tanda.length - 1; r >= 0; r -= 1) { if (cuenta[juego.penguins[tanda[r]].colony] > 1) { tanda[r] = repuesto; break; } }
    });
    return tanda;
  }
  function registrarMinijuego(item){
    const p = item.payload;
    const m = p.metadata;
    REGISTRO_MISIONES.registrar({
      id: item.missionId,
      banco: item.banco || null,
      numero: m.number,
      titulo: m.title,
      nombreCorto: m.shortTitle,
      mapa: Object.freeze({titulo: m.map.title, subtitulo: m.map.subtitle, clase: m.map.styleToken}),
      clasificacion: Object.freeze({materia: m.classification.subject, tema: m.classification.topic, subtema: m.classification.subtopic, nivel: m.classification.level, dificultad: m.classification.difficulty}),
      curriculum: CRIOS_CURRICULUM.createMissionReference(item.curriculumId),
      narrativa: Object.freeze({ubicacion: m.narrative.location, objetivo: m.narrative.objective}),
      tipoActividad: m.activity.type,
      duracionEstimadaMinutos: m.activity.durationMinutes,
      etiquetas: Object.freeze(m.activity.tags.slice()),
      modulo: item.moduleId,
      mensajeAria: p.presentation.ariaMessage,
      ejemploProcedimiento: '',
      unidad: 'pingüinos',
      generar(aleatorio, variante) {
        const tanda = sortearTanda(p.game, aleatorio);
        return {variant: variante, round: tanda, expected: tanda.length, required: [], alternatives: [], hint: p.presentation.hint};
      },
      contenido(d) {
        return {text: escapar(p.presentation.statement), question: p.presentation.instructions, svg: '', game: {
          kind: 'penguin-colonies',
          colonies: p.game.colonies.map((c) => ({key: c.key, label: c.label})),
          penguins: d.round.map((i) => ({text: p.game.penguins[i].text, colony: p.game.penguins[i].colony})),
          mistakesAllowed: p.game.mistakesAllowed,
          laneSeconds: p.game.laneSeconds
        }};
      }
    });
  }

  // Ordená y ejecutá, Repartí en la base y La escoba: las reglas están en
  // js/runtime/minigames/base-games-logic.js, igual que en el juego.
  const JUEGOS_BASE = {'crios.game.sequence': ['ordenar', 'pasos'], 'crios.game.sort': ['repartir', 'cosas'], 'crios.game.escoba': ['escoba', 'rondas'], 'crios.game.greenhouse': ['invernadero', 'niveles'], 'crios.game.launcher': ['viveres', 'niveles']};
  function escaparTodo(texto){ return escapar(texto).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function registrarJuegoBase(item){
    const L = window.CRIOS_BASE_GAMES_LOGIC;
    if (!L) return;
    const formato = JUEGOS_BASE[item.handlerId][0];
    const p = item.payload;
    const m = p.metadata;
    REGISTRO_MISIONES.registrar({
      id: item.missionId,
      banco: item.banco || null,
      numero: m.number,
      titulo: m.title,
      nombreCorto: m.shortTitle,
      mapa: Object.freeze({titulo: m.map.title, subtitulo: m.map.subtitle, clase: m.map.styleToken}),
      clasificacion: Object.freeze({materia: m.classification.subject, tema: m.classification.topic, subtema: m.classification.subtopic, nivel: m.classification.level, dificultad: m.classification.difficulty}),
      curriculum: CRIOS_CURRICULUM.createMissionReference(item.curriculumId),
      narrativa: Object.freeze({ubicacion: m.narrative.location, objetivo: m.narrative.objective}),
      tipoActividad: m.activity.type,
      duracionEstimadaMinutos: m.activity.durationMinutes,
      etiquetas: Object.freeze(m.activity.tags.slice()),
      modulo: item.moduleId,
      mensajeAria: p.presentation.ariaMessage,
      ejemploProcedimiento: '',
      unidad: JUEGOS_BASE[item.handlerId][1],
      generar(aleatorio, variante) {
        return {variant: variante, values: L.generar(formato, p.game, aleatorio), expected: L.esperado(formato, p.game), required: [], alternatives: [], hint: p.presentation.hint};
      },
      contenido(d) {
        return {text: escaparTodo(p.presentation.statement), question: p.presentation.instructions, svg: '', game: L.contenidoJuego(formato, p.game, p.presentation, d.values)};
      }
    });
  }

  fuentes.forEach((fuente) => fuente.list().forEach((item) => {
    if (JUEGOS_BASE[item.handlerId]) { registrarJuegoBase(item); return; }
    if (item.handlerId === 'crios.game.penguin-colonies') { registrarMinijuego(item); return; }
    if (item.handlerId === 'crios.choice.declarative') { registrarOpcionMultiple(item); return; }
    const p = item.payload;
    const m = p.metadata;
    REGISTRO_MISIONES.registrar({
      id: item.missionId,
      banco: item.banco || null,
      numero: m.number,
      titulo: m.title,
      nombreCorto: m.shortTitle,
      mapa: Object.freeze({titulo: m.map.title, subtitulo: m.map.subtitle, clase: m.map.styleToken}),
      clasificacion: Object.freeze({materia: m.classification.subject, tema: m.classification.topic, subtema: m.classification.subtopic, nivel: m.classification.level, dificultad: m.classification.difficulty}),
      curriculum: CRIOS_CURRICULUM.createMissionReference(item.curriculumId || 'anep-ebi-matematica-t5-g7-areas'),
      narrativa: Object.freeze({ubicacion: m.narrative.location, objetivo: m.narrative.objective}),
      tipoActividad: m.activity.type,
      duracionEstimadaMinutos: m.activity.durationMinutes,
      etiquetas: Object.freeze(m.activity.tags.slice()),
      modulo: item.moduleId,
      mensajeAria: p.presentation.ariaMessage,
      ejemploProcedimiento: p.presentation.procedurePlaceholder,
      unidad: p.assessment.unit,
      generar(aleatorio, variante) {
        const valores = {variant: variante};
        p.generation.variables.forEach((x) => { valores[x.name] = elegirAlAzar(x.values, aleatorio); });
        p.generation.constants.forEach((x) => { valores[x.name] = x.value; });
        p.generation.derived.forEach((x) => { valores[x.name] = evaluar(x.expression, valores); });
        valores.expected = evaluar(p.assessment.answerExpression, valores);
        valores.required = p.assessment.operands.map((n) => valores[n]);
        valores.alternatives = p.assessment.alternativeOperands.map((set) => set.map((n) => valores[n]));
        valores.hint = p.presentation.hint;
        return valores;
      },
      contenido(d) {
        return {text: completar(p.presentation.statement, d), question: completar(p.presentation.question, d), svg: dibujar(p.presentation.scene, d)};
      }
    });
  }));
})();
