/*
 * CRIOS OS — Taxonomía académica
 * Define las asignaturas, temas, contenidos y niveles de dificultad
 * que se usan para clasificar los ejercicios (misiones) y filtrarlos en Studio.
 * Los identificadores son estables: una misión guarda solo los ids.
 */
'use strict';

const TAXONOMIA_CRIOS = (() => {
  function congelar(valor) {
    if (valor && typeof valor === 'object') {
      Object.values(valor).forEach(congelar);
      Object.freeze(valor);
    }
    return valor;
  }

  function temas(definicion) {
    const salida = {};
    Object.keys(definicion).forEach((id) => {
      const [etiqueta, subtemas] = definicion[id];
      const lista = {};
      Object.keys(subtemas).forEach((subId) => { lista[subId] = { etiqueta: subtemas[subId] }; });
      salida[id] = { etiqueta, subtemas: lista };
    });
    return salida;
  }

  return congelar({
    materias: {
      matematica: {
        etiqueta: 'Matemática',
        temas: temas({
          numeros: ['Números y operaciones', {
            enteros: 'Números enteros', fracciones: 'Fracciones y decimales',
            porcentajes: 'Porcentajes', proporcionalidad: 'Proporcionalidad'
          }],
          algebra: ['Álgebra y funciones', {
            expresiones: 'Expresiones algebraicas', ecuaciones: 'Ecuaciones',
            funcionesLineales: 'Funciones lineales'
          }],
          geometria: ['Geometría', {
            calculoAreas: 'Cálculo de áreas', perimetros: 'Perímetros',
            volumenes: 'Volúmenes', angulos: 'Ángulos', pitagoras: 'Teorema de Pitágoras'
          }],
          estadistica: ['Estadística y probabilidad', {
            centralidad: 'Medidas de centralidad', graficos: 'Tablas y gráficos',
            probabilidad: 'Probabilidad'
          }]
        })
      },
      fisica: {
        etiqueta: 'Física',
        temas: temas({
          movimiento: ['Movimiento', { velocidad: 'Velocidad y tiempo', aceleracion: 'Aceleración' }],
          energia: ['Energía', { calor: 'Calor y temperatura', electricidad: 'Circuitos eléctricos', potencia: 'Potencia y consumo' }]
        })
      },
      quimica: {
        etiqueta: 'Química',
        temas: temas({
          materia: ['Materia y sus propiedades', { densidad: 'Densidad', estados: 'Estados y cambios de estado' }],
          soluciones: ['Soluciones', { concentracion: 'Concentración', mezclas: 'Mezclas y separación' }]
        })
      },
      biologia: {
        etiqueta: 'Biología',
        temas: temas({
          ecosistemas: ['Ecosistemas', { tramasTroficas: 'Tramas tróficas', poblaciones: 'Poblaciones' }],
          cuerpoHumano: ['Cuerpo humano', { nutricion: 'Nutrición y energía', salud: 'Salud en ambientes extremos' }]
        })
      },
      geografia: {
        etiqueta: 'Geografía',
        temas: temas({
          cartografia: ['Cartografía', { escalas: 'Escalas', coordenadas: 'Coordenadas geográficas' }],
          clima: ['Clima', { temperatura: 'Temperatura y registros', husosHorarios: 'Husos horarios' }]
        })
      },
      historia: {
        etiqueta: 'Historia',
        temas: temas({
          antartida: ['Antártida', { exploracion: 'Exploración antártica', tratado: 'Tratado Antártico' }]
        })
      },
      lengua: {
        etiqueta: 'Lengua española',
        temas: temas({
          lectura: ['Lectura', { comprension: 'Comprensión lectora', textosInstructivos: 'Textos instructivos' }]
        })
      },
      ingles: {
        etiqueta: 'Inglés',
        temas: temas({
          vocabulario: ['Vocabulario', { clima: 'Weather and seasons', instrucciones: 'Instructions' }]
        })
      }
    },
    niveles: {
      inicial: { etiqueta: 'Inicial', desde: 1, hasta: 2 },
      intermedio: { etiqueta: 'Intermedio', desde: 3, hasta: 4 },
      avanzado: { etiqueta: 'Avanzado', desde: 5, hasta: 6 }
    }
  });
})();

function obtenerEtiquetaTaxonomia(clasificacion) {
  const datos = clasificacion || {};
  const materia = TAXONOMIA_CRIOS.materias[datos.materia];
  const tema = materia && materia.temas[datos.tema];
  const subtema = tema && tema.subtemas[datos.subtema];

  return {
    materia: materia ? materia.etiqueta : datos.materia,
    tema: tema ? tema.etiqueta : datos.tema,
    subtema: subtema ? subtema.etiqueta : datos.subtema
  };
}

function obtenerNivelTaxonomia(dificultad) {
  const valor = Math.round(Number(dificultad));
  const id = Object.keys(TAXONOMIA_CRIOS.niveles).find((clave) => {
    const nivel = TAXONOMIA_CRIOS.niveles[clave];
    return valor >= nivel.desde && valor <= nivel.hasta;
  });
  return id ? { id, etiqueta: TAXONOMIA_CRIOS.niveles[id].etiqueta } : null;
}

;
/* ---- js/datos/campanas.js ---- */
/*
 * CRIOS OS — Catálogo de campañas
 * Una campaña organiza un conjunto ordenado de misiones y conserva su propio progreso.
 */
'use strict';

const CAMPANAS_CRIOS = Object.freeze({
  reactivacionBaseAntartica: Object.freeze({
    id: 'reactivacion-base-antartica',
    titulo: 'Reactivación de la base antártica',
    descripcion: 'Recuperá los módulos esenciales del complejo mediante cálculos de áreas.',
    estado: 'publicada',
    orden: 1,
    clasificacion: Object.freeze({
      materia: 'matematica',
      tema: 'geometria',
      subtema: 'calculoAreas'
    }),
    narrativa: Object.freeze({
      lugar: 'Base científica CRIOS',
      objetivo: 'Restablecer la red de superficies operativas.'
    }),
    misiones: Object.freeze(['energy', 'greenhouse', 'ice', 'hangar'])
  })
});

const CAMPANA_INICIAL_ID = 'reactivacion-base-antartica';

function listarCampanas() {
  return Object.values(CAMPANAS_CRIOS)
    .slice()
    .sort((a, b) => (a.orden || 0) - (b.orden || 0));
}

function obtenerCampanaPorId(id) {
  return listarCampanas().find((campana) => campana.id === id) || null;
}

/* CRIOS bundle runtime-data (strict), generado por tools/build-runtime-bundles.js. No editar a mano.
 * Primer archivo: js/datos/taxonomia.js */
