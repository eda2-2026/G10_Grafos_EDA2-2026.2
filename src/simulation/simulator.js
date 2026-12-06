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
 * Synchronous facade over the existing manager and deadlock modules.
 * The manager is the only source of allocation relationships. Derived analysis
 * is refreshed after every successful mutation, but resolution is explicit.
 * All public data results contain only JSON-compatible values and share no
 * mutable references with the engine. Queries do not add events.
 * Invalid operations propagate the underlying error without success events.
 *
 * Manual operations do not advance the scenario cursor. Scenario steps call
 * these same public operations; a failed step leaves its cursor unchanged.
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
   * @returns {{id: string, name: string, priority: number, state: string}} Process snapshot.
   */
  createProcess(options) {
    const result = this.#manager.addProcess(options);
    this.#events.record(EventType.PROCESS_CREATED, `Created process "${result.id}".`, result);
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {{id: string, name: string, type?: string}} options
   * @returns {{id: string, name: string, type: string, capacity: number}} Resource snapshot.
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
   * @returns {{status: string, resourceId: string, ownerId: string}} The manager's request result.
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
   * @returns {{resourceId: string, grantedTo: string|null}} The release and any FIFO grant.
   */
  releaseResource(processId, resourceId) {
    const result = this.#manager.releaseResource(processId, resourceId);
    this.#recordRelease(processId, resourceId, result.grantedTo);
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {string} processId
   * @returns {{processId: string, released: string[], grants: object[]}} Completion effects.
   */
  completeProcess(processId) {
    const result = this.#manager.completeProcess(processId);
    this.#recordFinish(EventType.PROCESS_COMPLETED, result);
    this.#refreshAnalysis();
    return result;
  }

  /**
   * @param {string} processId
   * @returns {{processId: string, released: string[], grants: object[]}} Termination effects.
   */
  terminateProcess(processId) {
    const result = this.#manager.terminateProcess(processId);
    this.#recordFinish(EventType.PROCESS_TERMINATED, result);
    this.#refreshAnalysis();
    return result;
  }

  /** @returns {{vertices: string[], edges: string[][]}} Independent allocation graph data. */
  getAllocationGraph() {
    return graphSnapshot(this.#manager.getAllocationGraph());
  }

  /** @returns {{vertices: string[], edges: string[][]}} Independent wait-for graph data. */
  getWaitForGraph() {
    return graphSnapshot(this.#report.waitForGraph);
  }

  /** @returns {object} The current detection report, with graphs converted to vertex/edge arrays. */
  detectDeadlocks() {
    return reportSnapshot(this.#report);
  }

  /**
   * @returns {{classification: Array<{processId: string, classification: string}>,
   *   indirectlyBlocked: object[], byDeadlock: object[]}} The current impact report.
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
   * Explicitly delegate to the existing resolver. Automatic strategies run to
   * completion; MANUAL terminates only the specified deadlocked process.
   * @param {{strategy: string, processId?: string}} options
   * @returns {object} Resolver result with JSON-compatible before/after reports.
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
   * Compare all automatic strategies using independent copies of the current
   * live allocation state. Only the event history changes; the system and
   * scenario cursor remain unchanged. Finished processes need not be copied:
   * live creation order, ownership and FIFO requests fully determine recovery.
   * @returns {Array<object>} Existing comparison metrics for each strategy.
   */
  compareStrategies() {
    const results = compareManagerStrategies(() => this.#copyManager());
    this.#events.record(EventType.STRATEGIES_COMPARED, 'Compared automatic resolution strategies.', {
      results,
    });
    return results;
  }

  /**
   * Build an independent JSON-compatible system snapshot. Relationships are
   * queried from the manager, never maintained as a second source of truth.
   * Resources and processes include registered finished entities; graph data
   * and impact classifications include live processes only.
   * @returns {object} processes, resources, ownership, requests, waitQueues,
   *   allocationGraph, waitForGraph, hasDeadlock, deadlocks, deadlockedProcesses,
   *   indirectlyBlocked, waitingProcesses, classification, impactByDeadlock,
   *   metrics and scenario. Event history is available separately.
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

  /** @returns {object[]} Independent events, ordered by sequential ID. */
  getHistory() {
    return this.#events.getEvents();
  }

  /** @returns {object[]} Available scenario metadata, including totalSteps. */
  listScenarios() {
    return listScenarios();
  }

  /**
   * Validate a scenario before clearing the previous simulation. Load at step 0
   * with an empty system and one SCENARIO_LOADED event, without running actions.
   * @param {string} id
   * @returns {object} The loaded, empty system snapshot.
   */
  loadScenario(id) {
    const scenario = getScenario(id);
    this.reset();
    this.#scenario = scenario;
    this.#events.record(EventType.SCENARIO_LOADED, `Loaded scenario "${id}".`, this.getScenarioStatus());
    return this.getSnapshot();
  }

  /**
   * Execute one scenario operation, then advance the zero-based cursor.
   * @returns {{operation: object, result: *, currentStep: number,
   *   totalSteps: number, completed: boolean}|null} Null when already finished.
   * @throws {Error} If no scenario is loaded, or the operation fails.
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

  /** @returns {object} Final snapshot after synchronously executing all remaining actions. */
  runAll() {
    this.#requireScenario();
    while (this.#currentStep < this.#scenario.operations.length) {
      this.step();
    }
    return this.getSnapshot();
  }

  /** @returns {object|null} id, name, description, currentStep, totalSteps and completed. */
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

  /** @returns {object} The current scenario reloaded at step 0 with a fresh history. */
  restartScenario() {
    this.#requireScenario();
    return this.loadScenario(this.#scenario.id);
  }

  /** @returns {object} An empty snapshot; clears scenario, analyses and events, restarting IDs. */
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
