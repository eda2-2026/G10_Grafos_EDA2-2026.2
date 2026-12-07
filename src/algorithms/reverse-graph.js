import { DirectedGraph } from '../structures/directed-graph.js';

/**
 * Cria um DirectedGraph independente com o sentido de todas as arestas invertido.
 * Preserva os identificadores, a ordem de inserção dos vértices, os vértices isolados
 * e os laços. O grafo original não é modificado. Os vizinhos do reverso seguem a
 * ordem em que getEdges() retorna as arestas do original; inverter duas vezes
 * restaura a estrutura, mas não necessariamente a ordem dos vizinhos.
 *
 * @param {DirectedGraph} graph
 * @returns {DirectedGraph} Novo grafo, sem coleções mutáveis compartilhadas.
 * @description Tempo e espaço O(V + E), incluindo o resultado.
 */
export function reverseGraph(graph) {
  const reversed = new DirectedGraph();

  for (const vertex of graph.getVertices()) {
    reversed.addVertex(vertex);
  }

  for (const [source, target] of graph.getEdges()) {
    reversed.addEdge(target, source);
  }

  return reversed;
}
