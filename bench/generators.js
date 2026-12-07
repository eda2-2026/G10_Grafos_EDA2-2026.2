import { DirectedGraph } from '../src/structures/directed-graph.js';
import { ResourceManager } from '../src/managers/resource-manager.js';

/**
 * PRNG mulberry32: mesma semente, mesma sequência.
 * @param {number} seed
 * @returns {() => number} Função que devolve números em [0, 1).
 */
export function createRandom(seed) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(random, limit) {
  return Math.floor(random() * limit);
}

/**
 * Grafo direcionado esparso com vértices V0..V(n-1) e cerca de
 * edgesPerVertex arestas de saída por vértice (duplicatas são descartadas).
 * @returns {DirectedGraph}
 */
export function randomGraph(vertexCount, edgesPerVertex, seed) {
  const random = createRandom(seed);
  const graph = new DirectedGraph();

  for (let index = 0; index < vertexCount; index += 1) {
    graph.addVertex(`V${index}`);
  }
  for (let index = 0; index < vertexCount; index += 1) {
    for (let edge = 0; edge < edgesPerVertex; edge += 1) {
      graph.addEdge(`V${index}`, `V${randomInt(random, vertexCount)}`);
    }
  }

  return graph;
}

const createProcess = (id, priority = 5) => (
  { type: 'createProcess', options: { id, name: `Processo ${id}`, priority } }
);
const createResource = (id) => ({ type: 'createResource', options: { id, name: `Recurso ${id}` } });
const request = (processId, resourceId) => ({ type: 'requestResource', processId, resourceId });

/**
 * Anel com n processos: Pi possui Ri e solicita R(i+1). Um único deadlock de tamanho n.
 * @returns {object[]} 4n operações.
 */
export function ringOperations(n) {
  const ids = Array.from({ length: n }, (_, index) => index + 1);
  return [
    ...ids.map((i) => createProcess(`P${i}`, (i % 10) + 1)),
    ...ids.map((i) => createResource(`R${i}`)),
    ...ids.map((i) => request(`P${i}`, `R${i}`)),
    ...ids.map((i) => request(`P${i}`, `R${(i % n) + 1}`)),
  ];
}

/**
 * k deadlocks independentes de 2 processos: (P2i-1, P2i) disputam (R2i-1, R2i).
 * @returns {object[]} 8k operações.
 */
export function pairsOperations(k) {
  const operations = [];

  for (let pair = 0; pair < k; pair += 1) {
    const [a, b] = [2 * pair + 1, 2 * pair + 2];
    operations.push(
      createProcess(`P${a}`, (a % 10) + 1), createProcess(`P${b}`, (b % 10) + 1),
      createResource(`R${a}`), createResource(`R${b}`),
      request(`P${a}`, `R${a}`), request(`P${b}`, `R${b}`),
      request(`P${a}`, `R${b}`), request(`P${b}`, `R${a}`),
    );
  }

  return operations;
}

/**
 * Cascata: C1 e C2 em deadlock; D1..Dn formam uma cadeia de espera pendurada
 * no ciclo. Di possui Ei; D1 aguarda R1 (de C1) e Di aguarda E(i-1).
 * Di fica à distância i do deadlock.
 * @returns {object[]} 4n + 8 operações.
 */
export function cascadeOperations(n) {
  const ids = Array.from({ length: n }, (_, index) => index + 1);
  return [
    createProcess('C1'), createProcess('C2'), createResource('R1'), createResource('R2'),
    ...ids.map((i) => createProcess(`D${i}`)),
    ...ids.map((i) => createResource(`E${i}`)),
    request('C1', 'R1'), request('C2', 'R2'),
    ...ids.map((i) => request(`D${i}`, `E${i}`)),
    request('C1', 'R2'), request('C2', 'R1'),
    ...ids.map((i) => request(`D${i}`, i === 1 ? 'R1' : `E${i - 1}`)),
  ];
}

/**
 * Leque: C1 e C2 em deadlock e n processos D1..Dn aguardando R1 (de C1),
 * todos à distância 1. Mesma quantidade de dependentes da cascata, mas com
 * cadeias de espera curtas.
 * @returns {object[]} 2n + 8 operações.
 */
export function fanOperations(n) {
  const ids = Array.from({ length: n }, (_, index) => index + 1);
  return [
    createProcess('C1'), createProcess('C2'), createResource('R1'), createResource('R2'),
    ...ids.map((i) => createProcess(`D${i}`)),
    request('C1', 'R1'), request('C2', 'R2'),
    request('C1', 'R2'), request('C2', 'R1'),
    ...ids.map((i) => request(`D${i}`, 'R1')),
  ];
}

/**
 * Sistema aleatório válido. Cada processo adquire alguns recursos livres e,
 * com probabilidade requestRate, solicita mais um recurso que não possui.
 * Algumas liberações e conclusões aleatórias exercitam a fila FIFO.
 * Só as operações aceitas pelo gerenciador entram no resultado.
 * @returns {object[]}
 */
export function randomSystemOperations(seed, { processes = 8, resources = 8, requestRate = 0.8 } = {}) {
  const random = createRandom(seed);
  const manager = new ResourceManager();
  const operations = [];
  const apply = (operation) => {
    applyOperation(manager, operation);
    operations.push(operation);
  };
  const tryApply = (operation) => {
    try {
      apply(operation);
    } catch {
      // Operação inválida no estado atual: é descartada.
    }
  };
  const processIds = Array.from({ length: processes }, (_, index) => `P${index + 1}`);
  const resourceIds = Array.from({ length: resources }, (_, index) => `R${index + 1}`);

  processIds.forEach((id) => apply(createProcess(id, 1 + randomInt(random, 10))));
  resourceIds.forEach((id) => apply(createResource(id)));

  for (const processId of processIds) {
    const wanted = 1 + randomInt(random, 2);
    for (let attempt = 0; attempt < wanted; attempt += 1) {
      const resourceId = resourceIds[randomInt(random, resources)];
      if (manager.getOwner(resourceId) === null) {
        apply(request(processId, resourceId));
      }
    }
  }

  for (let round = 0; round < processes * 2; round += 1) {
    const processId = processIds[randomInt(random, processes)];
    const roll = random();

    if (roll < requestRate) {
      tryApply(request(processId, resourceIds[randomInt(random, resources)]));
    } else if (roll < requestRate + (1 - requestRate) / 2) {
      tryApply({ type: 'releaseResource', processId, resourceId: resourceIds[randomInt(random, resources)] });
    } else {
      tryApply({ type: 'completeProcess', processId });
    }
  }

  return operations;
}

/** Aplica uma operação de cenário a um ResourceManager. */
export function applyOperation(manager, operation) {
  switch (operation.type) {
    case 'createProcess': return manager.addProcess(operation.options);
    case 'createResource': return manager.addResource(operation.options);
    case 'requestResource': return manager.requestResource(operation.processId, operation.resourceId);
    case 'releaseResource': return manager.releaseResource(operation.processId, operation.resourceId);
    case 'completeProcess': return manager.completeProcess(operation.processId);
    case 'terminateProcess': return manager.terminateProcess(operation.processId);
    default: throw new Error(`Unsupported operation "${operation.type}".`);
  }
}

/** @returns {ResourceManager} Um gerenciador novo com todas as operações aplicadas. */
export function buildManager(operations) {
  const manager = new ResourceManager();
  operations.forEach((operation) => applyOperation(manager, operation));
  return manager;
}
