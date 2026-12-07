import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResourceManager } from '../../src/managers/resource-manager.js';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';
import { analyzeImpact } from '../../src/deadlock/impact-analysis.js';
import {
  chooseVictim, compareStrategies, resolveDeadlocks, ResolutionStrategy,
} from '../../src/deadlock/deadlock-resolver.js';

const { MANUAL, LOWEST_PRIORITY, FEWEST_RESOURCES, MOST_RECENT } = ResolutionStrategy;

function createManager(processes, resources) {
  const manager = new ResourceManager();

  for (const process of processes) {
    const options = typeof process === 'string' ? { id: process } : process;
    manager.addProcess({ name: `Process ${options.id}`, ...options });
  }
  for (const id of resources) {
    manager.addResource({ id, name: `Resource ${id}` });
  }

  return manager;
}

/** Cada processo adquire seu próprio recurso e depois solicita o próximo. */
function createCircularWait(manager, processes, resources) {
  processes.forEach((processId, index) => manager.requestResource(processId, resources[index]));
  processes.forEach((processId, index) => {
    manager.requestResource(processId, resources[(index + 1) % resources.length]);
  });
  return manager;
}

/**
 * Deadlock entre três processos em que cada estratégia escolhe um participante diferente:
 * P1 tem a menor prioridade, P2 possui menos recursos e P3 é o mais recente.
 */
function createMixedScenario() {
  const manager = createManager([
    { id: 'P1', priority: 1 },
    { id: 'P2', priority: 5 },
    { id: 'P3', priority: 9 },
  ], ['R1', 'R2', 'R3', 'R4', 'R5']);
  manager.requestResource('P1', 'R4');
  manager.requestResource('P3', 'R5');
  return createCircularWait(manager, ['P1', 'P2', 'P3'], ['R1', 'R2', 'R3']);
}

test('ResolutionStrategy is frozen and has the expected values', () => {
  assert.deepEqual(Object.values(ResolutionStrategy), [
    'MANUAL', 'LOWEST_PRIORITY', 'FEWEST_RESOURCES', 'MOST_RECENT',
  ]);
  assert.equal(Object.isFrozen(ResolutionStrategy), true);
});

test('Each strategy chooses its own victim', () => {
  const manager = createMixedScenario();
  const [deadlock] = detectDeadlocks(manager).deadlocks;

  assert.equal(chooseVictim(manager, deadlock, LOWEST_PRIORITY), 'P1');
  assert.equal(chooseVictim(manager, deadlock, FEWEST_RESOURCES), 'P2');
  assert.equal(chooseVictim(manager, deadlock, MOST_RECENT), 'P3');
});

test('Ties go to the most recently created process', () => {
  const manager = createManager([
    { id: 'P1', priority: 2 },
    { id: 'P2', priority: 2 },
    { id: 'P3', priority: 7 },
  ], ['R1', 'R2', 'R3']);
  createCircularWait(manager, ['P1', 'P2', 'P3'], ['R1', 'R2', 'R3']);
  const [deadlock] = detectDeadlocks(manager).deadlocks;

  assert.equal(chooseVictim(manager, deadlock, LOWEST_PRIORITY), 'P2');
  assert.equal(chooseVictim(manager, deadlock, FEWEST_RESOURCES), 'P3');
});

test('chooseVictim rejects MANUAL and unknown strategies', () => {
  const manager = createMixedScenario();
  const [deadlock] = detectDeadlocks(manager).deadlocks;

  assert.throws(() => chooseVictim(manager, deadlock, MANUAL), TypeError);
  assert.throws(() => chooseVictim(manager, deadlock, 'RANDOM'), TypeError);
});

test('Automatic resolution terminates the victim and unblocks the waiter', () => {
  const manager = createCircularWait(
    createManager([{ id: 'P1', priority: 3 }, { id: 'P2', priority: 8 }], ['R1', 'R2']),
    ['P1', 'P2'],
    ['R1', 'R2'],
  );

  const result = resolveDeadlocks(manager, { strategy: LOWEST_PRIORITY });

  assert.equal(result.strategy, LOWEST_PRIORITY);
  assert.equal(result.rounds, 1);
  assert.deepEqual(result.terminated, ['P1']);
  assert.deepEqual(result.steps, [{
    round: 1,
    victim: 'P1',
    deadlockProcesses: ['P1', 'P2'],
    released: ['R1'],
    grants: [{ resourceId: 'R1', processId: 'P2' }],
  }]);
  assert.equal(result.before.hasDeadlock, true);
  assert.equal(result.after.hasDeadlock, false);
  assert.equal(manager.getProcess('P1').state, 'TERMINATED');
  assert.equal(manager.getProcess('P2').state, 'ACTIVE');
  assert.deepEqual(manager.getHeldResources('P2'), ['R1', 'R2']);
});

test('Independent deadlocks lose one victim each', () => {
  const manager = createManager(['P1', 'P2', 'P3', 'P4', 'P5'], ['R1', 'R2', 'R3', 'R4', 'R5']);
  createCircularWait(manager, ['P1', 'P2'], ['R1', 'R2']);
  createCircularWait(manager, ['P3', 'P4', 'P5'], ['R3', 'R4', 'R5']);

  const result = resolveDeadlocks(manager, { strategy: MOST_RECENT });

  assert.equal(result.rounds, 1);
  assert.deepEqual(result.terminated, ['P2', 'P5']);
  assert.equal(detectDeadlocks(manager).hasDeadlock, false);
});

test('Indirectly blocked processes are freed after resolution', () => {
  const manager = createManager(['P1', 'P2', 'P4'], ['R1', 'R2']);
  createCircularWait(manager, ['P1', 'P2'], ['R1', 'R2']);
  manager.requestResource('P4', 'R1');
  assert.deepEqual(analyzeImpact(manager).indirectlyBlocked.map(({ processId }) => processId), ['P4']);

  resolveDeadlocks(manager, { strategy: MOST_RECENT });
  const impact = analyzeImpact(manager);

  assert.deepEqual(impact.indirectlyBlocked, []);
  assert.deepEqual([...impact.classification], [['P1', 'ACTIVE'], ['P4', 'WAITING']]);
  manager.completeProcess('P1');
  assert.equal(manager.getProcess('P4').state, 'ACTIVE');
  assert.equal(manager.getOwner('R1'), 'P4');
});

test('MANUAL terminates only the chosen process', () => {
  const manager = createManager(['P1', 'P2', 'P3', 'P4'], ['R1', 'R2', 'R3', 'R4']);
  createCircularWait(manager, ['P1', 'P2'], ['R1', 'R2']);
  createCircularWait(manager, ['P3', 'P4'], ['R3', 'R4']);

  const result = resolveDeadlocks(manager, { strategy: MANUAL, processId: 'P1' });

  assert.equal(result.rounds, 1);
  assert.deepEqual(result.terminated, ['P1']);
  assert.deepEqual(result.after.deadlocks.map(({ processes }) => processes), [['P3', 'P4']]);
  assert.equal(manager.getProcess('P2').state, 'ACTIVE');
});

test('MANUAL rejects missing, unknown and non-deadlocked processes', () => {
  const manager = createManager(['P1', 'P2', 'P3'], ['R1', 'R2']);
  createCircularWait(manager, ['P1', 'P2'], ['R1', 'R2']);

  assert.throws(() => resolveDeadlocks(manager, { strategy: MANUAL }), /requires a processId/);
  assert.throws(
    () => resolveDeadlocks(manager, { strategy: MANUAL, processId: 'PX' }),
    /does not exist/,
  );
  assert.throws(
    () => resolveDeadlocks(manager, { strategy: MANUAL, processId: 'P3' }),
    /not in a deadlock/,
  );
  assert.deepEqual(manager.getProcesses().map(({ state }) => state), ['BLOCKED', 'BLOCKED', 'ACTIVE']);
});

test('resolveDeadlocks rejects invalid strategies without changes', () => {
  const manager = createCircularWait(createManager(['P1', 'P2'], ['R1', 'R2']), ['P1', 'P2'], ['R1', 'R2']);

  assert.throws(() => resolveDeadlocks(manager), TypeError);
  assert.throws(() => resolveDeadlocks(manager, { strategy: 'RANDOM' }), TypeError);
  assert.equal(detectDeadlocks(manager).hasDeadlock, true);
});

test('Resolution without deadlocks changes nothing', () => {
  const manager = createManager(['P1', 'P2'], ['R1']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');

  const result = resolveDeadlocks(manager, { strategy: LOWEST_PRIORITY });

  assert.equal(result.rounds, 0);
  assert.deepEqual(result.steps, []);
  assert.deepEqual(result.terminated, []);
  assert.deepEqual(manager.getProcesses().map(({ state }) => state), ['ACTIVE', 'BLOCKED']);
});

test('compareStrategies runs each strategy on an independent scenario', () => {
  let created = 0;
  const comparison = compareStrategies(() => {
    created += 1;
    return createMixedScenario();
  });

  assert.equal(created, 3);
  assert.deepEqual(comparison, [
    {
      strategy: LOWEST_PRIORITY,
      terminated: ['P1'],
      terminatedCount: 1,
      priorityLost: 1,
      resourcesReleased: 2,
    },
    {
      strategy: FEWEST_RESOURCES,
      terminated: ['P2'],
      terminatedCount: 1,
      priorityLost: 5,
      resourcesReleased: 1,
    },
    {
      strategy: MOST_RECENT,
      terminated: ['P3'],
      terminatedCount: 1,
      priorityLost: 9,
      resourcesReleased: 2,
    },
  ]);
});

test('compareStrategies rejects factories that do not build a manager', () => {
  assert.throws(() => compareStrategies(() => ({})), TypeError);
});

test('Stress: many deadlocks with dependents are fully resolved', () => {
  const manager = new ResourceManager();

  for (let group = 0; group < 50; group += 1) {
    const processes = [0, 1, 2].map((index) => `P${group}_${index}`);
    const resources = [0, 1, 2].map((index) => `R${group}_${index}`);

    for (const [index, id] of processes.entries()) {
      manager.addProcess({ id, name: id, priority: ((group + index) % 10) + 1 });
    }
    for (const id of resources) {
      manager.addResource({ id, name: id });
    }

    createCircularWait(manager, processes, resources);
    manager.addProcess({ id: `D${group}`, name: `D${group}` });
    manager.requestResource(`D${group}`, resources[0]);
  }

  assert.equal(detectDeadlocks(manager).deadlocks.length, 50);
  assert.equal(analyzeImpact(manager).indirectlyBlocked.length, 50);

  const result = resolveDeadlocks(manager, { strategy: LOWEST_PRIORITY });

  assert.equal(result.rounds, 1);
  assert.equal(result.terminated.length, 50);
  assert.equal(result.after.hasDeadlock, false);
  assert.deepEqual(analyzeImpact(manager).indirectlyBlocked, []);
});
