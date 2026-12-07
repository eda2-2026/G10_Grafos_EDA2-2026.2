/**
 * Percorre as arestas de saída em profundidade, sem alterar o grafo.
 * Uma pilha explícita retoma cada vértice a partir da próxima aresta de saída,
 * preservando a ordem da DFS recursiva sem usar a pilha de chamadas do JavaScript.
 *
 * Somente vértices alcançáveis aparecem no resultado. O predecessor da origem é
 * null; para cada outro vértice, é aquele que o descobre primeiro. Cada aresta de
 * saída de um vértice visitado é contada exatamente uma vez, inclusive laços e
 * arestas para destinos já descobertos.
 *
 * @param {import('../structures/directed-graph.js').DirectedGraph} graph
 * @param {string} startVertex Identificador de um vértice existente.
 * @returns {{order: string[], predecessors: Map<string, string|null>,
 *   visitedCount: number, examinedEdges: number}} Coleções novas para a busca.
 * @throws {TypeError} Se o identificador da origem for inválido.
 * @throws {Error} Se o vértice de origem não existir.
 * @description Tempo e espaço O(V + E) para o subgrafo alcançável.
 * Os registros da pilha mantêm os arrays de vizinhos copiados pela interface pública.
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
