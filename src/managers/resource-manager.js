import { DirectedGraph } from '../structures/directed-graph.js';
import { Process, ProcessState } from '../models/process.js';
import { Resource } from '../models/resource.js';

/** Resultados possíveis de uma solicitação de recurso. Todos os valores são imutáveis. */
export const RequestResult = Object.freeze({
  GRANTED: 'GRANTED',
  WAITING: 'WAITING',
});

/**
 * Gerencia processos que disputam recursos de instância única e mantém atualizado
 * o grafo de alocação de recursos (RAG).
 *
 * Processos e recursos são vértices, com identificadores únicos entre as duas categorias.
 * Uma aresta R -> P indica que R está alocado a P; P -> R indica que P aguarda R.
 * O grafo é a única fonte de verdade para propriedade e solicitações. As filas FIFO
 * por recurso armazenam somente a ordem de chegada dos processos em espera e
 * correspondem sempre às arestas P -> R.
 *
 * Um processo BLOCKED não pode agir e, portanto, aguarda no máximo um recurso.
 * Processos finalizados (COMPLETED ou TERMINATED) liberam tudo e saem do grafo,
 * mas continuam disponíveis para consulta e mantêm seus identificadores reservados.
 *
 * Identificadores desconhecidos e operações proibidas lançam Error; atributos inválidos
 * propagam o TypeError dos modelos. Operações que falham não alteram o gerenciador.
 * As consultas retornam representações de estado e coleções novas.
 */
export class ResourceManager {
  #graph = new DirectedGraph();
  #processes = new Map();
  #resources = new Map();
  #waitQueues = new Map();

  /**
   * Cadastra um novo processo no estado ACTIVE.
   * @param {{id: string, name: string, priority?: number}} options
   * @returns {{id: string, name: string, priority: number, state: string}}
   * @throws {TypeError} Se os atributos forem inválidos.
   * @throws {Error} Se o identificador já estiver em uso por alguma entidade.
   */
  addProcess(options) {
    const process = new Process(options);
    this.#requireUnusedId(process.id);
    this.#processes.set(process.id, process);
    this.#graph.addVertex(process.id);
    return process.toSnapshot();
  }

  /**
   * Cadastra um novo recurso disponível, com fila de espera vazia.
   * @param {{id: string, name: string, type?: string}} options
   * @returns {{id: string, name: string, type: string, capacity: number}}
   * @throws {TypeError} Se os atributos forem inválidos.
   * @throws {Error} Se o identificador já estiver em uso por alguma entidade.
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
   * Solicita um recurso para um processo ACTIVE. Um recurso livre é alocado (R -> P).
   * Se estiver com outro processo, o solicitante passa a BLOCKED, recebe a aresta
   * P -> R e entra no final da fila de espera.
   * @param {string} processId
   * @param {string} resourceId
   * @returns {{status: string, resourceId: string, ownerId: string}}
   *   ownerId é o solicitante quando há concessão; caso contrário, é o proprietário atual.
   * @throws {Error} Se uma entidade for desconhecida, o processo não estiver ACTIVE ou
   *   já possuir o recurso.
   * @description Tempo O(1).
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
   * Libera um recurso de um processo ACTIVE. Se houver espera, o primeiro processo
   * da fila recebe o recurso e passa para ACTIVE.
   * @param {string} processId
   * @param {string} resourceId
   * @returns {{resourceId: string, grantedTo: string|null}}
   * @throws {Error} Se uma entidade for desconhecida, o processo não estiver ACTIVE ou
   *   não possuir o recurso.
   * @description Tempo O(q), sendo q o tamanho da fila.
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
   * Conclui normalmente um processo ACTIVE: libera todos os seus recursos,
   * repassando cada um ao próximo da fila, muda o estado para COMPLETED e remove o vértice.
   * @param {string} processId
   * @returns {{processId: string, released: string[],
   *   grants: Array<{resourceId: string, processId: string}>}}
   * @throws {Error} Se o processo for desconhecido ou não estiver ACTIVE.
   * @description Tempo O(V + E) para as operações no grafo.
   */
  completeProcess(processId) {
    this.#requireActiveProcess(processId);
    return this.#finish(processId, ProcessState.COMPLETED);
  }

  /**
   * Encerra forçadamente um processo ACTIVE ou BLOCKED. Um processo BLOCKED sai
   * primeiro de sua fila; depois libera e repassa seus recursos, muda para TERMINATED
   * e tem seu vértice removido.
   * @param {string} processId
   * @returns {{processId: string, released: string[],
   *   grants: Array<{resourceId: string, processId: string}>}}
   * @throws {Error} Se o processo for desconhecido ou já estiver finalizado.
   * @description Tempo O(V + E) para as operações no grafo.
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
   * @throws {Error} Se o processo for desconhecido.
   */
  getProcess(processId) {
    return this.#requireProcess(processId).toSnapshot();
  }

  /**
   * @param {string} resourceId
   * @returns {{id: string, name: string, type: string, capacity: number}}
   * @throws {Error} Se o recurso for desconhecido.
   */
  getResource(resourceId) {
    return this.#requireResource(resourceId).toSnapshot();
  }

  /** @returns {Array<object>} Representações de estado de todos os processos, na ordem de criação. */
  getProcesses() {
    return [...this.#processes.values()].map((process) => process.toSnapshot());
  }

  /** @returns {Array<object>} Representações de estado de todos os recursos, na ordem de criação. */
  getResources() {
    return [...this.#resources.values()].map((resource) => resource.toSnapshot());
  }

  /**
   * @param {string} resourceId
   * @returns {string|null} Processo que possui o recurso, ou null.
   * @throws {Error} Se o recurso for desconhecido.
   */
  getOwner(resourceId) {
    this.#requireResource(resourceId);
    return this.#ownerOf(resourceId);
  }

  /**
   * @param {string} resourceId
   * @returns {boolean} Se nenhum processo possui o recurso.
   * @throws {Error} Se o recurso for desconhecido.
   */
  isAvailable(resourceId) {
    return this.getOwner(resourceId) === null;
  }

  /**
   * @param {string} processId
   * @returns {string[]} Recursos adquiridos pelo processo, na ordem de criação.
   * @throws {Error} Se o processo for desconhecido.
   * @description Tempo O(R).
   */
  getHeldResources(processId) {
    this.#requireProcess(processId);
    return this.#heldBy(processId);
  }

  /**
   * @param {string} processId
   * @returns {string|null} Recurso que o processo aguarda, ou null.
   * @throws {Error} Se o processo for desconhecido.
   */
  getRequestedResource(processId) {
    this.#requireProcess(processId);
    return this.#requestedBy(processId);
  }

  /**
   * @param {string} resourceId
   * @returns {string[]} Cópia da fila de espera, com o primeiro da fila no início.
   * @throws {Error} Se o recurso for desconhecido.
   */
  getWaitQueue(resourceId) {
    this.#requireResource(resourceId);
    return [...this.#waitQueues.get(resourceId)];
  }

  /**
   * @returns {DirectedGraph} Cópia independente do grafo de alocação.
   * @description Tempo O(V + E).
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
