/*
 * CRIOS OS — Taxonomía académica
 * Define las asignaturas de ANEP (Marco Curricular Nacional: Primaria, EBI,
 * Educación Media Superior y UTU) agrupadas por espacio curricular, con sus
 * temas, contenidos y niveles de dificultad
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
        espacio: 'cientificoMatematico',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          numeros: ['Números y operaciones', { naturales: 'Números naturales', enteros: 'Números enteros', fracciones: 'Fracciones y decimales', porcentajes: 'Porcentajes', proporcionalidad: 'Proporcionalidad', potencias: 'Potencias y raíces' }],
          algebra: ['Álgebra y funciones', { expresiones: 'Expresiones algebraicas', ecuaciones: 'Ecuaciones', sistemas: 'Sistemas de ecuaciones', funcionesLineales: 'Funciones lineales', funcionesCuadraticas: 'Funciones cuadráticas', exponencial: 'Funciones exponenciales' }],
          geometria: ['Geometría', { calculoAreas: 'Cálculo de áreas', perimetros: 'Perímetros', volumenes: 'Volúmenes', angulos: 'Ángulos', pitagoras: 'Teorema de Pitágoras', semejanza: 'Semejanza', trigonometria: 'Trigonometría', medidas: 'Unidades de medida' }],
          estadistica: ['Estadística y probabilidad', { centralidad: 'Medidas de centralidad', dispersion: 'Medidas de dispersión', graficos: 'Tablas y gráficos', probabilidad: 'Probabilidad', combinatoria: 'Combinatoria' }]
        })
      },
      fisicoQuimica: {
        etiqueta: 'Ciencias Físico-Químicas',
        espacio: 'cientificoMatematico',
        etapas: ['primaria', 'ebi'],
        temas: temas({
          materia: ['Materia y sus propiedades', { estados: 'Estados de la materia', mezclas: 'Mezclas y separación', densidad: 'Masa, volumen y densidad' }],
          energia: ['Energía', { formas: 'Formas y transformaciones', calor: 'Calor y temperatura' }],
          fuerzas: ['Fuerzas y movimiento', { fuerzas: 'Fuerzas', movimiento: 'Movimiento' }]
        })
      },
      fisica: {
        etiqueta: 'Física',
        espacio: 'cientificoMatematico',
        etapas: ['ebi', 'ems'],
        temas: temas({
          movimiento: ['Movimiento', { velocidad: 'Velocidad y tiempo', aceleracion: 'Aceleración', caidaLibre: 'Caída libre' }],
          dinamica: ['Fuerzas', { leyesNewton: 'Leyes de Newton', peso: 'Peso y masa', presion: 'Presión', equilibrio: 'Equilibrio de traslación' }],
          energia: ['Energía y trabajo', { trabajo: 'Trabajo y potencia', calor: 'Calor y temperatura', conservacion: 'Conservación de la energía' }],
          electricidad: ['Electricidad y magnetismo', { circuitos: 'Circuitos eléctricos', ohm: 'Ley de Ohm', consumo: 'Consumo eléctrico' }],
          ondas: ['Ondas, luz y sonido', { sonido: 'Sonido', luz: 'Luz y óptica' }]
        })
      },
      quimica: {
        etiqueta: 'Química',
        espacio: 'cientificoMatematico',
        etapas: ['ebi', 'ems'],
        temas: temas({
          materia: ['Materia', { propiedades: 'Propiedades de la materia', densidad: 'Densidad', cambiosEstado: 'Cambios de estado', sistemasMateriales: 'Sistemas materiales' }],
          atomo: ['Átomo y tabla periódica', { estructura: 'Estructura atómica', tabla: 'Tabla periódica', enlaces: 'Enlaces químicos' }],
          reacciones: ['Reacciones químicas', { ecuaciones: 'Ecuaciones químicas', estequiometria: 'Estequiometría', acidoBase: 'Ácidos y bases' }],
          soluciones: ['Soluciones', { concentracion: 'Concentración', solubilidad: 'Solubilidad' }]
        })
      },
      biologia: {
        etiqueta: 'Biología',
        espacio: 'cientificoMatematico',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          celula: ['Célula', { estructura: 'Estructura celular', division: 'División celular', metabolismo: 'Metabolismo' }],
          ecosistemas: ['Ecosistemas', { tramasTroficas: 'Tramas tróficas', poblaciones: 'Poblaciones', biodiversidad: 'Biodiversidad' }],
          cuerpoHumano: ['Cuerpo humano y salud', { nutricion: 'Nutrición y energía', sistemas: 'Sistemas del cuerpo', salud: 'Salud y ambientes extremos', esi: 'Educación sexual integral' }],
          genetica: ['Genética y evolución', { herencia: 'Herencia', evolucion: 'Evolución' }]
        })
      },
      cienciasTierra: {
        etiqueta: 'Ciencias de la Tierra y el Espacio',
        espacio: 'cientificoMatematico',
        etapas: ['primaria', 'ebi'],
        temas: temas({
          geologia: ['Geología', { rocas: 'Rocas y minerales', relieve: 'Relieve y procesos' }],
          espacio: ['Sistema solar', { planetas: 'Planetas', movimientos: 'Movimientos de la Tierra' }]
        })
      },
      astronomia: {
        etiqueta: 'Astronomía',
        espacio: 'cientificoMatematico',
        etapas: ['ems'],
        temas: temas({
          sistemaSolar: ['Sistema solar', { orbitas: 'Órbitas', escalas: 'Distancias y escalas' }],
          cielo: ['Observación del cielo', { coordenadas: 'Coordenadas celestes', estaciones: 'Estaciones y día polar' }],
          universo: ['Estrellas y universo', { estrellas: 'Estrellas', luz: 'Año luz y distancias' }]
        })
      },
      lengua: {
        etiqueta: 'Lengua española',
        espacio: 'comunicacion',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          lectura: ['Lectura y comprensión', { comprension: 'Comprensión lectora', inferencias: 'Inferencias', textosInstructivos: 'Textos instructivos', textosArgumentativos: 'Textos argumentativos' }],
          escritura: ['Escritura', { ortografia: 'Ortografía', puntuacion: 'Puntuación', cohesion: 'Cohesión y coherencia' }],
          gramatica: ['Gramática', { clasesPalabras: 'Clases de palabras', oracion: 'La oración', verbos: 'Verbos' }]
        })
      },
      literatura: {
        etiqueta: 'Literatura',
        espacio: 'comunicacion',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          generos: ['Géneros literarios', { narrativa: 'Narrativa', poesia: 'Poesía', teatro: 'Teatro' }],
          analisis: ['Análisis literario', { recursos: 'Recursos literarios', personajes: 'Personajes y narrador' }],
          autores: ['Literatura uruguaya y latinoamericana', { uruguaya: 'Autores uruguayos', latinoamericana: 'Autores latinoamericanos' }]
        })
      },
      comunicacionSociedad: {
        etiqueta: 'Comunicación y sociedad',
        espacio: 'comunicacion',
        etapas: ['ebi'],
        temas: temas({
          medios: ['Medios y discurso', { noticias: 'Noticias y fuentes', publicidad: 'Publicidad', redes: 'Redes sociales' }]
        })
      },
      ingles: {
        etiqueta: 'Inglés',
        espacio: 'comunicacion',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          vocabulario: ['Vocabulary', { clima: 'Weather and seasons', lugares: 'Places', profesiones: 'Jobs', numeros: 'Numbers and time' }],
          gramatica: ['Grammar', { presente: 'Present tenses', pasado: 'Past tenses', futuro: 'Future', comparativos: 'Comparatives' }],
          lectura: ['Reading', { comprension: 'Reading comprehension', instrucciones: 'Instructions' }]
        })
      },
      portugues: {
        etiqueta: 'Portugués',
        espacio: 'comunicacion',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          vocabulario: ['Vocabulario', { cotidiano: 'Vida cotidiana', numeros: 'Números y horas' }],
          lectura: ['Lectura', { comprension: 'Comprensión lectora' }]
        })
      },
      italianoFrances: {
        etiqueta: 'Otras lenguas extranjeras',
        espacio: 'comunicacion',
        etapas: ['ems'],
        temas: temas({
          frances: ['Francés', { vocabulario: 'Vocabulario', comprension: 'Comprensión' }],
          italiano: ['Italiano', { vocabulario: 'Vocabulario', comprension: 'Comprensión' }]
        })
      },
      historia: {
        etiqueta: 'Historia',
        espacio: 'cienciasSociales',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          antiguedad: ['Antigüedad', { civilizaciones: 'Primeras civilizaciones', grecoRomana: 'Grecia y Roma' }],
          medieval: ['Edad Media y Moderna', { feudalismo: 'Feudalismo', expansion: 'Expansión europea' }],
          uruguay: ['Historia del Uruguay', { colonia: 'Período colonial', artiguismo: 'Revolución artiguista', siglo20: 'Uruguay en el siglo XX' }],
          contemporanea: ['Historia contemporánea', { revoluciones: 'Revoluciones', guerras: 'Guerras mundiales', guerraFria: 'Guerra Fría' }],
          antartida: ['Antártida', { exploracion: 'Exploración antártica', tratado: 'Tratado Antártico' }]
        })
      },
      geografia: {
        etiqueta: 'Geografía',
        espacio: 'cienciasSociales',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          cartografia: ['Cartografía', { escalas: 'Escalas', coordenadas: 'Coordenadas geográficas', husosHorarios: 'Husos horarios' }],
          clima: ['Clima y ambiente', { temperatura: 'Temperatura y registros', climas: 'Tipos de clima', cambioClimatico: 'Cambio climático' }],
          poblacion: ['Población', { demografia: 'Demografía', migraciones: 'Migraciones' }],
          territorio: ['Territorio y recursos', { uruguay: 'Territorio uruguayo', recursos: 'Recursos naturales', antartida: 'Antártida' }]
        })
      },
      ciudadania: {
        etiqueta: 'Formación para la ciudadanía',
        espacio: 'cienciasSociales',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          derechos: ['Derechos humanos', { derechos: 'Derechos y deberes', convivencia: 'Convivencia' }],
          democracia: ['Democracia e instituciones', { constitucion: 'Constitución', poderes: 'Poderes del Estado', participacion: 'Participación' }]
        })
      },
      filosofia: {
        etiqueta: 'Filosofía',
        espacio: 'cienciasSociales',
        etapas: ['ems'],
        temas: temas({
          logica: ['Lógica y argumentación', { argumentos: 'Argumentos', falacias: 'Falacias' }],
          etica: ['Ética', { dilemas: 'Dilemas éticos', teorias: 'Teorías éticas' }],
          conocimiento: ['Conocimiento', { ciencia: 'Ciencia y verdad' }]
        })
      },
      sociologia: {
        etiqueta: 'Sociología',
        espacio: 'cienciasSociales',
        etapas: ['ems'],
        temas: temas({
          sociedad: ['Sociedad y cultura', { grupos: 'Grupos sociales', desigualdad: 'Desigualdad' }]
        })
      },
      economia: {
        etiqueta: 'Economía',
        espacio: 'cienciasSociales',
        etapas: ['ems'],
        temas: temas({
          basica: ['Economía básica', { oferta: 'Oferta y demanda', presupuesto: 'Presupuesto', inflacion: 'Inflación', emprendimiento: 'Emprendimiento' }]
        })
      },
      derecho: {
        etiqueta: 'Derecho',
        espacio: 'cienciasSociales',
        etapas: ['ems'],
        temas: temas({
          basico: ['Nociones de derecho', { normas: 'Normas jurídicas', contratos: 'Contratos' }]
        })
      },
      psicologia: {
        etiqueta: 'Psicología',
        espacio: 'cienciasSociales',
        etapas: ['ems'],
        temas: temas({
          procesos: ['Procesos psicológicos', { percepcion: 'Percepción', aprendizaje: 'Aprendizaje' }]
        })
      },
      artesVisuales: {
        etiqueta: 'Comunicación visual',
        espacio: 'creativoArtistico',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          lenguaje: ['Lenguaje visual', { color: 'Color', composicion: 'Composición', perspectiva: 'Perspectiva' }],
          historiaArte: ['Historia del arte', { movimientos: 'Movimientos artísticos', arteUruguayo: 'Arte uruguayo' }]
        })
      },
      musica: {
        etiqueta: 'Educación musical',
        espacio: 'creativoArtistico',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          lenguaje: ['Lenguaje musical', { ritmo: 'Ritmo y compás', notas: 'Notas y escalas' }],
          cultura: ['Música y cultura', { candombe: 'Candombe y música uruguaya', instrumentos: 'Instrumentos' }]
        })
      },
      teatroDanza: {
        etiqueta: 'Teatro y danza',
        espacio: 'creativoArtistico',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          teatro: ['Teatro', { texto: 'Texto dramático' }],
          danza: ['Danza', { expresion: 'Expresión corporal' }]
        })
      },
      educacionFisica: {
        etiqueta: 'Educación física y recreación',
        espacio: 'desarrolloPersonal',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          salud: ['Salud y actividad física', { frecuencia: 'Frecuencia cardíaca', entrenamiento: 'Entrenamiento' }],
          deportes: ['Deportes', { reglamento: 'Reglamentos', tiempos: 'Marcas y tiempos' }]
        })
      },
      computacion: {
        etiqueta: 'Ciencias de la Computación',
        espacio: 'tecnicoTecnologico',
        etapas: ['primaria', 'ebi', 'ems'],
        temas: temas({
          pensamiento: ['Pensamiento computacional', { algoritmos: 'Algoritmos', secuencias: 'Secuencias y bucles', condicionales: 'Condicionales' }],
          datos: ['Datos e información', { binario: 'Sistema binario', almacenamiento: 'Almacenamiento y unidades' }],
          redes: ['Redes y ciudadanía digital', { internet: 'Internet', seguridad: 'Seguridad' }]
        })
      },
      tecnologia: {
        etiqueta: 'Tecnología',
        espacio: 'tecnicoTecnologico',
        etapas: ['ebi', 'ems'],
        temas: temas({
          diseno: ['Diseño y proyecto', { planos: 'Planos y escalas', materiales: 'Materiales' }],
          energia: ['Energía y sistemas', { energias: 'Energías renovables', mecanismos: 'Mecanismos' }]
        })
      },
      educacionTecnica: {
        etiqueta: 'Educación técnica (UTU)',
        espacio: 'tecnicoTecnologico',
        etapas: ['ems'],
        temas: temas({
          informatica: ['Informática', { programacion: 'Programación', bases: 'Bases de datos' }],
          electricidad: ['Electricidad y electrónica', { instalaciones: 'Instalaciones', electronica: 'Electrónica' }],
          construccion: ['Construcción', { calculo: 'Cómputo de materiales', planos: 'Lectura de planos' }],
          mecanica: ['Mecánica', { medicion: 'Medición', maquinas: 'Máquinas' }],
          agrario: ['Agrario', { produccion: 'Producción', suelos: 'Suelos' }],
          administracion: ['Administración y contabilidad', { contabilidad: 'Contabilidad', costos: 'Costos' }],
          gastronomia: ['Gastronomía', { recetas: 'Recetas y proporciones', higiene: 'Higiene' }],
          turismo: ['Turismo', { itinerarios: 'Itinerarios', servicios: 'Servicios' }]
        })
      }
    },
    espacios: {
      cientificoMatematico: { etiqueta: 'Científico-matemático' },
      comunicacion: { etiqueta: 'Comunicación' },
      cienciasSociales: { etiqueta: 'Ciencias sociales y humanidades' },
      creativoArtistico: { etiqueta: 'Creativo-artístico' },
      desarrolloPersonal: { etiqueta: 'Desarrollo personal y conciencia corporal' },
      tecnicoTecnologico: { etiqueta: 'Técnico-tecnológico' }
    },
    etapas: {
      primaria: { etiqueta: 'Primaria (1.º a 6.º)', nivelCodigo: 'EBI', grados: [1, 2, 3, 4, 5, 6] },
      ebi: { etiqueta: 'Media básica (7.º a 9.º)', nivelCodigo: 'EBI', grados: [7, 8, 9] },
      ems: { etiqueta: 'Bachillerato y UTU (1.º a 3.º EMS)', nivelCodigo: 'EMS', grados: [1, 2, 3] }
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
