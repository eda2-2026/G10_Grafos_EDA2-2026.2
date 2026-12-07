import { findCycles } from '../algorithms/cycle-detection.js';
import { buildWaitForGraph, getLiveProcessIds } from './wait-for-graph.js';

/**
 * Detecta deadlocks como ciclos do grafo de espera construído a partir do grafo
 * de alocação do gerenciador. O gerenciador não é modificado.
 *
 * Cada deadlock lista seus processos na ordem do ciclo: cada um aguarda o próximo,
 * e o último aguarda o primeiro. Também lista os recursos solicitados e o mesmo
 * ciclo no grafo de alocação, fechado pela repetição do primeiro processo.
 * Processos que apenas dependem de um deadlock não são seus participantes.
 *
 * @param {import('../managers/resource-manager.js').ResourceManager} manager
 * @returns {{hasDeadlock: boolean,
 *   deadlocks: Array<{processes: string[], resources: string[],
 *     allocationCycle: string[]}>,
 *   deadlockedProcesses: string[],
 *   waitForGraph: import('../structures/directed-graph.js').DirectedGraph,
 *   metrics: {visitedCount: number, examinedEdges: number}}}
 *   deadlockedProcesses segue a ordem de criação dos processos.
 * @description Tempo O(V + E) sobre o grafo de alocação.
 */
export function detectDeadlocks(manager) {
  const processIds = getLiveProcessIds(manager);
  const waitForGraph = buildWaitForGraph(manager.getAllocationGraph(), processIds);
  const { cycles, visitedCount, examinedEdges } = findCycles(waitForGraph);

  const deadlocks = cycles.map((processes) => {
    const resources = processes.map((processId) => manager.getRequestedResource(processId));
    const allocationCycle = processes.flatMap((processId, index) => [processId, resources[index]]);
    allocationCycle.push(processes[0]);
    return { processes, resources, allocationCycle };
  });

  const deadlocked = new Set(cycles.flat());

  return {
    hasDeadlock: deadlocks.length > 0,
    deadlocks,
    deadlockedProcesses: processIds.filter((processId) => deadlocked.has(processId)),
    waitForGraph,
    metrics: { visitedCount, examinedEdges },
  };
}
