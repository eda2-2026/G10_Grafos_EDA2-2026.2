import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';
import { analyzeImpact } from '../../src/deadlock/impact-analysis.js';
import {
  compareStrategies, resolveDeadlocks, ResolutionStrategy,
} from '../../src/deadlock/deadlock-resolver.js';
import { buildManager, randomSystemOperations } from '../../bench/generators.js';
import { assertManagerInvariants, assertMatchesOracle } from '../support/oracle.js';

const AUTOMATIC = [
  ResolutionStrategy.LOWEST_PRIORITY,
  ResolutionStrategy.FEWEST_RESOURCES,
  ResolutionStrategy.MOST_RECENT,
];
const SIZES = [
  { processes: 12, resources: 10, requestRate: 0.9 },
  { processes: 20, resources: 16, requestRate: 0.9 },
  { processes: 30, resources: 24, requestRate: 0.9 },
];
const SEEDS = Array.from({ length: 120 }, (_, index) => index + 1);
const operationsFor = (seed) => randomSystemOperations(seed, SIZES[seed % SIZES.length]);

function systemState(manager) {
  return {
    processes: manager.getProcesses(),
    edges: manager.getAllocationGraph().getEdges(),
    queues: manager.getResources().map(({ id }) => manager.getWaitQueue(id)),
  };
}

for (const strategy of AUTOMATIC) {
  test(`${strategy} always ends without deadlocks and keeps the manager consistent`, () => {
    for (const seed of SEEDS) {
      const manager = buildManager(operationsFor(seed));
      const before = detectDeadlocks(manager);
      const participants = new Set(before.deadlockedProcesses);
      const result = resolveDeadlocks(manager, { strategy });

      assert.equal(result.after.hasDeadlock, false, `seed ${seed}`);
      assert.equal(detectDeadlocks(manager).hasDeadlock, false);
      assert.equal(result.terminated.length === 0, !before.hasDeadlock);
      assert.ok(result.terminated.length <= before.deadlockedProcesses.length);
      assert.ok(result.terminated.length >= before.deadlocks.length);

      for (const victim of result.terminated) {
        assert.ok(participants.has(victim), `seed ${seed}: ${victim} was not deadlocked`);
        assert.equal(manager.getProcess(victim).state, 'TERMINATED');
      }

      assertManagerInvariants(manager);
      assertMatchesOracle(manager, detectDeadlocks(manager), analyzeImpact(manager));
    }
  });
}

test('compareStrategies matches isolated runs and never touches the source system', () => {
  for (const seed of SEEDS.slice(0, 60)) {
    const operations = operationsFor(seed);
    const source = buildManager(operations);
    const before = systemState(source);
    const comparison = compareStrategies(() => buildManager(operations));

    assert.deepEqual(systemState(source), before);
    assert.deepEqual(comparison.map(({ strategy }) => strategy), AUTOMATIC);

    for (const row of comparison) {
      const isolated = buildManager(operations);
      const { terminated, steps } = resolveDeadlocks(isolated, { strategy: row.strategy });

      assert.deepEqual(row.terminated, terminated);
      assert.equal(row.terminatedCount, terminated.length);
      assert.equal(
        row.priorityLost,
        terminated.reduce((sum, id) => sum + isolated.getProcess(id).priority, 0),
      );
      assert.equal(row.resourcesReleased, steps.reduce((sum, step) => sum + step.released.length, 0));
    }
  }
});

test('MANUAL resolution removes exactly the chosen deadlock', () => {
  let checked = 0;

  for (const seed of SEEDS) {
    const manager = buildManager(operationsFor(seed));
    const before = detectDeadlocks(manager);

    if (before.deadlocks.length === 0) {
      continue;
    }

    const target = before.deadlocks[before.deadlocks.length - 1];
    const others = before.deadlocks.slice(0, -1).map(({ processes }) => [...processes].sort().join());
    const result = resolveDeadlocks(manager, {
      strategy: ResolutionStrategy.MANUAL, processId: target.processes[0],
    });
    const remaining = result.after.deadlocks.map(({ processes }) => [...processes].sort().join());

    assert.deepEqual(result.terminated, [target.processes[0]]);
    assert.deepEqual(remaining.sort(), others.sort(), `seed ${seed}`);
    assertManagerInvariants(manager);
    checked += 1;
  }

  assert.ok(checked >= 40, `only ${checked} systems checked`);
});
