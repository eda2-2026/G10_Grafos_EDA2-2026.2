const WHITE = 0;
const GRAY = 1;
const BLACK = 2;

/**
 * Find cycles with a three-color depth-first search over the whole graph,
 * without changing it. Roots follow vertex insertion order and neighbors
 * follow their insertion order. An explicit stack replaces recursion, using
 * the same resumable frames as dfs().
 *
 * WHITE vertices are undiscovered, GRAY ones are on the current path and
 * BLACK ones are finished. An edge to a GRAY vertex is a back edge: the cycle
 * is the current path from that vertex to the current one. A self-loop yields
 * a one-vertex cycle. One cycle is reported per back edge, so in a general
 * graph not every elementary cycle is listed. When every vertex has
 * out-degree at most 1, as in a wait-for graph, the cycles are disjoint and
 * each one is reported exactly once.
 *
 * Each cycle starts at the vertex where the back edge points and follows the
 * edges in order, without repeating its first vertex at the end.
 *
 * @param {import('../structures/directed-graph.js').DirectedGraph} graph
 * @returns {{hasCycle: boolean, cycles: string[][], visitedCount: number,
 *   examinedEdges: number}} Fresh collections for this search.
 * @description Time O(V + E) plus the size of the reported cycles,
 *   space O(V + E).
 */
export function findCycles(graph) {
  const colors = new Map();
  const cycles = [];
  let visitedCount = 0;
  let examinedEdges = 0;

  for (const root of graph.getVertices()) {
    if (colors.has(root)) {
      continue;
    }

    const path = [root];
    const positions = new Map([[root, 0]]);
    const stack = [{ vertex: root, neighbors: graph.getNeighbors(root), nextIndex: 0 }];
    colors.set(root, GRAY);
    visitedCount += 1;

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];

      if (frame.nextIndex === frame.neighbors.length) {
        stack.pop();
        path.pop();
        positions.delete(frame.vertex);
        colors.set(frame.vertex, BLACK);
        continue;
      }

      const neighbor = frame.neighbors[frame.nextIndex];
      frame.nextIndex += 1;
      examinedEdges += 1;
      const color = colors.get(neighbor) ?? WHITE;

      if (color === GRAY) {
        cycles.push(path.slice(positions.get(neighbor)));
      } else if (color === WHITE) {
        colors.set(neighbor, GRAY);
        visitedCount += 1;
        positions.set(neighbor, path.length);
        path.push(neighbor);
        stack.push({ vertex: neighbor, neighbors: graph.getNeighbors(neighbor), nextIndex: 0 });
      }
    }
  }

  return {
    hasCycle: cycles.length > 0,
    cycles,
    visitedCount,
    examinedEdges,
  };
}
