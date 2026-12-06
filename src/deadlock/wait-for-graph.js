import { DirectedGraph } from '../structures/directed-graph.js';

/**
 * Build the Wait-for Graph (WFG) from a Resource Allocation Graph (RAG).
 *
 * The WFG has one vertex per given process that exists in the RAG, in the
 * given order, including processes that wait for nobody. For every request
 * P -> R whose resource has an owner (R -> Q), it has the edge P -> Q: P waits
 * for Q. With single-instance resources and processes that wait for at most one
 * resource, every WFG vertex has out-degree at most 1. The RAG is not changed.
 *
 * @param {DirectedGraph} allocationGraph R -> P allocations, P -> R requests.
 * @param {Iterable<string>} processIds The process vertices of the RAG.
 * @returns {DirectedGraph} A new, independent graph containing only processes.
 * @throws {TypeError} If an argument is not a graph or iterable, or an
 *   identifier is invalid.
 * @description Time O(V + E), space O(V + E), including the result.
 */
export function buildWaitForGraph(allocationGraph, processIds) {
  if (!(allocationGraph instanceof DirectedGraph)) {
    throw new TypeError('The allocation graph must be a DirectedGraph.');
  }
  if (processIds === null || typeof processIds?.[Symbol.iterator] !== 'function') {
    throw new TypeError('Process identifiers must be iterable.');
  }

  const waitForGraph = new DirectedGraph();

  for (const processId of processIds) {
    if (allocationGraph.hasVertex(processId)) {
      waitForGraph.addVertex(processId);
    }
  }

  for (const processId of waitForGraph.getVertices()) {
    for (const resourceId of allocationGraph.getNeighbors(processId)) {
      for (const ownerId of allocationGraph.getNeighbors(resourceId)) {
        if (waitForGraph.hasVertex(ownerId)) {
          waitForGraph.addEdge(processId, ownerId);
        }
      }
    }
  }

  return waitForGraph;
}

/**
 * List the processes that are neither COMPLETED nor TERMINATED.
 * @param {import('../managers/resource-manager.js').ResourceManager} manager
 * @returns {string[]} Process identifiers in creation order.
 */
export function getLiveProcessIds(manager) {
  return manager.getProcesses()
    .filter(({ state }) => state !== 'COMPLETED' && state !== 'TERMINATED')
    .map(({ id }) => id);
}
