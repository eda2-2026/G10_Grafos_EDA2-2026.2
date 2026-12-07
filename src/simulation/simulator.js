import { ResourceManager, RequestResult } from '../managers/resource-manager.js';
import { ProcessState } from '../models/process.js';
import { detectDeadlocks as detectManagerDeadlocks } from '../deadlock/deadlock-detector.js';
import { analyzeImpact as analyzeManagerImpact, ImpactClass } from '../deadlock/impact-analysis.js';
import {
  resolveDeadlocks as resolveManagerDeadlocks,
  compareStrategies as compareManagerStrategies,
} from '../deadlock/deadlock-resolver.js';
import { EventLog, EventType } from './event-log.js';
import { getScenario, listScenarios } from './scenarios.js';

function graphSnapshot(graph) {
  return { vertices: graph.getVertices(), edges: graph.getEdges() };
}

function reportSnapshot(report) {
  return structuredClone({
    hasDeadlock: report.hasDeadlock,
    deadlocks: report.deadlocks,
    deadlockedProcesses: report.deadlockedProcesses,
    waitForGraph: graphSnapshot(report.waitForGraph),
    metrics: report.metrics,
  });
}

function deadlockKey(deadlock) {
  return JSON.stringify([...deadlock.processes].sort());
}

/**
 * Fachada síncrona para o gerenciador e os módulos de deadlock existentes.
 * O gerenciador é a única fonte das relações de alocação. As análises derivadas
 * são atualizadas após cada alteração bem-sucedida, mas a resolução é explícita.
 * Os resultados públicos contêm somente valores compatíveis com JSON, sem
 * referências mutáveis compartilhadas com o motor. Consultas não geram eventos.
 * Operações inválidas propagam o erro original, sem eventos de sucesso.
 *
 * Operações manuais não avançam o cursor do cenário. Os passos do cenário usam
 * essas mesmas operações públicas; um passo que falha mantém o cursor inalterado.
 */
export class SimulationEngine {
  #manager = new ResourceManager();
  #events = new EventLog();
  #report = null;
  #impact = null;
  #scenario = null;
  #currentStep = 0;

  constructor() {
    this.#refreshAnalysis();
  }

  /**
   * @param {{id: string, name: string, priority?: number}} options
   * @returns {{id: string, name: string, priority: number, state: string}} Representação do estado do processo.
   */
  createProcess(options) {
    const result = this.#manager.addProcess(options);
    this.#events.record(EventType.PROCESS_CREATED, `Created process "${result.id}".`, result);
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {{id: string, name: string, type?: string}} options
   * @returns {{id: string, name: string, type: string, capacity: number}} Representação do estado do recurso.
   */
  createResource(options) {
    const result = this.#manager.addResource(options);
    this.#events.record(EventType.RESOURCE_CREATED, `Created resource "${result.id}".`, result);
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {string} processId
   * @param {string} resourceId
   * @returns {{status: string, resourceId: string, ownerId: string}} Resultado da solicitação no gerenciador.
   */
  requestResource(processId, resourceId) {
    const result = this.#manager.requestResource(processId, resourceId);
    const type = result.status === RequestResult.GRANTED
      ? EventType.RESOURCE_ALLOCATED : EventType.PROCESS_BLOCKED;
    this.#events.record(type, `Process "${processId}" requested resource "${resourceId}".`, {
      processId, ...result,
    });
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {string} processId
   * @param {string} resourceId
   * @returns {{resourceId: string, grantedTo: string|null}} Liberação e eventual concessão FIFO.
   */
  releaseResource(processId, resourceId) {
    const result = this.#manager.releaseResource(processId, resourceId);
    this.#recordRelease(processId, resourceId, result.grantedTo);
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {string} processId
   * @returns {{processId: string, released: string[], grants: object[]}} Efeitos da conclusão.
   */
  completeProcess(processId) {
    const result = this.#manager.completeProcess(processId);
    this.#recordFinish(EventType.PROCESS_COMPLETED, result);
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {string} processId
   * @returns {{processId: string, released: string[], grants: object[]}} Efeitos do encerramento.
   */
  terminateProcess(processId) {
    const result = this.#manager.terminateProcess(processId);
    this.#recordFinish(EventType.PROCESS_TERMINATED, result);
    this.#refreshAnalysis();
    return result;
  }

  /** @returns {{vertices: string[], edges: string[][]}} Dados independentes do grafo de alocação. */
  getAllocationGraph() {
    return graphSnapshot(this.#manager.getAllocationGraph());
  }

  /** @returns {{vertices: string[], edges: string[][]}} Dados independentes do grafo de espera. */
  getWaitForGraph() {
    return graphSnapshot(this.#report.waitForGraph);
  }

  /** @returns {object} Relatório atual de detecção, com grafos convertidos em arrays de vértices e arestas. */
  detectDeadlocks() {
    return reportSnapshot(this.#report);
  }

  /**
   * @returns {{classification: Array<{processId: string, classification: string}>,
   *   indirectlyBlocked: object[], byDeadlock: object[]}} Relatório atual de impacto.
   */
  analyzeImpact() {
    return structuredClone({
      classification: [...this.#impact.classification].map(([processId, classification]) => ({
        processId, classification,
      })),
      indirectlyBlocked: this.#impact.indirectlyBlocked,
      byDeadlock: this.#impact.byDeadlock,
    });
  }

  /**
   * Delega explicitamente ao resolvedor existente. As estratégias automáticas são
   * executadas até o fim; MANUAL encerra somente o participante de deadlock indicado.
   * @param {{strategy: string, processId?: string}} options
   * @returns {object} Resultado da resolução, com relatórios anterior e posterior compatíveis com JSON.
   */
  resolveDeadlocks(options) {
    const result = resolveManagerDeadlocks(this.#manager, options);
    for (const step of result.steps) {
      this.#recordFinish(EventType.PROCESS_TERMINATED, {
        processId: step.victim, released: step.released, grants: step.grants,
      });
    }
    this.#events.record(EventType.RESOLUTION_EXECUTED, 'Executed explicit deadlock resolution.', {
      strategy: result.strategy, rounds: result.rounds, terminated: result.terminated,
    });
    this.#refreshAnalysis();
    return structuredClone({
      ...result, before: reportSnapshot(result.before), after: reportSnapshot(result.after),
    });
  }

  /**
   * Compara todas as estratégias automáticas em cópias independentes do estado vivo
   * atual de alocação. Somente o histórico muda; o sistema e o cursor do cenário
   * permanecem inalterados. Processos finalizados não precisam ser copiados:
   * a ordem de criação dos vivos, a propriedade e as solicitações FIFO determinam a recuperação.
   * @returns {Array<object>} Métricas de comparação existentes para cada estratégia.
   */
  compareStrategies() {
    const results = compareManagerStrategies(() => this.#copyManager());
    this.#events.record(EventType.STRATEGIES_COMPARED, 'Compared automatic resolution strategies.', {
      results,
    });
    return results;
  }

  /**
   * Monta uma representação independente do sistema, compatível com JSON.
   * As relações são consultadas no gerenciador, sem uma segunda fonte de verdade.
   * Os cadastros incluem processos finalizados; os dados dos grafos e as
   * classificações de impacto consideram somente os processos vivos.
   * @returns {object} processes, resources, ownership, requests, waitQueues,
   *   allocationGraph, waitForGraph, hasDeadlock, deadlocks, deadlockedProcesses,
   *   indirectlyBlocked, waitingProcesses, classification, impactByDeadlock,
   *   metrics e scenario. O histórico de eventos é consultado separadamente.
   */
  getSnapshot() {
    const processes = this.#manager.getProcesses();
    const resources = this.#manager.getResources();
    const report = this.detectDeadlocks();
    const impact = this.analyzeImpact();
    const ownership = [];
    const requests = [];

    for (const { id: resourceId } of resources) {
      const processId = this.#manager.getOwner(resourceId);
      if (processId !== null) {
        ownership.push({ resourceId, processId });
      }
    }
    for (const { id: processId } of processes) {
      const resourceId = this.#manager.getRequestedResource(processId);
      if (resourceId !== null) {
        requests.push({ processId, resourceId });
      }
    }

    return {
      processes,
      resources,
      ownership,
      requests,
      waitQueues: resources.map(({ id: resourceId }) => ({
        resourceId, processIds: this.#manager.getWaitQueue(resourceId),
      })),
      allocationGraph: this.getAllocationGraph(),
      ...report,
      indirectlyBlocked: impact.indirectlyBlocked,
      waitingProcesses: impact.classification
        .filter(item => item.classification === ImpactClass.WAITING).map(item => item.processId),
      classification: impact.classification,
      impactByDeadlock: impact.byDeadlock,
      scenario: this.getScenarioStatus(),
    };
  }

  /** @returns {object[]} Eventos independentes, ordenados pelo ID sequencial. */
  getHistory() {
    return this.#events.getEvents();
  }

  /** @returns {object[]} Metadados dos cenários disponíveis, incluindo totalSteps. */
  listScenarios() {
    return listScenarios();
  }

  /**
   * Valida o cenário antes de limpar a simulação anterior. Carrega no passo 0,
   * com sistema vazio e um evento SCENARIO_LOADED, sem executar as ações.
   * @param {string} id
   * @returns {object} Representação do sistema vazio com o cenário carregado.
   */
  loadScenario(id) {
    const scenario = getScenario(id);
    this.reset();
    this.#scenario = scenario;
    this.#events.record(EventType.SCENARIO_LOADED, `Loaded scenario "${id}".`, this.getScenarioStatus());
    return this.getSnapshot();
  }

  /**
   * Executa uma operação do cenário e avança o cursor iniciado em zero.
   * @returns {{operation: object, result: *, currentStep: number,
   *   totalSteps: number, completed: boolean}|null} null quando já estiver concluído.
   * @throws {Error} Se nenhum cenário estiver carregado ou se a operação falhar.
   */
  step() {
    this.#requireScenario();
    if (this.#currentStep === this.#scenario.operations.length) {
      return null;
    }
    const operation = this.#scenario.operations[this.#currentStep];
    const result = this.#execute(operation);
    this.#currentStep += 1;
    return structuredClone({
      operation,
      result,
      currentStep: this.#currentStep,
      totalSteps: this.#scenario.operations.length,
      completed: this.#currentStep === this.#scenario.operations.length,
    });
  }

  /** @returns {object} Representação final após executar sincronamente todas as ações restantes. */
  runAll() {
    this.#requireScenario();
    while (this.#currentStep < this.#scenario.operations.length) {
      this.step();
    }
    return this.getSnapshot();
  }

  /** @returns {object|null} id, name, description, currentStep, totalSteps e completed. */
  getScenarioStatus() {
    if (this.#scenario === null) {
      return null;
    }
    const { id, name, description, operations } = this.#scenario;
    return {
      id, name, description, currentStep: this.#currentStep,
      totalSteps: operations.length, completed: this.#currentStep === operations.length,
    };
  }

  /** @returns {object} Cenário atual recarregado no passo 0, com histórico novo. */
  restartScenario() {
    this.#requireScenario();
    return this.loadScenario(this.#scenario.id);
  }

  /** @returns {object} Representação vazia; limpa cenário, análises e eventos e reinicia os IDs. */
  reset() {
    this.#manager = new ResourceManager();
    this.#events.clear();
    this.#report = null;
    this.#impact = null;
    this.#scenario = null;
    this.#currentStep = 0;
    this.#refreshAnalysis();
    return this.getSnapshot();
  }

  #refreshAnalysis() {
    const previous = this.#report?.deadlocks ?? [];
    const report = detectManagerDeadlocks(this.#manager);
    const impact = analyzeManagerImpact(this.#manager, report);
    const previousKeys = new Set(previous.map(deadlockKey));
    const currentKeys = new Set(report.deadlocks.map(deadlockKey));

    for (const deadlock of previous) {
      if (!currentKeys.has(deadlockKey(deadlock))) {
        this.#events.record(EventType.DEADLOCK_RESOLVED, 'A previously detected deadlock was resolved.', deadlock);
      }
    }
    for (const deadlock of report.deadlocks) {
      if (!previousKeys.has(deadlockKey(deadlock))) {
        this.#events.record(EventType.DEADLOCK_DETECTED, 'Detected a new deadlock.', deadlock);
      }
    }
    this.#report = report;
    this.#impact = impact;
  }

  #recordRelease(processId, resourceId, grantedTo) {
    this.#events.record(EventType.RESOURCE_RELEASED, `Released resource "${resourceId}".`, {
      processId, resourceId, grantedTo,
    });
    if (grantedTo !== null) {
      const data = { processId: grantedTo, resourceId };
      this.#events.record(EventType.RESOURCE_ALLOCATED, `Allocated resource "${resourceId}" to "${grantedTo}".`, data);
      this.#events.record(EventType.PROCESS_UNBLOCKED, `Unblocked process "${grantedTo}".`, data);
    }
  }

  #recordFinish(type, result) {
    this.#events.record(type, `Finished process "${result.processId}".`, result);
    const grants = new Map(result.grants.map(item => [item.resourceId, item.processId]));
    for (const resourceId of result.released) {
      this.#recordRelease(result.processId, resourceId, grants.get(resourceId) ?? null);
    }
  }

  #copyManager() {
    const copy = new ResourceManager();
    for (const process of this.#manager.getProcesses()) {
      if (process.state !== ProcessState.COMPLETED && process.state !== ProcessState.TERMINATED) {
        copy.addProcess(process);
      }
    }
    for (const resource of this.#manager.getResources()) {
      copy.addResource(resource);
    }
    for (const { id } of this.#manager.getResources()) {
      const ownerId = this.#manager.getOwner(id);
      if (ownerId !== null) {
        copy.requestResource(ownerId, id);
      }
    }
    for (const { id } of this.#manager.getResources()) {
      for (const processId of this.#manager.getWaitQueue(id)) {
        copy.requestResource(processId, id);
      }
    }
    return copy;
  }

  #requireScenario() {
    if (this.#scenario === null) {
      throw new Error('No scenario is loaded.');
    }
  }

  #execute(operation) {
    switch (operation.type) {
      case 'createProcess': return this.createProcess(operation.options);
      case 'createResource': return this.createResource(operation.options);
      case 'requestResource': return this.requestResource(operation.processId, operation.resourceId);
      case 'releaseResource': return this.releaseResource(operation.processId, operation.resourceId);
      case 'completeProcess': return this.completeProcess(operation.processId);
      case 'terminateProcess': return this.terminateProcess(operation.processId);
      case 'resolveDeadlocks': return this.resolveDeadlocks(operation.options);
      case 'compareStrategies': return this.compareStrategies();
      default: throw new Error(`Unknown scenario operation "${operation.type}".`);
    }
  }
}
