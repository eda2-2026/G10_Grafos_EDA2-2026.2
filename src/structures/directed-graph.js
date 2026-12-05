/**
 * A directed, unweighted graph backed by an adjacency list.
 *
 * Vertex identifiers must be strings containing at least one non-whitespace
 * character. Identifiers are preserved exactly, without trimming or coercion.
 * Invalid identifiers throw TypeError. Operations requiring an existing vertex
 * throw Error when it is absent; existence queries return false instead.
 * Duplicate vertices and edges are ignored. Mutations return whether the graph
 * changed. Queries return independent arrays in insertion order; edges are
 * grouped by source vertex. Self-loops and cycles are allowed.
 */
export class DirectedGraph {
  #adjacencyList = new Map();

  /**
   * Add a vertex without edges.
   * @param {string} vertex
   * @returns {boolean} Whether the vertex was added.
   * @throws {TypeError} If the identifier is invalid.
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
   * Remove an existing vertex and all incoming and outgoing edges.
   * @param {string} vertex
   * @returns {boolean} True after the vertex is removed.
   * @throws {TypeError} If the identifier is invalid.
   * @throws {Error} If the vertex does not exist.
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
   * Add an edge between existing vertices, without creating vertices.
   * @param {string} source
   * @param {string} target
   * @returns {boolean} Whether the edge was added; false for a duplicate.
   * @throws {TypeError} If an identifier is invalid.
   * @throws {Error} If either vertex does not exist.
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
   * Remove an edge between existing vertices.
   * @param {string} source
   * @param {string} target
   * @returns {boolean} Whether the edge existed and was removed.
   * @throws {TypeError} If an identifier is invalid.
   * @throws {Error} If either vertex does not exist.
   */
  removeEdge(source, target) {
    const neighbors = this.#requireVertex(source);
    this.#requireVertex(target);
    return neighbors.delete(target);
  }

  /**
   * Check for a vertex; a valid but absent identifier returns false.
   * @param {string} vertex
   * @returns {boolean}
   * @throws {TypeError} If the identifier is invalid.
   */
  hasVertex(vertex) {
    this.#validateVertex(vertex);
    return this.#adjacencyList.has(vertex);
  }

  /**
   * Check for an edge; an absent source or target returns false.
   * @param {string} source
   * @param {string} target
   * @returns {boolean}
   * @throws {TypeError} If an identifier is invalid.
   */
  hasEdge(source, target) {
    this.#validateVertex(source);
    this.#validateVertex(target);
    return this.#adjacencyList.get(source)?.has(target) ?? false;
  }

  /**
   * Copy an existing vertex's outgoing neighbors in insertion order.
   * @param {string} vertex
   * @returns {string[]}
   * @throws {TypeError} If the identifier is invalid.
   * @throws {Error} If the vertex does not exist.
   */
  getNeighbors(vertex) {
    return [...this.#requireVertex(vertex)];
  }

  /** @returns {string[]} A copy of all vertices in insertion order. */
  getVertices() {
    return [...this.#adjacencyList.keys()];
  }

  /**
   * Copy all edges as [source, target] pairs, grouped by source insertion order
   * and then by outgoing neighbor insertion order. Each pair is a new array.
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

  /** @returns {number} The number of vertices, including isolated ones. */
  vertexCount() {
    return this.#adjacencyList.size;
  }

  /** @returns {number} The number of edges, counting each self-loop once. */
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
