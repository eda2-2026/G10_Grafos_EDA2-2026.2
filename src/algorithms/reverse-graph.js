import { DirectedGraph } from '../structures/directed-graph.js';

/**
 * Create an independent DirectedGraph with every edge's direction reversed.
 * Preserve all identifiers, vertex insertion order, isolated vertices and
 * self-loops. The original graph is never modified. Reversed neighbors follow
 * the order in which the original graph's getEdges() returns their edges;
 * reversing twice restores structure but not necessarily neighbor order.
 *
 * @param {DirectedGraph} graph
 * @returns {DirectedGraph} A new graph sharing no mutable collections.
 * @description Time O(V + E), space O(V + E), including the result.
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
