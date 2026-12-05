/**
 * Traverse outgoing edges in depth-first discovery order without changing the
 * graph. An explicit stack resumes each vertex at its next outgoing edge,
 * preserving recursive DFS order without using the JavaScript call stack.
 *
 * Only reachable vertices appear in the result. The start's predecessor is
 * null; each other predecessor is the vertex that first discovers it. Every
 * outgoing edge of a visited vertex counts as examined exactly once, including
 * edges to already discovered vertices and self-loops.
 *
 * @param {import('../structures/directed-graph.js').DirectedGraph} graph
 * @param {string} startVertex An existing vertex identifier.
 * @returns {{order: string[], predecessors: Map<string, string|null>,
 *   visitedCount: number, examinedEdges: number}} Fresh traversal collections.
 * @throws {TypeError} If the start identifier is invalid.
 * @throws {Error} If the start vertex does not exist.
 * @description Time O(V + E), space O(V + E), for the reachable subgraph.
 * Stack frames retain neighbor arrays copied by the graph's public interface.
 */
export function dfs(graph, startVertex) {
  if (!graph.hasVertex(startVertex)) {
    throw new Error(`Vertex "${startVertex}" does not exist.`);
  }

  const order = [startVertex];
  const predecessors = new Map([[startVertex, null]]);
  const stack = [{
    vertex: startVertex,
    neighbors: graph.getNeighbors(startVertex),
    nextIndex: 0,
  }];
  let examinedEdges = 0;

  while (stack.length > 0) {
    const frame = stack[stack.length - 1];

    if (frame.nextIndex === frame.neighbors.length) {
      stack.pop();
      continue;
    }

    const neighbor = frame.neighbors[frame.nextIndex];
    frame.nextIndex += 1;
    examinedEdges += 1;

    if (predecessors.has(neighbor)) {
      continue;
    }

    predecessors.set(neighbor, frame.vertex);
    order.push(neighbor);
    stack.push({
      vertex: neighbor,
      neighbors: graph.getNeighbors(neighbor),
      nextIndex: 0,
    });
  }

  return {
    order,
    predecessors,
    visitedCount: order.length,
    examinedEdges,
  };
}
