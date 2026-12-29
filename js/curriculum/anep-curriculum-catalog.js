/* CRIOS — ANEP curriculum reference catalog
 * Official terminology and current source mapping verified 2026-08-08.
 */
(function(){
  'use strict';

  const VERSION = '2026.08.08';
  const SOURCE_ID = 'ANEP_EBI_MATEMATICA_TRAMO5_AJUSTE_2024';

  function deepFreeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach(key => deepFreeze(value[key]));
    return Object.freeze(value);
  }

  function safeClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  const TRAMOS = deepFreeze({
    'EBI-5': { nivelCodigo: 'EBI', nivel: 'Educación Básica Integrada', tramo: 5, grados: [7, 8] },
    'EBI-6': { nivelCodigo: 'EBI', nivel: 'Educación Básica Integrada', tramo: 6, grados: [9] },
    'EMS-7': { nivelCodigo: 'EMS', nivel: 'Educación Media Superior', tramo: 7, grados: [1] },
    'EMS-8': { nivelCodigo: 'EMS', nivel: 'Educación Media Superior', tramo: 8, grados: [2, 3] }
  });

  const REFERENCES = deepFreeze({
    'anep-ebi-matematica-t5-g7-areas': {
      referenceId: 'anep-ebi-matematica-t5-g7-areas',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [7],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Matemática',
      eje: 'Figura',
      contenido: 'Perímetros, áreas, volúmenes',
      tipoContenido: 'Contenido para la profundización',
      competenciasEspecificas: ['CE1', 'CE2', 'CE3', 'CE5', 'CE7'],
      criteriosDeLogro: ['CL1.3', 'CL2.3', 'CL3.2', 'CL5.2', 'CL7.2'],
      fuenteOficial: {
        sourceId: SOURCE_ID,
        documento: 'Programa de Educación Básica Integrada. Matemática. Tramo 5 | Grados 7.º y 8.º',
        edicion: 'Ajuste 2024',
        gradoReferencia: '7.º grado',
        paginaReferencia: 13,
        seccionReferencia: 'Contenidos, criterios de logro de 7.º grado y su contribución al desarrollo de las competencias específicas',
        url: 'https://www.anep.edu.uy/sites/default/files/images/te-programas/2024/ajustes/3er_ciclo/Matem%C3%A1tica%20-%20Tramo%205%20-%202024.pdf',
        verificadoComoVigente: '2026-08-08'
      }
    },
    'anep-ebi-fisica-t6-g9': {
      referenceId: 'anep-ebi-fisica-t6-g9',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 6,
      gradosSugeridos: [9],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Física',
      eje: 'Movimiento, fuerzas y energía',
      contenido: 'Movimiento, energía y electricidad',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Física. Tramo 6 | Grado 9.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '9.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-quimica-t6-g9': {
      referenceId: 'anep-ebi-quimica-t6-g9',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 6,
      gradosSugeridos: [9],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Química',
      eje: 'Materia y sus transformaciones',
      contenido: 'Propiedades de la materia: masa, volumen y densidad',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Química. Tramo 6 | Grado 9.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '9.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-biologia-t5-g8': {
      referenceId: 'anep-ebi-biologia-t5-g8',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [8],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Biología',
      eje: 'Ecosistemas y salud',
      contenido: 'Tramas tróficas, flujo de energía y nutrición',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Biología. Tramo 5 | Grado 8.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '8.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-geografia-t5-g7': {
      referenceId: 'anep-ebi-geografia-t5-g7',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [7],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Ciencias sociales y humanidades',
      unidadCurricular: 'Geografía',
      eje: 'Espacio geográfico',
      contenido: 'Representación cartográfica, escalas y clima',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Geografía. Tramo 5 | Grado 7.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '7.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-computacion-t5-g8': {
      referenceId: 'anep-ebi-computacion-t5-g8',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [8],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Técnico tecnológico',
      unidadCurricular: 'Ciencias de la Computación',
      eje: 'Datos e información',
      contenido: 'Representación y almacenamiento de datos',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Ciencias de la Computación. Tramo 5 | Grado 8.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '8.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-educacion-fisica-t5-g8': {
      referenceId: 'anep-ebi-educacion-fisica-t5-g8',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [8],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Desarrollo personal y conciencia corporal',
      unidadCurricular: 'Educación física y recreación',
      eje: 'Salud y actividad física',
      contenido: 'Frecuencia cardíaca y esfuerzo',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Educación física y recreación. Tramo 5 | Grado 8.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '8.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-fisica-t8-g2': {
      referenceId: 'anep-ems-fisica-t8-g2',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 8,
      gradosSugeridos: [2],
      subsistemas: ['DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Física',
      eje: 'Mecánica',
      contenido: 'Condición de equilibrio de traslación',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior (DGETP). Física Aplicada. Tramo 8 | 2.º grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '2.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-biologia-t8-g2': {
      referenceId: 'anep-ems-biologia-t8-g2',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 8,
      gradosSugeridos: [2],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Biología',
      eje: 'Célula y metabolismo',
      contenido: 'Anabolismo y catabolismo',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior. Biología. 2.º grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '2.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-fisica-t7-g1': {
      referenceId: 'anep-ems-fisica-t7-g1',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 7,
      gradosSugeridos: [1],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Física',
      eje: 'Mecánica y energía',
      contenido: 'Caída libre y calor',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior. Física. 1.er grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '1.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-quimica-t7-g1': {
      referenceId: 'anep-ems-quimica-t7-g1',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 7,
      gradosSugeridos: [1],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Química',
      eje: 'Soluciones',
      contenido: 'Concentración de soluciones',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior. Química. 1.er grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '1.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-astronomia-t7-g1': {
      referenceId: 'anep-ems-astronomia-t7-g1',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 7,
      gradosSugeridos: [1],
      subsistemas: ['DGES'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Astronomía',
      eje: 'Sistema solar',
      contenido: 'Distancias en el sistema solar y velocidad de la luz',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior. Astronomía. 1.er grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '1.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-economia-t7-g1': {
      referenceId: 'anep-ems-economia-t7-g1',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 7,
      gradosSugeridos: [1],
      subsistemas: ['DGES'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Ciencias sociales y humanidades',
      unidadCurricular: 'Economía',
      eje: 'Economía personal',
      contenido: 'Presupuesto, precios y descuentos',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior. Economía para jóvenes (optativa). 1.er grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '1.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-tecnica-construccion-t8-g2': {
      referenceId: 'anep-ems-tecnica-construccion-t8-g2',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 8,
      gradosSugeridos: [2],
      subsistemas: ['DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Técnico tecnológico',
      unidadCurricular: 'Educación técnica: Construcción',
      eje: 'Cómputo de materiales',
      contenido: 'Cálculo de superficies y cantidades de material',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Tecnológica. Construcción. 2.º grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '2.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-historia-t5-g7': {
      referenceId: 'anep-ebi-historia-t5-g7',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [7],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Ciencias sociales y humanidades',
      unidadCurricular: 'Historia',
      eje: 'Sociedades en el tiempo',
      contenido: 'Exploración y ocupación de la Antártida',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Historia. Tramo 5 | Grado 7.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '7.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-historia-t5-g8': {
      referenceId: 'anep-ebi-historia-t5-g8',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [8],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Ciencias sociales y humanidades',
      unidadCurricular: 'Historia',
      eje: 'Sociedades en el tiempo',
      contenido: 'Revolución artiguista',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Historia. Tramo 5 | Grado 8.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '8.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-lengua-t5-g7': {
      referenceId: 'anep-ebi-lengua-t5-g7',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [7],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Comunicación',
      unidadCurricular: 'Lengua española',
      eje: 'Lectura y escritura',
      contenido: 'Ortografía, gramática y tipos de texto',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Lengua Española. Tramo 5 | Grado 7.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '7.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-ingles-t5-g8': {
      referenceId: 'anep-ebi-ingles-t5-g8',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [8],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Comunicación',
      unidadCurricular: 'Inglés',
      eje: 'Comunicación en lengua extranjera',
      contenido: 'Vocabulario y tiempos verbales',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Inglés. Tramo 5 | Grado 8.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '8.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-comunicacion-visual-t5-g7': {
      referenceId: 'anep-ebi-comunicacion-visual-t5-g7',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [7],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Creativo artístico',
      unidadCurricular: 'Comunicación visual',
      eje: 'Lenguaje visual',
      contenido: 'El color',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Arte - Comunicación visual. Tramo 5 | Grado 7.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '7.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-musica-t5-g8': {
      referenceId: 'anep-ebi-musica-t5-g8',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [8],
      subsistemas: ['DGES'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Creativo artístico',
      unidadCurricular: 'Educación musical',
      eje: 'Lenguaje musical',
      contenido: 'Ritmo, escalas y música uruguaya',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Arte - Educación musical. Tramo 5 | Grado 8.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '8.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-ciudadania-t6-g9': {
      referenceId: 'anep-ebi-ciudadania-t6-g9',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 6,
      gradosSugeridos: [9],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Ciencias sociales y humanidades',
      unidadCurricular: 'Formación para la ciudadanía',
      eje: 'Democracia y derechos',
      contenido: 'Instituciones y derechos humanos',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Formación para la ciudadanía. Tramo 6 | Grado 9.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '9.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-matematica-t4-g5g6': {
      referenceId: 'anep-ebi-matematica-t4-g5g6',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 4,
      gradosSugeridos: [5, 6],
      subsistemas: ['DGEIP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Matemática',
      eje: 'Figura',
      contenido: 'Perímetros y áreas',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Matemática. Tramo 4 | Grados 5.º y 6.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '5.º y 6.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-20'
      }
    },
    'anep-ebi-matematica-t6-g9': {
      referenceId: 'anep-ebi-matematica-t6-g9',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 6,
      gradosSugeridos: [9],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Matemática',
      eje: 'Variable y Figura',
      contenido: 'Funciones polinómicas de segundo grado; perímetros y áreas con el teorema de Pitágoras',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Matemática. Tramo 6 | Grado 9.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '9.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Ejes Variable y Figura',
        url: 'https://planeamientoeducativo.utu.edu.uy/sites/planeamientoeducativo.utu.edu.uy/files/2025-04/Matem%C3%A1tica_T6_EBI.pdf',
        verificadoComoVigente: '2026-12-20'
      }
    },
    'anep-ebi-tierra-espacio-t4-g6': {
      referenceId: 'anep-ebi-tierra-espacio-t4-g6',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 4,
      gradosSugeridos: [6],
      subsistemas: ['DGEIP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Ciencias de la Tierra y el Espacio',
      eje: 'La Tierra en el sistema solar',
      contenido: 'Movimientos de la Tierra y sistema solar',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Ciencias de la Tierra y el Espacio. Tramo 4 | Grados 5.º y 6.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '6.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-literatura-t7-g1': {
      referenceId: 'anep-ems-literatura-t7-g1',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 7,
      gradosSugeridos: [1],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Comunicación',
      unidadCurricular: 'Literatura',
      eje: 'Literatura uruguaya',
      contenido: 'Autores uruguayos y recursos literarios',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior. Literatura. 1.er grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '1.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ems-filosofia-t7-g1': {
      referenceId: 'anep-ems-filosofia-t7-g1',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EMS',
      nivel: 'Educación Media Superior',
      tramo: 7,
      gradosSugeridos: [1],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Ciencias sociales y humanidades',
      unidadCurricular: 'Filosofía',
      eje: 'Lógica y argumentación',
      contenido: 'Razonamientos y falacias',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Media Superior. Filosofía. 1.er grado',
        edicion: 'Vigente 2026',
        gradoReferencia: '1.º grado EMS',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: '',
        verificadoComoVigente: '2026-12-19'
      }
    },
    'anep-ebi-fisicoquimica-t5-g8': {
      referenceId: 'anep-ebi-fisicoquimica-t5-g8',
      organismo: 'ANEP',
      marcoCurricular: 'Marco Curricular Nacional',
      nivelCodigo: 'EBI',
      nivel: 'Educación Básica Integrada',
      tramo: 5,
      gradosSugeridos: [8],
      subsistemas: ['DGES', 'DGETP'],
      componente: 'Alfabetizaciones fundamentales',
      espacioCurricular: 'Científico matemático',
      unidadCurricular: 'Ciencias Físico-Químicas',
      eje: 'Materia',
      contenido: 'Sistemas materiales: mezclas homogéneas y heterogéneas',
      tipoContenido: 'Referencia general: falta verificar la página del programa',
      competenciasEspecificas: [],
      criteriosDeLogro: [],
      fuenteOficial: {
        sourceId: 'ANEP_PROGRAMAS_INDICE_2026',
        documento: 'Programa de Educación Básica Integrada. Ciencias Físico-Químicas. Tramo 5 | Grado 8.º',
        edicion: 'Vigente 2026',
        gradoReferencia: '8.º grado',
        paginaReferencia: null,
        seccionReferencia: 'Índice de programas de ANEP',
        url: 'https://www.anep.edu.uy/documentos-curriculares/ebi/programas-ebi-2023-2023',
        verificadoComoVigente: '2026-12-19'
      }
    }
  });

  function getReference(referenceId) {
    const key = String(referenceId || '').trim();
    const reference = REFERENCES[key];
    if (!reference) return null;
    return deepFreeze(safeClone(reference));
  }

  function createMissionReference(referenceId) {
    const reference = getReference(referenceId);
    if (!reference) throw new Error('Referencia curricular ANEP desconocida: ' + String(referenceId || ''));
    return reference;
  }

  function validateMissionReference(value) {
    const issues = [];
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { valid: false, issues: ['La referencia curricular debe ser un objeto.'] };
    }
    const canonical = getReference(value.referenceId);
    if (!canonical) return { valid: false, issues: ['La referencia curricular no pertenece al catálogo ANEP vigente de CRIOS.'] };
    if (value.organismo !== 'ANEP') issues.push('El organismo curricular debe ser ANEP.');
    if (!['EBI', 'EMS'].includes(value.nivelCodigo)) issues.push('El nivel curricular debe usar la gramática EBI/EMS.');
    if (!Number.isInteger(value.tramo)) issues.push('El tramo curricular debe ser entero.');
    if (!Array.isArray(value.gradosSugeridos) || !value.gradosSugeridos.length || value.gradosSugeridos.some(grado => !Number.isInteger(grado) || grado < 1 || grado > 12)) {
      issues.push('La referencia curricular debe declarar grados sugeridos válidos.');
    }
    if (typeof value.unidadCurricular !== 'string' || !value.unidadCurricular.trim()) issues.push('La referencia curricular debe declarar la unidad curricular.');
    if (JSON.stringify(value) !== JSON.stringify(canonical)) issues.push('La referencia curricular debe coincidir exactamente con la versión catalogada por CRIOS.');
    return { valid: issues.length === 0, issues };
  }

  function intersectArrays(arrays) {
    if (!arrays.length) return [];
    return arrays.slice(1).reduce((common, current) => {
      const set = new Set(current);
      return common.filter(value => set.has(value));
    }, arrays[0].slice());
  }

  function unique(values) { return Array.from(new Set(values)); }

  function gradeLabel(nivelCodigo, grado) {
    const ordinal = String(grado) + '.º';
    return nivelCodigo === 'EMS' ? ordinal + ' grado EMS' : ordinal + ' grado';
  }

  function gradeListLabel(nivelCodigo, grades) {
    const list = grades.slice().sort((a, b) => a - b);
    return list.length === 1 ? gradeLabel(nivelCodigo, list[0]) : list.map(grado => gradeLabel(nivelCodigo, grado)).join(' / ');
  }

  function deriveCampaignReference(missions) {
    const list = Array.isArray(missions) ? missions : [];
    if (!list.length) return deepFreeze({ status: 'empty', compatible: false, label: 'Sin misiones', nivelCodigo: '', nivel: '', tramo: null, gradosSugeridos: [], subsistemas: [], unidadCurricular: '', sourceIds: [] });

    const refs = list.map(mission => mission && mission.curriculum).filter(Boolean);
    if (refs.length !== list.length || refs.some(ref => !validateMissionReference(ref).valid)) {
      return deepFreeze({ status: 'incomplete', compatible: false, label: 'Metadatos curriculares incompletos', nivelCodigo: '', nivel: '', tramo: null, gradosSugeridos: [], subsistemas: [], unidadCurricular: '', sourceIds: unique(refs.map(ref => ref && ref.fuenteOficial && ref.fuenteOficial.sourceId).filter(Boolean)) });
    }

    const niveles = unique(refs.map(ref => ref.nivelCodigo));
    const nombresNivel = unique(refs.map(ref => ref.nivel));
    const tramos = unique(refs.map(ref => ref.tramo));
    const unidades = unique(refs.map(ref => ref.unidadCurricular));
    const grados = intersectArrays(refs.map(ref => ref.gradosSugeridos));
    const subsistemas = intersectArrays(refs.map(ref => ref.subsistemas));
    const sourceIds = unique(refs.map(ref => ref.fuenteOficial.sourceId));
    const compatible = niveles.length === 1 && nombresNivel.length === 1 && tramos.length === 1 && grados.length > 0;

    if (!compatible) return deepFreeze({ status: 'mixed', compatible: false, label: 'Referencia curricular mixta', nivelCodigo: niveles.length === 1 ? niveles[0] : '', nivel: nombresNivel.length === 1 ? nombresNivel[0] : '', tramo: tramos.length === 1 ? tramos[0] : null, gradosSugeridos: grados, subsistemas, unidadCurricular: unidades.length === 1 ? unidades[0] : '', sourceIds });

    const nivelCodigo = niveles[0];
    const tramo = tramos[0];
    const unidadCurricular = unidades.length === 1 ? unidades[0] : 'Interdisciplinaria';
    const label = nivelCodigo + ' · Tramo ' + tramo + ' · ' + gradeListLabel(nivelCodigo, grados) + ' · ' + unidadCurricular;
    return deepFreeze({ status: 'compatible', compatible: true, label, nivelCodigo, nivel: nombresNivel[0], tramo, gradosSugeridos: grados.slice().sort((a, b) => a - b), subsistemas, unidadCurricular, sourceIds });
  }

  function listReferences() { return Object.keys(REFERENCES).map(getReference); }
  window.CRIOS_CURRICULUM = deepFreeze({ version: VERSION, sourceId: SOURCE_ID, tramos: TRAMOS, getReference, listReferences, createMissionReference, validateMissionReference, deriveCampaignReference, gradeLabel });
})();
