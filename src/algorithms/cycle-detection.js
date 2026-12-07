const WHITE = 0;
const GRAY = 1;
const BLACK = 2;

/**
 * Encontra ciclos com uma busca em profundidade de três cores em todo o grafo,
 * sem modificá-lo. As raízes e os vizinhos seguem suas ordens de inserção.
 * Uma pilha explícita substitui a recursão, retomando a exploração de cada vértice
 * com a mesma abordagem usada em dfs().
 *
 * WHITE indica vértices não descobertos; GRAY, os que estão no caminho atual;
 * BLACK, os já finalizados. Uma aresta para um vértice GRAY é de retorno: o ciclo
 * é o trecho do caminho atual entre esse vértice e o vértice em exploração.
 * Um laço produz um ciclo de um vértice. Cada aresta de retorno gera um ciclo;
 * por isso, nem todos os ciclos elementares são listados em grafos gerais.
 * Quando o grau de saída de cada vértice é no máximo 1, como no grafo de espera,
 * os ciclos são disjuntos e cada um é informado exatamente uma vez.
 *
 * Cada ciclo começa no destino da aresta de retorno e segue as arestas em ordem,
 * sem repetir o primeiro vértice ao final.
 *
 * @param {import('../structures/directed-graph.js').DirectedGraph} graph
 * @returns {{hasCycle: boolean, cycles: string[][], visitedCount: number,
 *   examinedEdges: number}} Coleções novas para esta busca.
 * @description Tempo O(V + E) mais o tamanho dos ciclos retornados;
 *   espaço O(V + E).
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
