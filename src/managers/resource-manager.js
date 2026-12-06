import { DirectedGraph } from '../structures/directed-graph.js';
import { Process, ProcessState } from '../models/process.js';
import { Resource } from '../models/resource.js';

/** The possible outcomes of a resource request. All values are immutable. */
export const RequestResult = Object.freeze({
  GRANTED: 'GRANTED',
  WAITING: 'WAITING',
});

/**
 * Manages processes competing for single-instance resources and keeps the
 * Resource Allocation Graph (RAG) up to date.
 *
 * Both processes and resources are vertices, and identifiers are unique across
 * both kinds. An edge R -> P means R is allocated to P; an edge P -> R means P
 * is waiting for R. The graph is the only source of ownership and requests.
 * Per-resource FIFO queues store only the arrival order of the waiting
 * processes and always match the P -> R edges.
 *
 * A BLOCKED process cannot act, so it waits for at most one resource. Finished
 * processes (COMPLETED or TERMINATED) release everything and leave the graph,
 * but remain queryable and keep their identifier reserved.
 *
 * Unknown identifiers and forbidden operations throw Error; invalid entity
 * attributes throw the TypeError raised by the models. Failed operations leave
 * the manager unchanged. Queries return snapshots and fresh collections.
 */
export class ResourceManager {
  #graph = new DirectedGraph();
  #processes = new Map();
  #resources = new Map();
  #waitQueues = new Map();

  /**
   * Register a new ACTIVE process.
   * @param {{id: string, name: string, priority?: number}} options
   * @returns {{id: string, name: string, priority: number, state: string}}
   * @throws {TypeError} If the attributes are invalid.
   * @throws {Error} If the identifier is already used by any entity.
   */
  addProcess(options) {
    const process = new Process(options);
    this.#requireUnusedId(process.id);
    this.#processes.set(process.id, process);
    this.#graph.addVertex(process.id);
    return process.toSnapshot();
  }

  /**
   * Register a new, available resource with an empty wait queue.
   * @param {{id: string, name: string, type?: string}} options
   * @returns {{id: string, name: string, type: string, capacity: number}}
   * @throws {TypeError} If the attributes are invalid.
   * @throws {Error} If the identifier is already used by any entity.
   */
  addResource(options) {
    const resource = new Resource(options);
    this.#requireUnusedId(resource.id);
    this.#resources.set(resource.id, resource);
    this.#waitQueues.set(resource.id, []);
    this.#graph.addVertex(resource.id);
    return resource.toSnapshot();
  }

  /**
   * Request a resource for an ACTIVE process. A free resource is allocated
   * (R -> P). A resource held by another process makes the requester wait:
   * it is BLOCKED, gains the edge P -> R and joins the end of the queue.
   * @param {string} processId
   * @param {string} resourceId
   * @returns {{status: string, resourceId: string, ownerId: string}}
   *   ownerId is the requester when granted, otherwise the current owner.
   * @throws {Error} If an entity is unknown, the process is not ACTIVE or it
   *   already holds the resource.
   * @description Time O(1).
   */
  requestResource(processId, resourceId) {
    const process = this.#requireActiveProcess(processId);
    this.#requireResource(resourceId);
    const ownerId = this.#ownerOf(resourceId);

    if (ownerId === null) {
      this.#graph.addEdge(resourceId, processId);
      return { status: RequestResult.GRANTED, resourceId, ownerId: processId };
    }
    if (ownerId === processId) {
      throw new Error(`Process "${processId}" already holds resource "${resourceId}".`);
    }

    process.transitionTo(ProcessState.BLOCKED);
    this.#graph.addEdge(processId, resourceId);
    this.#waitQueues.get(resourceId).push(processId);
    return { status: RequestResult.WAITING, resourceId, ownerId };
  }

  /**
   * Release a resource held by an ACTIVE process. If processes are waiting,
   * the first one in the queue receives it and becomes ACTIVE.
   * @param {string} processId
   * @param {string} resourceId
   * @returns {{resourceId: string, grantedTo: string|null}}
   * @throws {Error} If an entity is unknown, the process is not ACTIVE or it
   *   does not hold the resource.
   * @description Time O(q), where q is the queue length.
   */
  releaseResource(processId, resourceId) {
    this.#requireActiveProcess(processId);
    this.#requireResource(resourceId);

    if (this.#ownerOf(resourceId) !== processId) {
      throw new Error(`Process "${processId}" does not hold resource "${resourceId}".`);
    }

    this.#graph.removeEdge(resourceId, processId);
    return { resourceId, grantedTo: this.#grantNext(resourceId) };
  }

  /**
   * Finish an ACTIVE process normally: release all its resources (handing
   * each one to its next waiter), mark it COMPLETED and remove its vertex.
   * @param {string} processId
   * @returns {{processId: string, released: string[],
   *   grants: Array<{resourceId: string, processId: string}>}}
   * @throws {Error} If the process is unknown or not ACTIVE.
   * @description Time O(V + E) for the graph operations.
   */
  completeProcess(processId) {
    this.#requireActiveProcess(processId);
    return this.#finish(processId, ProcessState.COMPLETED);
  }

  /**
   * Forcibly end an ACTIVE or BLOCKED process. A BLOCKED process first leaves
   * its wait queue; then all its resources are released and handed over, it
   * is marked TERMINATED and its vertex is removed.
   * @param {string} processId
   * @returns {{processId: string, released: string[],
   *   grants: Array<{resourceId: string, processId: string}>}}
   * @throws {Error} If the process is unknown or already finished.
   * @description Time O(V + E) for the graph operations.
   */
  terminateProcess(processId) {
    const process = this.#requireProcess(processId);

    if (process.isFinished()) {
      throw new Error(`Process "${processId}" is already ${process.state}.`);
    }

    const requested = this.#requestedBy(processId);

    if (requested !== null) {
      this.#graph.removeEdge(processId, requested);
      const queue = this.#waitQueues.get(requested);
      queue.splice(queue.indexOf(processId), 1);
    }

    return this.#finish(processId, ProcessState.TERMINATED);
  }

  /**
   * @param {string} processId
   * @returns {{id: string, name: string, priority: number, state: string}}
   * @throws {Error} If the process is unknown.
   */
  getProcess(processId) {
    return this.#requireProcess(processId).toSnapshot();
  }

  /**
   * @param {string} resourceId
   * @returns {{id: string, name: string, type: string, capacity: number}}
   * @throws {Error} If the resource is unknown.
   */
  getResource(resourceId) {
    return this.#requireResource(resourceId).toSnapshot();
  }

  /** @returns {Array<object>} Snapshots of all processes, in creation order. */
  getProcesses() {
    return [...this.#processes.values()].map((process) => process.toSnapshot());
  }

  /** @returns {Array<object>} Snapshots of all resources, in creation order. */
  getResources() {
    return [...this.#resources.values()].map((resource) => resource.toSnapshot());
  }

  /**
   * @param {string} resourceId
   * @returns {string|null} The process holding the resource, or null.
   * @throws {Error} If the resource is unknown.
   */
  getOwner(resourceId) {
    this.#requireResource(resourceId);
    return this.#ownerOf(resourceId);
  }

  /**
   * @param {string} resourceId
   * @returns {boolean} Whether no process holds the resource.
   * @throws {Error} If the resource is unknown.
   */
  isAvailable(resourceId) {
    return this.getOwner(resourceId) === null;
  }

  /**
   * @param {string} processId
   * @returns {string[]} Resources held by the process, in creation order.
   * @throws {Error} If the process is unknown.
   * @description Time O(R).
   */
  getHeldResources(processId) {
    this.#requireProcess(processId);
    return this.#heldBy(processId);
  }

  /**
   * @param {string} processId
   * @returns {string|null} The resource the process waits for, or null.
   * @throws {Error} If the process is unknown.
   */
  getRequestedResource(processId) {
    this.#requireProcess(processId);
    return this.#requestedBy(processId);
  }

  /**
   * @param {string} resourceId
   * @returns {string[]} A copy of the waiting processes, first in line first.
   * @throws {Error} If the resource is unknown.
   */
  getWaitQueue(resourceId) {
    this.#requireResource(resourceId);
    return [...this.#waitQueues.get(resourceId)];
  }

  /**
   * @returns {DirectedGraph} An independent copy of the allocation graph.
   * @description Time O(V + E).
   */
  getAllocationGraph() {
    const copy = new DirectedGraph();

    for (const vertex of this.#graph.getVertices()) {
      copy.addVertex(vertex);
    }
    for (const [source, target] of this.#graph.getEdges()) {
      copy.addEdge(source, target);
    }

    return copy;
  }

  #finish(processId, finalState) {
    const released = this.#heldBy(processId);
    const grants = [];

    for (const resourceId of released) {
      this.#graph.removeEdge(resourceId, processId);
      const grantedTo = this.#grantNext(resourceId);

      if (grantedTo !== null) {
        grants.push({ resourceId, processId: grantedTo });
      }
    }

    this.#processes.get(processId).transitionTo(finalState);
    this.#graph.removeVertex(processId);
    return { processId, released, grants };
  }

  #grantNext(resourceId) {
    const nextId = this.#waitQueues.get(resourceId).shift();

    if (nextId === undefined) {
      return null;
    }

    this.#graph.removeEdge(nextId, resourceId);
    this.#graph.addEdge(resourceId, nextId);
    this.#processes.get(nextId).transitionTo(ProcessState.ACTIVE);
    return nextId;
  }

  #ownerOf(resourceId) {
    return this.#graph.getNeighbors(resourceId)[0] ?? null;
  }

  #requestedBy(processId) {
    if (!this.#graph.hasVertex(processId)) {
      return null;
    }
    return this.#graph.getNeighbors(processId)[0] ?? null;
  }

  #heldBy(processId) {
    return [...this.#resources.keys()]
      .filter((resourceId) => this.#ownerOf(resourceId) === processId);
  }

  #requireUnusedId(id) {
    if (this.#processes.has(id) || this.#resources.has(id)) {
      throw new Error(`Identifier "${id}" is already in use.`);
    }
  }

  #requireProcess(processId) {
    const process = this.#processes.get(processId);

    if (process === undefined) {
      throw new Error(`Process "${processId}" does not exist.`);
    }

    return process;
  }

  #requireActiveProcess(processId) {
    const process = this.#requireProcess(processId);

    if (!process.isActive()) {
      throw new Error(`Process "${processId}" is ${process.state}, not ACTIVE.`);
    }

    return process;
  }

  #requireResource(resourceId) {
    const resource = this.#resources.get(resourceId);

    if (resource === undefined) {
      throw new Error(`Resource "${resourceId}" does not exist.`);
    }

    return resource;
  }
}
