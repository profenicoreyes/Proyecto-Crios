/*
 * CRIOS OS — Taxonomía académica
 * Define las materias, temas y subtemas disponibles para clasificar misiones.
 */
'use strict';

const TAXONOMIA_CRIOS = Object.freeze({
  materias: Object.freeze({
    matematica: Object.freeze({
      etiqueta: 'Matemática',
      temas: Object.freeze({
        geometria: Object.freeze({
          etiqueta: 'Geometría',
          subtemas: Object.freeze({
            calculoAreas: Object.freeze({
              etiqueta: 'Cálculo de áreas'
            })
          })
        })
      })
    })
  })
});

function obtenerEtiquetaTaxonomia(clasificacion) {
  const materia = TAXONOMIA_CRIOS.materias[clasificacion.materia];
  const tema = materia && materia.temas[clasificacion.tema];
  const subtema = tema && tema.subtemas[clasificacion.subtema];

  return {
    materia: materia ? materia.etiqueta : clasificacion.materia,
    tema: tema ? tema.etiqueta : clasificacion.tema,
    subtema: subtema ? subtema.etiqueta : clasificacion.subtema
  };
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
