import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResourceManager } from '../../src/managers/resource-manager.js';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';
import { analyzeImpact, ImpactClass } from '../../src/deadlock/impact-analysis.js';

function createManager(processes, resources) {
  const manager = new ResourceManager();

  for (const id of processes) {
    manager.addProcess({ id, name: `Process ${id}` });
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
}

/** P4 adquire R4 e depois aguarda R1, que pertence ao deadlock P1 <-> P2. */
function createDocumentExample() {
  const manager = createManager(['P1', 'P2', 'P4'], ['R1', 'R2', 'R4']);
  createCircularWait(manager, ['P1', 'P2'], ['R1', 'R2']);
  manager.requestResource('P4', 'R4');
  manager.requestResource('P4', 'R1');
  return manager;
}

test('ImpactClass is frozen and has the expected values', () => {
  assert.deepEqual(Object.values(ImpactClass), [
    'DEADLOCKED', 'INDIRECTLY_BLOCKED', 'WAITING', 'ACTIVE',
  ]);
  assert.equal(Object.isFrozen(ImpactClass), true);
});

test('Document example: P4 is indirectly blocked by the P1 <-> P2 deadlock', () => {
  const impact = analyzeImpact(createDocumentExample());

  assert.deepEqual([...impact.classification], [
    ['P1', 'DEADLOCKED'], ['P2', 'DEADLOCKED'], ['P4', 'INDIRECTLY_BLOCKED'],
  ]);
  assert.deepEqual(impact.indirectlyBlocked, [
    { processId: 'P4', deadlockIndex: 0, distance: 1, waitChain: ['P4', 'P1'] },
  ]);
  assert.deepEqual(impact.byDeadlock, [
    { deadlockIndex: 0, processes: ['P1', 'P2'], affected: ['P4'] },
  ]);
});

test('Long chains report their distance to the deadlock', () => {
  const manager = createDocumentExample();
  manager.addProcess({ id: 'P5', name: 'P5' });
  manager.addProcess({ id: 'P6', name: 'P6' });
  manager.addResource({ id: 'R5', name: 'R5' });
  manager.requestResource('P5', 'R5');
  manager.requestResource('P5', 'R4');
  manager.requestResource('P6', 'R5');

  const impact = analyzeImpact(manager);

  assert.deepEqual(impact.indirectlyBlocked, [
    { processId: 'P4', deadlockIndex: 0, distance: 1, waitChain: ['P4', 'P1'] },
    { processId: 'P5', deadlockIndex: 0, distance: 2, waitChain: ['P5', 'P4', 'P1'] },
    { processId: 'P6', deadlockIndex: 0, distance: 3, waitChain: ['P6', 'P5', 'P4', 'P1'] },
  ]);
});

test('Every dependent of a blocked process is affected', () => {
  const manager = createDocumentExample();

  for (const id of ['P5', 'P6', 'P7']) {
    manager.addProcess({ id, name: id });
    manager.requestResource(id, 'R4');
  }

  const impact = analyzeImpact(manager);

  assert.deepEqual(impact.byDeadlock[0].affected, ['P4', 'P5', 'P6', 'P7']);
  assert.deepEqual(
    impact.indirectlyBlocked.map(({ processId, distance }) => [processId, distance]),
    [['P4', 1], ['P5', 2], ['P6', 2], ['P7', 2]],
  );
});

test('Dependents are attributed to their own deadlock', () => {
  const manager = createManager(
    ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'],
    ['R1', 'R2', 'R3', 'R4'],
  );
  createCircularWait(manager, ['P1', 'P2'], ['R1', 'R2']);
  createCircularWait(manager, ['P3', 'P4'], ['R3', 'R4']);
  manager.requestResource('P5', 'R3');
  manager.requestResource('P6', 'R2');

  const impact = analyzeImpact(manager);

  assert.deepEqual(impact.byDeadlock, [
    { deadlockIndex: 0, processes: ['P1', 'P2'], affected: ['P6'] },
    { deadlockIndex: 1, processes: ['P3', 'P4'], affected: ['P5'] },
  ]);
  assert.deepEqual(impact.indirectlyBlocked, [
    { processId: 'P6', deadlockIndex: 0, distance: 1, waitChain: ['P6', 'P2'] },
    { processId: 'P5', deadlockIndex: 1, distance: 1, waitChain: ['P5', 'P3'] },
  ]);
});

test('Temporary waits are WAITING and free processes are ACTIVE', () => {
  const manager = createDocumentExample();
  manager.addProcess({ id: 'P8', name: 'P8' });
  manager.addProcess({ id: 'P9', name: 'P9' });
  manager.addResource({ id: 'R8', name: 'R8' });
  manager.requestResource('P8', 'R8');
  manager.requestResource('P9', 'R8');

  const { classification } = analyzeImpact(manager);

  assert.equal(classification.get('P8'), ImpactClass.ACTIVE);
  assert.equal(classification.get('P9'), ImpactClass.WAITING);
  assert.equal(classification.get('P4'), ImpactClass.INDIRECTLY_BLOCKED);
});

test('Without deadlocks nobody is affected', () => {
  const manager = createManager(['P1', 'P2'], ['R1']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');

  const impact = analyzeImpact(manager);

  assert.deepEqual([...impact.classification], [['P1', 'ACTIVE'], ['P2', 'WAITING']]);
  assert.deepEqual(impact.indirectlyBlocked, []);
  assert.deepEqual(impact.byDeadlock, []);
});

test('An explicit report gives the same result as the computed one', () => {
  const manager = createDocumentExample();
  const report = detectDeadlocks(manager);
  const edgesBefore = report.waitForGraph.getEdges();

  assert.deepEqual(analyzeImpact(manager, report), analyzeImpact(manager));
  assert.deepEqual(report.waitForGraph.getEdges(), edgesBefore);
});

test('Resolving the deadlock removes its impact', () => {
  const manager = createDocumentExample();
  manager.terminateProcess('P2');

  const impact = analyzeImpact(manager);

  assert.deepEqual([...impact.classification], [['P1', 'ACTIVE'], ['P4', 'WAITING']]);
  assert.deepEqual(impact.indirectlyBlocked, []);
});
