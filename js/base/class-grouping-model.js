/* CRIOS Class Grouping — pure model for forming groups and drawing modules */
(function(){
  'use strict';

  // Every student plays on their own phone; the room places each one in a
  // group. Groups are formed at random (teacher picks the size) or by hand.
  // Each group then draws a different module of the base: modules never
  // repeat inside a game, so a game needs at least as many modules as groups.

  const VERSION = '1.0.0';
  const MAX_ID_LENGTH = 160;
  const ERROR_CODES = Object.freeze({
    INVALID_INPUT: 'GROUPING_INVALID_INPUT',
    NOT_ENOUGH_MODULES: 'GROUPING_NOT_ENOUGH_MODULES'
  });

  function freeze(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
    Object.keys(value).forEach((key) => freeze(value[key]));
    return Object.freeze(value);
  }

  function fail(message, code, metadata) {
    const error = new Error(message);
    error.code = code || ERROR_CODES.INVALID_INPUT;
    if (metadata) error.metadata = freeze(metadata);
    throw error;
  }

  function idList(value, label) {
    if (!Array.isArray(value)) fail(label + ' debe ser un arreglo.');
    const seen = new Set();
    value.forEach((id, index) => {
      if (typeof id !== 'string' || !id || id !== id.trim() || id.length > MAX_ID_LENGTH) fail(label + '[' + index + '] no es un ID válido.');
      if (seen.has(id)) fail(label + ' repite el ID ' + id + '.');
      seen.add(id);
    });
    return value;
  }

  function positiveInteger(value, label) {
    if (!Number.isInteger(value) || value < 1) fail(label + ' debe ser un entero mayor o igual a 1.');
    return value;
  }

  function randomSource(random) {
    if (random === undefined) return Math.random;
    if (typeof random !== 'function') fail('random debe ser una función.');
    return random;
  }

  function shuffled(items, random) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const r = random();
      const j = Math.min(i, Math.floor(r * (i + 1)));
      const temp = copy[i]; copy[i] = copy[j]; copy[j] = temp;
    }
    return copy;
  }

  // How many groups a class of studentCount forms with the chosen size.
  // Leftover students join existing groups (sizes differ by at most one),
  // unless that would make a group bigger than size + 1; then an extra,
  // smaller group is formed instead.
  function groupCountFor(studentCount, groupSize) {
    if (!Number.isInteger(studentCount) || studentCount < 0) fail('studentCount debe ser un entero no negativo.');
    positiveInteger(groupSize, 'groupSize');
    if (studentCount === 0) return 0;
    const fewer = Math.max(1, Math.floor(studentCount / groupSize));
    if (Math.ceil(studentCount / fewer) <= groupSize + 1) return fewer;
    return Math.ceil(studentCount / groupSize);
  }

  function groupSizesFor(studentCount, groupSize) {
    const count = groupCountFor(studentCount, groupSize);
    const sizes = [];
    for (let i = 0; i < count; i += 1) sizes.push(Math.floor(studentCount / count) + (i < studentCount % count ? 1 : 0));
    return freeze(sizes);
  }

  function groupId(index) { return 'grupo-' + (index + 1); }

  function formRandomGroups(participantIds, groupSize, random) {
    idList(participantIds, 'participantIds');
    const sizes = groupSizesFor(participantIds.length, groupSize);
    const order = shuffled(participantIds, randomSource(random));
    let cursor = 0;
    return freeze(sizes.map((size, index) => {
      const members = order.slice(cursor, cursor + size);
      cursor += size;
      return {groupId: groupId(index), participantIds: members};
    }));
  }

  // Teacher-built groups: checks shape and reports who is still unassigned.
  function validateManualGroups(groups, connectedParticipantIds) {
    if (!Array.isArray(groups) || !groups.length) fail('Se necesita al menos un grupo.');
    const connected = new Set(idList(connectedParticipantIds, 'connectedParticipantIds'));
    const groupIds = new Set();
    const assigned = new Set();
    groups.forEach((group, index) => {
      if (!group || typeof group !== 'object' || Object.keys(group).sort().join(',') !== 'groupId,participantIds') fail('groups[' + index + '] tiene una forma no permitida.');
      idList([group.groupId], 'groups[' + index + '].groupId');
      if (groupIds.has(group.groupId)) fail('groupId duplicado: ' + group.groupId);
      groupIds.add(group.groupId);
      idList(group.participantIds, 'groups[' + index + '].participantIds');
      group.participantIds.forEach((participantId) => {
        if (!connected.has(participantId)) fail('El participante ' + participantId + ' no está conectado.');
        if (assigned.has(participantId)) fail('El participante ' + participantId + ' está en más de un grupo.');
        assigned.add(participantId);
      });
    });
    const emptyGroupIds = groups.filter((group) => !group.participantIds.length).map((group) => group.groupId);
    const unassigned = connectedParticipantIds.filter((participantId) => !assigned.has(participantId));
    return freeze({valid: unassigned.length === 0 && emptyGroupIds.length === 0, unassignedParticipantIds: unassigned, emptyGroupIds: emptyGroupIds});
  }

  function moveParticipant(groups, participantId, targetGroupId) {
    if (!Array.isArray(groups)) fail('groups debe ser un arreglo.');
    if (!groups.some((group) => group.groupId === targetGroupId)) fail('Grupo inexistente: ' + targetGroupId);
    return freeze(groups.map((group) => {
      const others = group.participantIds.filter((id) => id !== participantId);
      return {groupId: group.groupId, participantIds: group.groupId === targetGroupId ? others.concat([participantId]) : others};
    }));
  }

  // A student who arrives late goes to the smallest group (first one on ties).
  function suggestGroupForLateJoiner(groups) {
    if (!Array.isArray(groups) || !groups.length) fail('Se necesita al menos un grupo.');
    let best = groups[0];
    groups.forEach((group) => { if (group.participantIds.length < best.participantIds.length) best = group; });
    return best.groupId;
  }

  // Smallest group size that keeps the number of groups within the modules.
  function minimumGroupSize(studentCount, moduleCount) {
    positiveInteger(moduleCount, 'moduleCount');
    if (!Number.isInteger(studentCount) || studentCount < 0) fail('studentCount debe ser un entero no negativo.');
    for (let size = 1; size <= Math.max(1, studentCount); size += 1) {
      if (groupCountFor(studentCount, size) <= moduleCount) return size;
    }
    return Math.max(1, studentCount);
  }

  // Draws one distinct module per group. Modules played fewer times before
  // (playCounts: {moduleId: n}) are preferred, so a class does not repeat.
  function assignModules(groupIds, moduleIds, playCounts, random) {
    idList(groupIds, 'groupIds');
    idList(moduleIds, 'moduleIds');
    if (groupIds.length > moduleIds.length) {
      fail('Hay ' + groupIds.length + ' grupos y solo ' + moduleIds.length + ' módulos disponibles.', ERROR_CODES.NOT_ENOUGH_MODULES,
        {groupCount: groupIds.length, moduleCount: moduleIds.length, missingModules: groupIds.length - moduleIds.length});
    }
    const counts = playCounts && typeof playCounts === 'object' ? playCounts : {};
    const countOf = (id) => (Number.isInteger(counts[id]) && counts[id] > 0 ? counts[id] : 0);
    const order = shuffled(moduleIds, randomSource(random)).sort((a, b) => countOf(a) - countOf(b));
    const assignment = {};
    groupIds.forEach((id, index) => { assignment[id] = order[index]; });
    return freeze(assignment);
  }

  window.CRIOS_CLASS_GROUPING_MODEL = Object.freeze({
    VERSION,
    ERROR_CODES,
    groupCountFor,
    groupSizesFor,
    formRandomGroups,
    validateManualGroups,
    moveParticipant,
    suggestGroupForLateJoiner,
    minimumGroupSize,
    assignModules
  });
})();
