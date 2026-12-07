import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import { EventType } from '../../src/simulation/event-log.js';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';
import { analyzeImpact } from '../../src/deadlock/impact-analysis.js';
import { resolveDeadlocks, ResolutionStrategy } from '../../src/deadlock/deadlock-resolver.js';
import {
  buildManager, cascadeOperations, pairsOperations, ringOperations,
} from '../../bench/generators.js';
import { assertManagerInvariants, assertMatchesOracle } from '../support/oracle.js';

/**
 * O motor atualiza a análise após cada operação, então montar um cenário com n
 * operações custa O(n·(V+E)). Os cenários pelo motor usam ~200 processos; os de
 * 1 000 processos usam o gerenciador diretamente.
 */
function runOnEngine(operations) {
  const engine = new SimulationEngine();

  for (const operation of operations) {
    switch (operation.type) {
      case 'createProcess': engine.createProcess(operation.options); break;
      case 'createResource': engine.createResource(operation.options); break;
      case 'requestResource': engine.requestResource(operation.processId, operation.resourceId); break;
      default: throw new Error(`Unexpected operation ${operation.type}`);
    }
  }

  return engine;
}

const countEvents = (engine, type) => engine.getHistory().filter((event) => event.type === type).length;

test('Engine stress: a ring of 200 processes is one deadlock removed by one victim', () => {
  const engine = runOnEngine(ringOperations(200));
  const snapshot = engine.getSnapshot();

  assert.equal(snapshot.deadlocks.length, 1);
  assert.equal(snapshot.deadlocks[0].processes.length, 200);
  assert.equal(snapshot.deadlocks[0].allocationCycle.length, 401);
  assert.equal(countEvents(engine, EventType.DEADLOCK_DETECTED), 1);

  const result = engine.resolveDeadlocks({ strategy: ResolutionStrategy.LOWEST_PRIORITY });

  assert.equal(result.terminated.length, 1);
  assert.equal(engine.getSnapshot().hasDeadlock, false);
  assert.equal(countEvents(engine, EventType.PROCESS_TERMINATED), 1);
  assert.equal(countEvents(engine, EventType.DEADLOCK_RESOLVED), 1);
});

test('Engine stress: 100 independent deadlocks are detected and resolved in one round', () => {
  const engine = runOnEngine(pairsOperations(100));

  assert.equal(engine.getSnapshot().deadlocks.length, 100);
  assert.equal(countEvents(engine, EventType.DEADLOCK_DETECTED), 100);

  const result = engine.resolveDeadlocks({ strategy: ResolutionStrategy.FEWEST_RESOURCES });

  assert.equal(result.rounds, 1);
  assert.equal(result.terminated.length, 100);
  assert.equal(engine.getSnapshot().hasDeadlock, false);
  assert.equal(countEvents(engine, EventType.PROCESS_TERMINATED), 100);
  assert.equal(countEvents(engine, EventType.DEADLOCK_RESOLVED), 100);
});

test('Engine stress: a cascade of 200 dependents reports every distance', () => {
  const engine = runOnEngine(cascadeOperations(200));
  const snapshot = engine.getSnapshot();
  const distances = new Map(snapshot.indirectlyBlocked.map(({ processId, distance }) => [processId, distance]));

  assert.deepEqual(snapshot.deadlockedProcesses, ['C1', 'C2']);
  assert.equal(distances.size, 200);
  for (let i = 1; i <= 200; i += 1) {
    assert.equal(distances.get(`D${i}`), i);
  }

  const result = engine.resolveDeadlocks({ strategy: ResolutionStrategy.MOST_RECENT });
  const after = engine.getSnapshot();

  assert.deepEqual(result.terminated, ['C2']);
  assert.equal(after.hasDeadlock, false);
  assert.equal(after.indirectlyBlocked.length, 0);
  assert.equal(after.waitingProcesses.length, 200);
});

const LARGE = [
  ['ring of 1 000 processes', () => ringOperations(1000), { deadlocks: 1, dependents: 0 }],
  ['500 independent pairs', () => pairsOperations(500), { deadlocks: 500, dependents: 0 }],
  ['cascade of 1 000 dependents', () => cascadeOperations(1000), { deadlocks: 1, dependents: 1000 }],
];

for (const [name, operations, expected] of LARGE) {
  test(`Manager stress: ${name} matches the oracle and is fully resolved`, () => {
    const manager = buildManager(operations());
    const report = detectDeadlocks(manager);
    const impact = analyzeImpact(manager, report);

    assert.equal(report.deadlocks.length, expected.deadlocks);
    assert.equal(impact.indirectlyBlocked.length, expected.dependents);
    assertMatchesOracle(manager, report, impact);

    const result = resolveDeadlocks(manager, { strategy: ResolutionStrategy.LOWEST_PRIORITY });

    assert.equal(result.after.hasDeadlock, false);
    assert.equal(result.terminated.length, expected.deadlocks);
    assertManagerInvariants(manager);
  });
}
