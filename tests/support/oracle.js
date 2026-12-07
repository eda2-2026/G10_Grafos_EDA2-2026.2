import assert from 'node:assert/strict';

/**
 * Oráculo ingênuo, independente dos algoritmos de grafos do projeto.
 * Segue a cadeia "processo -> recurso solicitado -> dono" passo a passo,
 * usando apenas as consultas públicas do ResourceManager.
 */

const LIVE = new Set(['ACTIVE', 'BLOCKED']);

function waitsFor(manager, processId) {
  const resourceId = manager.getRequestedResource(processId);
  return resourceId === null ? null : manager.getOwner(resourceId);
}

/**
 * @returns {{live: string[], classification: Map<string, string>,
 *   cycles: string[][], dependents: Map<string, {distance: number, cycle: string}>}}
 *   cycles e dependents usam como chave do ciclo seus processos ordenados.
 */
export function oracleAnalysis(manager) {
  const live = manager.getProcesses().filter(({ state }) => LIVE.has(state)).map(({ id }) => id);
  const cycles = new Map();
  const dependents = new Map();
  const classification = new Map();

  for (const processId of live) {
    const chain = [processId];
    const position = new Map([[processId, 0]]);
    let next = waitsFor(manager, processId);

    while (next !== null && !position.has(next) && chain.length <= live.length) {
      position.set(next, chain.length);
      chain.push(next);
      next = waitsFor(manager, next);
    }

    if (next === null) {
      classification.set(processId, manager.getProcess(processId).state === 'BLOCKED' ? 'WAITING' : 'ACTIVE');
      continue;
    }

    const start = position.get(next);
    const cycle = chain.slice(start);
    const key = [...cycle].sort().join(',');
    cycles.set(key, cycle);

    if (start === 0) {
      classification.set(processId, 'DEADLOCKED');
    } else {
      classification.set(processId, 'INDIRECTLY_BLOCKED');
      dependents.set(processId, { distance: start, cycle: key });
    }
  }

  return { live, classification, cycles: [...cycles.values()], dependents };
}

const cycleKey = (processes) => [...processes].sort().join(',');

/**
 * Compara um relatório de detecção e um de impacto (dos módulos ou do motor,
 * já convertidos) com o oráculo, e verifica a forma dos ciclos no RAG.
 * @param {object} manager ResourceManager no mesmo estado dos relatórios.
 * @param {{deadlocks: object[], deadlockedProcesses: string[]}} report
 * @param {{classification: Map<string,string>, indirectlyBlocked: object[]}} impact
 */
export function assertMatchesOracle(manager, report, impact) {
  const oracle = oracleAnalysis(manager);
  const graph = manager.getAllocationGraph();

  assert.deepEqual(
    report.deadlocks.map(({ processes }) => cycleKey(processes)).sort(),
    oracle.cycles.map(cycleKey).sort(),
    'deadlocks differ from the oracle',
  );
  assert.deepEqual(
    [...report.deadlockedProcesses].sort(),
    oracle.live.filter((id) => oracle.classification.get(id) === 'DEADLOCKED').sort(),
  );
  assert.deepEqual(new Map([...impact.classification].sort()), new Map([...oracle.classification].sort()));

  for (const { processes, resources, allocationCycle } of report.deadlocks) {
    processes.forEach((processId, index) => {
      const next = processes[(index + 1) % processes.length];
      assert.equal(waitsFor(manager, processId), next, `${processId} must wait for ${next}`);
      assert.equal(resources[index], manager.getRequestedResource(processId));
    });
    assert.equal(allocationCycle.length, 2 * processes.length + 1);
    assert.equal(allocationCycle[0], allocationCycle[allocationCycle.length - 1]);
    for (let index = 0; index + 1 < allocationCycle.length; index += 1) {
      assert.ok(
        graph.hasEdge(allocationCycle[index], allocationCycle[index + 1]),
        `missing RAG edge ${allocationCycle[index]} -> ${allocationCycle[index + 1]}`,
      );
    }
  }

  assert.equal(impact.indirectlyBlocked.length, oracle.dependents.size);
  for (const { processId, deadlockIndex, distance, waitChain } of impact.indirectlyBlocked) {
    const expected = oracle.dependents.get(processId);
    assert.ok(expected, `${processId} is not a dependent for the oracle`);
    assert.equal(distance, expected.distance, `distance of ${processId}`);
    assert.equal(cycleKey(report.deadlocks[deadlockIndex].processes), expected.cycle);
    assert.equal(waitChain.length, distance + 1);
    for (let index = 0; index + 1 < waitChain.length; index += 1) {
      assert.equal(waitsFor(manager, waitChain[index]), waitChain[index + 1]);
    }
  }
}

/**
 * Invariantes do gerenciador: no máximo um dono por recurso, filas coerentes
 * com as arestas P -> R e processos finalizados fora do grafo.
 */
export function assertManagerInvariants(manager) {
  const graph = manager.getAllocationGraph();

  for (const { id: resourceId } of manager.getResources()) {
    assert.ok(graph.getNeighbors(resourceId).length <= 1, `${resourceId} has more than one owner`);
    const queue = manager.getWaitQueue(resourceId);
    assert.equal(new Set(queue).size, queue.length, `${resourceId} queue has duplicates`);

    for (const processId of queue) {
      assert.equal(manager.getProcess(processId).state, 'BLOCKED');
      assert.equal(manager.getRequestedResource(processId), resourceId);
    }
    if (queue.length > 0) {
      assert.notEqual(manager.getOwner(resourceId), null, `${resourceId} is free with a queue`);
    }
  }

  for (const { id, state } of manager.getProcesses()) {
    assert.equal(graph.hasVertex(id), LIVE.has(state), `${id} (${state}) graph membership`);
    if (state === 'BLOCKED') {
      const resourceId = manager.getRequestedResource(id);
      assert.notEqual(resourceId, null);
      assert.ok(manager.getWaitQueue(resourceId).includes(id));
    }
    if (state === 'ACTIVE') {
      assert.equal(manager.getRequestedResource(id), null);
    }
  }
}
