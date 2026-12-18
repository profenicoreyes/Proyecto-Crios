/* CRIOS Base Module Catalog — the places of the Antarctic base */
(function(){
  'use strict';

  // The "place" side of the game: modules of the base and suggested zones.
  // Exercises live apart (mission specs); Studio puts exercises in zones.
  // The first four modules match the four original missions, whose ids are
  // kept in legacyMissionId so old campaigns map to the same place.

  const VERSION = '1.0.0';

  function zone(zoneId, title) { return {zoneId: zoneId, title: title}; }
  function module(moduleId, title, subtitle, objective, legacyMissionId, zones) {
    return {moduleId: moduleId, title: title, subtitle: subtitle, objective: objective, legacyMissionId: legacyMissionId, suggestedZones: zones};
  }

  const MODULES = [
    module('energia', 'Centro de Energía', 'Calefacción', 'Recuperar la energía que calefacciona la base.', 'energy',
      [zone('energia.paneles', 'Paneles solares'), zone('energia.generador', 'Generador'), zone('energia.baterias', 'Sala de baterías')]),
    module('invernadero', 'Invernadero', 'Cultivos', 'Recuperar la superficie de cultivo de alimentos.', 'greenhouse',
      [zone('invernadero.vivero', 'Vivero'), zone('invernadero.estanque', 'Estanque'), zone('invernadero.semillas', 'Depósito de semillas')]),
    module('banco-hielo', 'Banco de Hielo', 'Muestras', 'Poner en marcha el banco de muestras de hielo.', 'ice',
      [zone('banco-hielo.superficie', 'Superficie'), zone('banco-hielo.perforacion', 'Perforación'), zone('banco-hielo.camara', 'Cámara de muestras')]),
    module('hangar', 'Hangar de Perforación', 'Perforación', 'Despejar el hangar para que el perforador pueda maniobrar.', 'hangar',
      [zone('hangar.pista', 'Pista'), zone('hangar.taller', 'Taller de motos de nieve'), zone('hangar.deposito', 'Depósito')]),
    module('comunicaciones', 'Comunicaciones', 'Contacto', 'Restablecer el contacto con el continente.', null,
      [zone('comunicaciones.antena', 'Antena'), zone('comunicaciones.radio', 'Sala de radio'), zone('comunicaciones.satelite', 'Satélite')]),
    module('enfermeria', 'Enfermería', 'Salud', 'Dejar lista la enfermería para atender a la dotación.', null,
      [zone('enfermeria.consultorio', 'Consultorio'), zone('enfermeria.farmacia', 'Farmacia'), zone('enfermeria.aislamiento', 'Aislamiento')]),
    module('laboratorio', 'Laboratorio', 'Ciencia', 'Reactivar los equipos de investigación.', null,
      [zone('laboratorio.mesadas', 'Mesadas'), zone('laboratorio.microscopia', 'Microscopía'), zone('laboratorio.archivo', 'Archivo de datos')]),
    module('meteorologia', 'Estación Meteorológica', 'Clima', 'Volver a pronosticar las tormentas.', null,
      [zone('meteorologia.torre', 'Torre'), zone('meteorologia.sensores', 'Sensores'), zone('meteorologia.pronostico', 'Sala de pronóstico')]),
    module('combustible', 'Depósito de Combustible', 'Reservas', 'Asegurar el combustible del invierno.', null,
      [zone('combustible.tanques', 'Tanques'), zone('combustible.bombeo', 'Bombeo'), zone('combustible.distribucion', 'Distribución')]),
    module('cocina', 'Cocina y Víveres', 'Alimentos', 'Organizar los víveres de la dotación.', null,
      [zone('cocina.camara-fria', 'Cámara fría'), zone('cocina.despensa', 'Despensa'), zone('cocina.comedor', 'Comedor')]),
    module('taller', 'Taller Mecánico', 'Mantenimiento', 'Reparar las máquinas de la base.', null,
      [zone('taller.herramientas', 'Herramientas'), zone('taller.repuestos', 'Repuestos'), zone('taller.pruebas', 'Banco de pruebas')]),
    module('dormitorios', 'Dormitorios', 'Descanso', 'Recuperar los dormitorios antes de la noche polar.', null,
      [zone('dormitorios.habitaciones', 'Habitaciones'), zone('dormitorios.calefaccion', 'Calefacción'), zone('dormitorios.lavanderia', 'Lavandería')])
  ];

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach((key) => freeze(value[key]));
    return Object.freeze(value);
  }

  const CATALOG = freeze(MODULES);

  function list() { return CATALOG; }

  function get(moduleId) {
    const found = CATALOG.find((item) => item.moduleId === moduleId);
    if (!found) {
      const error = new Error('Módulo desconocido: ' + moduleId);
      error.code = 'BASE_MODULE_NOT_FOUND';
      throw error;
    }
    return found;
  }

  function findByLegacyMissionId(missionId) {
    return CATALOG.find((item) => item.legacyMissionId === missionId) || null;
  }

  // Missions written for the new modules (js/base/base-module-missions.js).
  const STARTER_MISSIONS = Object.freeze({
    comunicaciones: 'comms', enfermeria: 'infirmary', laboratorio: 'lab', meteorologia: 'weather',
    combustible: 'fuel', cocina: 'kitchen', taller: 'workshop', dormitorios: 'dorms'
  });

  // The module a mission belongs to by default: the original four by their
  // legacy id, the new ones by their starter mission.
  function findByMissionId(missionId) {
    const legacy = findByLegacyMissionId(missionId);
    if (legacy) return legacy;
    const moduleId = Object.keys(STARTER_MISSIONS).find((id) => STARTER_MISSIONS[id] === missionId);
    return moduleId ? get(moduleId) : null;
  }

  window.CRIOS_BASE_MODULE_CATALOG = Object.freeze({VERSION, list, get, findByLegacyMissionId, findByMissionId, starterMissions: STARTER_MISSIONS});
})();
