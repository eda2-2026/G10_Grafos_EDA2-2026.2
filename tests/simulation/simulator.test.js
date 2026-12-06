import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import { EventType } from '../../src/simulation/event-log.js';
import { ResolutionStrategy } from '../../src/deadlock/deadlock-resolver.js';
import { ResourceManager } from '../../src/managers/resource-manager.js';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';
import { analyzeImpact } from '../../src/deadlock/impact-analysis.js';

function createPair() {
  const engine = new SimulationEngine();
  engine.createProcess({ id: 'P1', name: 'First' });
  engine.createProcess({ id: 'P2', name: 'Second' });
  engine.createResource({ id: 'R1', name: 'First resource' });
  return engine;
}

function loadAndRun(id) {
  const engine = new SimulationEngine();
  engine.loadScenario(id);
  engine.runAll();
  return engine;
}

test('SimulationEngine starts with an empty JSON-compatible snapshot and event history', () => {
  const engine = new SimulationEngine();

  assert.deepEqual(engine.getSnapshot(), {
    processes: [], resources: [], ownership: [], requests: [], waitQueues: [],
    allocationGraph: { vertices: [], edges: [] },
    hasDeadlock: false, deadlocks: [], deadlockedProcesses: [],
    waitForGraph: { vertices: [], edges: [] },
    metrics: { visitedCount: 0, examinedEdges: 0 },
    indirectlyBlocked: [], waitingProcesses: [], classification: [], impactByDeadlock: [],
    scenario: null,
  });
  assert.deepEqual(engine.getHistory(), []);
});

test('SimulationEngine creates validated entities and returns detached snapshots', () => {
  const engine = new SimulationEngine();
  const process = engine.createProcess({ id: 'P1', name: 'First' });
  const resource = engine.createResource({ id: 'R1', name: 'Lock' });
  process.state = 'TERMINATED';
  resource.capacity = 99;

  assert.deepEqual(engine.getSnapshot().processes, [{
    id: 'P1', name: 'First', priority: 5, state: 'ACTIVE',
  }]);
  assert.deepEqual(engine.getSnapshot().resources, [{
    id: 'R1', name: 'Lock', type: 'generic', capacity: 1,
  }]);
  assert.deepEqual(engine.getHistory().map(event => event.type), [
    EventType.PROCESS_CREATED, EventType.RESOURCE_CREATED,
  ]);
});

test('SimulationEngine delegates allocation and waiting to the manager contract', () => {
  const engine = createPair();

  assert.deepEqual(engine.requestResource('P1', 'R1'), {
    status: 'GRANTED', resourceId: 'R1', ownerId: 'P1',
  });
  assert.deepEqual(engine.requestResource('P2', 'R1'), {
    status: 'WAITING', resourceId: 'R1', ownerId: 'P1',
  });
  const snapshot = engine.getSnapshot();
  assert.deepEqual(snapshot.ownership, [{ resourceId: 'R1', processId: 'P1' }]);
  assert.deepEqual(snapshot.requests, [{ processId: 'P2', resourceId: 'R1' }]);
  assert.deepEqual(snapshot.waitQueues, [{ resourceId: 'R1', processIds: ['P2'] }]);
  assert.deepEqual(snapshot.allocationGraph.edges, [['P2', 'R1'], ['R1', 'P1']]);
  assert.deepEqual(snapshot.waitForGraph.edges, [['P2', 'P1']]);
  assert.deepEqual(snapshot.waitingProcesses, ['P2']);
  assert.equal(snapshot.hasDeadlock, false);
});

test('SimulationEngine release grants FIFO ownership and logs allocation and unblocking', () => {
  const engine = createPair();
  engine.createProcess({ id: 'P3', name: 'Third' });
  engine.requestResource('P1', 'R1');
  engine.requestResource('P2', 'R1');
  engine.requestResource('P3', 'R1');

  assert.deepEqual(engine.releaseResource('P1', 'R1'), { resourceId: 'R1', grantedTo: 'P2' });
  const snapshot = engine.getSnapshot();
  assert.deepEqual(snapshot.ownership, [{ resourceId: 'R1', processId: 'P2' }]);
  assert.deepEqual(snapshot.waitQueues[0].processIds, ['P3']);
  assert.equal(snapshot.processes[1].state, 'ACTIVE');
  assert.equal(snapshot.processes[2].state, 'BLOCKED');
  assert.deepEqual(engine.getHistory().slice(-3).map(event => event.type), [
    EventType.RESOURCE_RELEASED, EventType.RESOURCE_ALLOCATED, EventType.PROCESS_UNBLOCKED,
  ]);
});

test('SimulationEngine completion releases resources and preserves finished process history', () => {
  const engine = createPair();
  engine.requestResource('P1', 'R1');
  engine.requestResource('P2', 'R1');

  assert.deepEqual(engine.completeProcess('P1'), {
    processId: 'P1', released: ['R1'], grants: [{ resourceId: 'R1', processId: 'P2' }],
  });
  const snapshot = engine.getSnapshot();
  assert.equal(snapshot.processes[0].state, 'COMPLETED');
  assert.equal(snapshot.processes[1].state, 'ACTIVE');
  assert.equal(snapshot.allocationGraph.vertices.includes('P1'), false);
  assert.deepEqual(snapshot.requests, []);
  assert.ok(engine.getHistory().some(event => event.type === EventType.PROCESS_COMPLETED));
});

test('SimulationEngine termination removes a blocked waiter from its queue', () => {
  const engine = createPair();
  engine.requestResource('P1', 'R1');
  engine.requestResource('P2', 'R1');
  engine.terminateProcess('P2');

  assert.equal(engine.getSnapshot().processes[1].state, 'TERMINATED');
  assert.deepEqual(engine.getSnapshot().waitQueues[0].processIds, []);
  assert.deepEqual(engine.getSnapshot().ownership, [{ resourceId: 'R1', processId: 'P1' }]);
  assert.deepEqual(engine.getSnapshot().requests, []);
});

test('SimulationEngine detection and impact match existing modules on the same operations', () => {
  const engine = new SimulationEngine();
  const manager = new ResourceManager();
  for (const id of ['P1', 'P2', 'P3']) {
    const options = { id, name: id };
    engine.createProcess(options);
    manager.addProcess(options);
  }
  for (const id of ['R1', 'R2']) {
    const options = { id, name: id };
    engine.createResource(options);
    manager.addResource(options);
  }
  for (const [processId, resourceId] of [
    ['P1', 'R1'], ['P2', 'R2'], ['P1', 'R2'], ['P2', 'R1'], ['P3', 'R1'],
  ]) {
    engine.requestResource(processId, resourceId);
    manager.requestResource(processId, resourceId);
  }
  const report = detectDeadlocks(manager);
  const impact = analyzeImpact(manager, report);

  assert.deepEqual(engine.detectDeadlocks(), {
    ...report,
    waitForGraph: { vertices: report.waitForGraph.getVertices(), edges: report.waitForGraph.getEdges() },
  });
  assert.deepEqual(engine.analyzeImpact(), {
    classification: [...impact.classification].map(([processId, classification]) => ({ processId, classification })),
    indirectlyBlocked: impact.indirectlyBlocked,
    byDeadlock: impact.byDeadlock,
  });
});

test('SimulationEngine retains detected deadlocks until explicit resolution', () => {
  const engine = loadAndRun('simple-deadlock');

  assert.equal(engine.detectDeadlocks().hasDeadlock, true);
  assert.deepEqual(engine.getSnapshot().processes.map(item => item.state), ['BLOCKED', 'BLOCKED']);
  assert.equal(engine.getHistory().some(event => event.type === EventType.PROCESS_TERMINATED), false);
});

test('SimulationEngine reports cascading wait chains and distances', () => {
  const engine = loadAndRun('cascading-block');

  assert.deepEqual(engine.analyzeImpact().indirectlyBlocked, [
    { processId: 'P3', deadlockIndex: 0, distance: 1, waitChain: ['P3', 'P1'] },
    { processId: 'P4', deadlockIndex: 0, distance: 2, waitChain: ['P4', 'P3', 'P1'] },
  ]);
});

for (const [strategy, victim] of [
  [ResolutionStrategy.LOWEST_PRIORITY, 'P1'],
  [ResolutionStrategy.FEWEST_RESOURCES, 'P2'],
  [ResolutionStrategy.MOST_RECENT, 'P3'],
]) {
  test(`SimulationEngine explicitly resolves using ${strategy}`, () => {
    const engine = loadAndRun('strategy-comparison');
    const result = engine.resolveDeadlocks({ strategy });

    assert.deepEqual(result.terminated, [victim]);
    assert.equal(result.before.hasDeadlock, true);
    assert.equal(result.after.hasDeadlock, false);
    assert.equal(engine.detectDeadlocks().hasDeadlock, false);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
    assert.equal(engine.getSnapshot().processes.find(item => item.id === victim).state, 'TERMINATED');
    assert.equal(engine.getHistory().filter(event => event.type === EventType.DEADLOCK_RESOLVED).length, 1);
  });
}

test('SimulationEngine manual resolution changes only the selected independent deadlock', () => {
  const engine = loadAndRun('multiple-deadlocks');
  const result = engine.resolveDeadlocks({ strategy: ResolutionStrategy.MANUAL, processId: 'P1' });

  assert.deepEqual(result.terminated, ['P1']);
  assert.deepEqual(engine.detectDeadlocks().deadlockedProcesses, ['P3', 'P4']);
  assert.equal(engine.getHistory().filter(event => event.type === EventType.DEADLOCK_RESOLVED).length, 1);
});

test('SimulationEngine comparison preserves the system and isolates returned metrics', () => {
  const engine = loadAndRun('strategy-comparison');
  engine.createProcess({ id: 'finished', name: 'Finished' });
  engine.completeProcess('finished');
  const before = engine.getSnapshot();
  const eventCount = engine.getHistory().length;
  const result = engine.compareStrategies();

  assert.deepEqual(engine.getSnapshot(), before);
  assert.equal(engine.getHistory().length, eventCount + 1);
  assert.deepEqual(result.map(item => item.terminated), [['P1'], ['P2'], ['P3']]);
  result[0].terminated.push('changed');
  assert.deepEqual(engine.getHistory().at(-1).data.results[0].terminated, ['P1']);
});

test('SimulationEngine comparison without deadlocks has zero costs and does not replay history', () => {
  const engine = createPair();
  engine.requestResource('P1', 'R1');
  engine.requestResource('P2', 'R1');
  engine.releaseResource('P1', 'R1');
  engine.completeProcess('P1');
  const before = engine.getSnapshot();

  for (const item of engine.compareStrategies()) {
    assert.equal(item.terminatedCount, 0);
    assert.equal(item.priorityLost, 0);
    assert.equal(item.resourcesReleased, 0);
  }
  assert.deepEqual(engine.getSnapshot(), before);
});

test('SimulationEngine comparison copies cascade requests and FIFO queues without changing them', () => {
  const engine = loadAndRun('cascading-block');
  engine.createProcess({ id: 'old', name: 'Finished process' });
  engine.terminateProcess('old');
  const before = engine.getSnapshot();
  assert.deepEqual(before.waitQueues, [
    { resourceId: 'R1', processIds: ['P2', 'P3'] },
    { resourceId: 'R2', processIds: ['P1'] },
    { resourceId: 'R3', processIds: ['P4'] },
  ]);

  const results = engine.compareStrategies();

  assert.deepEqual(results.map(item => item.terminated), [['P2'], ['P2'], ['P2']]);
  assert.deepEqual(results.map(item => item.resourcesReleased), [1, 1, 1]);
  assert.deepEqual(engine.getSnapshot(), before);
  assert.deepEqual(engine.analyzeImpact().indirectlyBlocked.map(item => item.processId), ['P3', 'P4']);
});

test('SimulationEngine does not duplicate deadlock notifications on queries or unrelated mutations', () => {
  const engine = loadAndRun('simple-deadlock');
  const before = engine.getHistory();
  for (let index = 0; index < 3; index += 1) {
    engine.detectDeadlocks();
    engine.analyzeImpact();
    engine.getSnapshot();
    engine.getAllocationGraph();
    engine.getWaitForGraph();
    engine.getScenarioStatus();
    engine.listScenarios();
  }
  assert.deepEqual(engine.getHistory(), before);
  engine.createProcess({ id: 'unrelated', name: 'Unrelated' });
  engine.createResource({ id: 'unused', name: 'Unused' });

  assert.equal(engine.getHistory().filter(event => event.type === EventType.DEADLOCK_DETECTED).length, 1);
  assert.equal(engine.detectDeadlocks().hasDeadlock, true);
});

test('SimulationEngine termination also records disappearance of a deadlock exactly once', () => {
  const engine = loadAndRun('simple-deadlock');
  engine.terminateProcess('P1');
  engine.createResource({ id: 'R3', name: 'Third' });

  assert.equal(engine.getHistory().filter(event => event.type === EventType.DEADLOCK_RESOLVED).length, 1);
  assert.equal(engine.detectDeadlocks().hasDeadlock, false);
});

test('SimulationEngine resolution without deadlocks does not emit a false resolved notification', () => {
  const engine = createPair();
  const before = engine.getSnapshot();
  const result = engine.resolveDeadlocks({ strategy: ResolutionStrategy.MOST_RECENT });

  assert.equal(result.rounds, 0);
  assert.deepEqual(engine.getSnapshot(), before);
  assert.equal(engine.getHistory().at(-1).type, EventType.RESOLUTION_EXECUTED);
  assert.equal(engine.getHistory().some(event => event.type === EventType.DEADLOCK_RESOLVED), false);
});

test('SimulationEngine rejects invalid mutations without state changes or success events', () => {
  const engine = createPair();
  engine.requestResource('P1', 'R1');
  engine.requestResource('P2', 'R1');
  const before = engine.getSnapshot();
  const events = engine.getHistory();
  const invalid = [
    () => engine.createProcess({ id: 'P1', name: 'Duplicate' }),
    () => engine.createProcess({ id: 'P3', name: 'Invalid', priority: 11 }),
    () => engine.createResource({ id: 'P1', name: 'Duplicate' }),
    () => engine.createResource({ id: 'R2', name: ' ' }),
    () => engine.requestResource('missing', 'R1'),
    () => engine.requestResource('P1', 'missing'),
    () => engine.requestResource('P1', 'R1'),
    () => engine.requestResource('P2', 'R1'),
    () => engine.releaseResource('P2', 'R1'),
    () => engine.completeProcess('P2'),
    () => engine.terminateProcess('missing'),
    () => engine.resolveDeadlocks({ strategy: 'UNKNOWN' }),
    () => engine.resolveDeadlocks({ strategy: ResolutionStrategy.MANUAL, processId: 'P1' }),
  ];
  for (const operation of invalid) {
    assert.throws(operation);
    assert.deepEqual(engine.getSnapshot(), before);
    assert.deepEqual(engine.getHistory(), events);
  }
});

test('SimulationEngine rejects invalid manual victims without destroying an existing deadlock', () => {
  const engine = loadAndRun('simple-deadlock');
  const before = engine.getSnapshot();
  const events = engine.getHistory();
  for (const options of [undefined, { strategy: 'UNKNOWN' }, { strategy: 'MANUAL' }, { strategy: 'MANUAL', processId: 'missing' }]) {
    assert.throws(() => engine.resolveDeadlocks(options));
    assert.deepEqual(engine.getSnapshot(), before);
    assert.deepEqual(engine.getHistory(), events);
  }
});

test('SimulationEngine snapshots and graph/report queries expose no mutable internal references', () => {
  const engine = loadAndRun('cascading-block');
  const before = engine.getSnapshot();
  const snapshot = engine.getSnapshot();
  snapshot.processes[0].state = 'TERMINATED';
  snapshot.resources[0].capacity = 99;
  snapshot.ownership[0].processId = 'changed';
  snapshot.requests[0].resourceId = 'changed';
  snapshot.waitQueues[0].processIds.push('changed');
  snapshot.allocationGraph.edges[0][0] = 'changed';
  snapshot.waitForGraph.vertices.push('changed');
  snapshot.deadlocks[0].processes.push('changed');
  snapshot.deadlockedProcesses.length = 0;
  snapshot.indirectlyBlocked[0].waitChain.push('changed');
  snapshot.classification[0].classification = 'changed';
  snapshot.impactByDeadlock[0].affected.push('changed');
  snapshot.metrics.visitedCount = 999;
  snapshot.scenario.currentStep = 0;
  engine.getAllocationGraph().edges[0][0] = 'changed';
  engine.getWaitForGraph().edges[0][0] = 'changed';
  engine.detectDeadlocks().deadlocks[0].resources.push('changed');
  engine.analyzeImpact().indirectlyBlocked[0].waitChain.length = 0;
  engine.getHistory()[0].data.id = 'changed';

  assert.deepEqual(engine.getSnapshot(), before);
  assert.equal(engine.getHistory()[0].data.id, 'cascading-block');
});

test('SimulationEngine resets all state and history, allowing identifiers to be reused', () => {
  const engine = loadAndRun('cascading-block');
  const oldSnapshot = engine.getSnapshot();

  assert.deepEqual(engine.reset(), new SimulationEngine().getSnapshot());
  assert.deepEqual(engine.getHistory(), []);
  assert.equal(engine.getScenarioStatus(), null);
  assert.equal(oldSnapshot.hasDeadlock, true);
  engine.createProcess({ id: 'P1', name: 'Reused' });
  assert.equal(engine.getHistory()[0].id, 1);
  assert.equal(engine.getSnapshot().hasDeadlock, false);
});

test('SimulationEngine instances do not share state, history or scenario progress', () => {
  const first = loadAndRun('simple-deadlock');
  const second = new SimulationEngine();
  second.createProcess({ id: 'P1', name: 'Independent' });

  assert.equal(second.getHistory()[0].id, 1);
  assert.equal(second.getSnapshot().hasDeadlock, false);
  assert.equal(second.getScenarioStatus(), null);
  assert.equal(first.getSnapshot().hasDeadlock, true);
  second.reset();
  assert.equal(first.getSnapshot().processes.length, 2);
});
