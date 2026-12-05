/**
 * Traverse outgoing edges in breadth-first order without changing the graph.
 * Neighbors are discovered in insertion order and queued exactly once.
 *
 * Only reachable vertices appear in the result. The start has distance 0 and
 * predecessor null; other predecessors follow first discovery, breaking ties
 * by neighbor insertion order. Every outgoing edge of a visited vertex counts
 * as examined, including edges to already discovered vertices and self-loops.
 *
 * @param {import('../structures/directed-graph.js').DirectedGraph} graph
 * @param {string} startVertex An existing vertex identifier.
 * @returns {{order: string[], distances: Map<string, number>,
 *   predecessors: Map<string, string|null>, visitedCount: number,
 *   examinedEdges: number}} Fresh collections for this traversal.
 * @throws {TypeError} If the start identifier is invalid.
 * @throws {Error} If the start vertex does not exist.
 * @description Time O(V + E), space O(V), for the reachable subgraph.
 */
export function bfs(graph, startVertex) {
  if (!graph.hasVertex(startVertex)) {
    throw new Error(`Vertex "${startVertex}" does not exist.`);
  }

  const order = [];
  const queue = [startVertex];
  const distances = new Map([[startVertex, 0]]);
  const predecessors = new Map([[startVertex, null]]);
  let examinedEdges = 0;

  for (let head = 0; head < queue.length; head += 1) {
    const vertex = queue[head];
    order.push(vertex);

    for (const neighbor of graph.getNeighbors(vertex)) {
      examinedEdges += 1;

      if (distances.has(neighbor)) {
        continue;
      }

      distances.set(neighbor, distances.get(vertex) + 1);
      predecessors.set(neighbor, vertex);
      queue.push(neighbor);
    }
  }

  return {
    order,
    distances,
    predecessors,
    visitedCount: order.length,
    examinedEdges,
  };
}
