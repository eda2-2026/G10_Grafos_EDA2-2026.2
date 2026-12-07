/**
 * Percorre as arestas de saída em largura, sem alterar o grafo.
 * Os vizinhos são descobertos na ordem de inserção e entram na fila uma única vez.
 *
 * Somente vértices alcançáveis aparecem no resultado. A origem tem distância 0 e
 * predecessor null; os demais predecessores correspondem à primeira descoberta,
 * com desempate pela ordem de inserção dos vizinhos. Cada aresta de saída de um
 * vértice visitado é contada, inclusive laços e destinos já descobertos.
 *
 * @param {import('../structures/directed-graph.js').DirectedGraph} graph
 * @param {string} startVertex Identificador de um vértice existente.
 * @returns {{order: string[], distances: Map<string, number>,
 *   predecessors: Map<string, string|null>, visitedCount: number,
 *   examinedEdges: number}} Coleções novas para esta busca.
 * @throws {TypeError} Se o identificador da origem for inválido.
 * @throws {Error} Se o vértice de origem não existir.
 * @description Tempo O(V + E) e espaço O(V) para o subgrafo alcançável.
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
