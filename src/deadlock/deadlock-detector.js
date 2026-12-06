import { findCycles } from '../algorithms/cycle-detection.js';
import { buildWaitForGraph, getLiveProcessIds } from './wait-for-graph.js';

/**
 * Detect deadlocks as cycles of the wait-for graph built from the manager's
 * allocation graph. The manager is not changed.
 *
 * Each deadlock lists its processes in cycle order (each waits for the next,
 * the last waits for the first), the resource each one waits for, and the
 * same cycle in the allocation graph, closed by repeating its first process.
 * Processes that only depend on a deadlock are not part of it.
 *
 * @param {import('../managers/resource-manager.js').ResourceManager} manager
 * @returns {{hasDeadlock: boolean,
 *   deadlocks: Array<{processes: string[], resources: string[],
 *     allocationCycle: string[]}>,
 *   deadlockedProcesses: string[],
 *   waitForGraph: import('../structures/directed-graph.js').DirectedGraph,
 *   metrics: {visitedCount: number, examinedEdges: number}}}
 *   deadlockedProcesses follows process creation order.
 * @description Time O(V + E) over the allocation graph.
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
