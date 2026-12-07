import { DirectedGraph } from '../structures/directed-graph.js';

/**
 * Constrói o grafo de espera (WFG) a partir do grafo de alocação de recursos (RAG).
 *
 * O WFG contém um vértice para cada processo informado que exista no RAG, na ordem
 * fornecida, inclusive os que não aguardam ninguém. Para cada solicitação P -> R
 * cujo recurso tenha proprietário R -> Q, cria a aresta P -> Q: P aguarda Q.
 * Com recursos de instância única e no máximo um pedido pendente por processo,
 * o grau de saída de cada vértice do WFG é no máximo 1. O RAG não é modificado.
 *
 * @param {DirectedGraph} allocationGraph Alocações R -> P e solicitações P -> R.
 * @param {Iterable<string>} processIds Vértices de processos do RAG.
 * @returns {DirectedGraph} Novo grafo independente, contendo somente processos.
 * @throws {TypeError} Se um argumento não for um grafo ou iterável, ou se um
 *   identificador for inválido.
 * @description Tempo e espaço O(V + E), incluindo o resultado.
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
 * Lista os processos que não estão COMPLETED nem TERMINATED.
 * @param {import('../managers/resource-manager.js').ResourceManager} manager
 * @returns {string[]} Identificadores dos processos na ordem de criação.
 */
export function getLiveProcessIds(manager) {
  return manager.getProcesses()
    .filter(({ state }) => state !== 'COMPLETED' && state !== 'TERMINATED')
    .map(({ id }) => id);
}
