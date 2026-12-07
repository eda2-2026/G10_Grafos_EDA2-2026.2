/**
 * Grafo direcionado e não ponderado, representado por lista de adjacência.
 *
 * Os identificadores devem ser strings com pelo menos um caractere que não seja
 * espaço em branco. São preservados exatamente, sem remoção de espaços ou coerção.
 * Identificadores inválidos lançam TypeError. Operações que exigem um vértice
 * existente lançam Error quando ele está ausente; consultas de existência retornam false.
 * Vértices e arestas duplicados são ignorados. As alterações informam se o grafo
 * mudou. As consultas retornam arrays independentes na ordem de inserção, com
 * arestas agrupadas pelo vértice de origem. Laços e ciclos são permitidos.
 */
export class DirectedGraph {
  #adjacencyList = new Map();

  /**
   * Adiciona um vértice sem arestas.
   * @param {string} vertex
   * @returns {boolean} Se o vértice foi adicionado.
   * @throws {TypeError} Se o identificador for inválido.
   */
  addVertex(vertex) {
    this.#validateVertex(vertex);

    if (this.#adjacencyList.has(vertex)) {
      return false;
    }

    this.#adjacencyList.set(vertex, new Set());
    return true;
  }

  /**
   * Remove um vértice existente e todas as suas arestas de entrada e saída.
   * @param {string} vertex
   * @returns {boolean} true após remover o vértice.
   * @throws {TypeError} Se o identificador for inválido.
   * @throws {Error} Se o vértice não existir.
   */
  removeVertex(vertex) {
    this.#requireVertex(vertex);
    this.#adjacencyList.delete(vertex);

    for (const neighbors of this.#adjacencyList.values()) {
      neighbors.delete(vertex);
    }

    return true;
  }

  /**
   * Adiciona uma aresta entre vértices existentes, sem criar vértices.
   * @param {string} source
   * @param {string} target
   * @returns {boolean} Se a aresta foi adicionada; false em caso de duplicação.
   * @throws {TypeError} Se algum identificador for inválido.
   * @throws {Error} Se algum dos vértices não existir.
   */
  addEdge(source, target) {
    const neighbors = this.#requireVertex(source);
    this.#requireVertex(target);

    if (neighbors.has(target)) {
      return false;
    }

    neighbors.add(target);
    return true;
  }

  /**
   * Remove uma aresta entre vértices existentes.
   * @param {string} source
   * @param {string} target
   * @returns {boolean} Se a aresta existia e foi removida.
   * @throws {TypeError} Se algum identificador for inválido.
   * @throws {Error} Se algum dos vértices não existir.
   */
  removeEdge(source, target) {
    const neighbors = this.#requireVertex(source);
    this.#requireVertex(target);
    return neighbors.delete(target);
  }

  /**
   * Verifica a existência de um vértice; um identificador válido ausente retorna false.
   * @param {string} vertex
   * @returns {boolean}
   * @throws {TypeError} Se o identificador for inválido.
   */
  hasVertex(vertex) {
    this.#validateVertex(vertex);
    return this.#adjacencyList.has(vertex);
  }

  /**
   * Verifica a existência de uma aresta; origem ou destino ausente retorna false.
   * @param {string} source
   * @param {string} target
   * @returns {boolean}
   * @throws {TypeError} Se algum identificador for inválido.
   */
  hasEdge(source, target) {
    this.#validateVertex(source);
    this.#validateVertex(target);
    return this.#adjacencyList.get(source)?.has(target) ?? false;
  }

  /**
   * Copia os vizinhos de saída de um vértice existente na ordem de inserção.
   * @param {string} vertex
   * @returns {string[]}
   * @throws {TypeError} Se o identificador for inválido.
   * @throws {Error} Se o vértice não existir.
   */
  getNeighbors(vertex) {
    return [...this.#requireVertex(vertex)];
  }

  /** @returns {string[]} Cópia de todos os vértices na ordem de inserção. */
  getVertices() {
    return [...this.#adjacencyList.keys()];
  }

  /**
   * Copia todas as arestas como pares [source, target], agrupados pela ordem de
   * inserção da origem e, depois, dos vizinhos de saída. Cada par é um novo array.
   * @returns {Array<[string, string]>}
   */
  getEdges() {
    const edges = [];

    for (const [source, neighbors] of this.#adjacencyList) {
      for (const target of neighbors) {
        edges.push([source, target]);
      }
    }

    return edges;
  }

  /** @returns {number} Quantidade de vértices, incluindo os isolados. */
  vertexCount() {
    return this.#adjacencyList.size;
  }

  /** @returns {number} Quantidade de arestas, contando cada laço uma vez. */
  edgeCount() {
    let count = 0;

    for (const neighbors of this.#adjacencyList.values()) {
      count += neighbors.size;
    }

    return count;
  }

  #validateVertex(vertex) {
    if (typeof vertex !== 'string' || vertex.trim().length === 0) {
      throw new TypeError('Vertex identifiers must be non-empty strings.');
    }
  }

  #requireVertex(vertex) {
    this.#validateVertex(vertex);
    const neighbors = this.#adjacencyList.get(vertex);

    if (neighbors === undefined) {
      throw new Error(`Vertex "${vertex}" does not exist.`);
    }

    return neighbors;
  }
}
