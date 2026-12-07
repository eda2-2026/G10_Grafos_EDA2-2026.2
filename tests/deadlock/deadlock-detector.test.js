import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResourceManager } from '../../src/managers/resource-manager.js';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';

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
function createCircularWait(processes, resources, manager = createManager(processes, resources)) {
  processes.forEach((processId, index) => manager.requestResource(processId, resources[index]));
  processes.forEach((processId, index) => {
    manager.requestResource(processId, resources[(index + 1) % resources.length]);
  });
  return manager;
}

test('Normal execution has no deadlock', () => {
  const manager = createManager(['P1', 'P2'], ['R1', 'R2']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');

  const report = detectDeadlocks(manager);

  assert.equal(report.hasDeadlock, false);
  assert.deepEqual(report.deadlocks, []);
  assert.deepEqual(report.deadlockedProcesses, []);
  assert.deepEqual(report.waitForGraph.getVertices(), ['P1', 'P2']);
  assert.deepEqual(report.metrics, { visitedCount: 2, examinedEdges: 0 });
});

test('Temporary waiting is not a deadlock', () => {
  const manager = createManager(['P1', 'P2', 'P3'], ['R1', 'R2']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');
  manager.requestResource('P2', 'R1');
  manager.requestResource('P3', 'R2');

  const report = detectDeadlocks(manager);

  assert.equal(report.hasDeadlock, false);
  assert.deepEqual(report.waitForGraph.getEdges(), [['P2', 'P1'], ['P3', 'P2']]);
});

test('Two-process deadlock reports processes, resources and the RAG cycle', () => {
  const manager = createCircularWait(['P1', 'P2'], ['R1', 'R2']);

  const report = detectDeadlocks(manager);

  assert.equal(report.hasDeadlock, true);
  assert.deepEqual(report.deadlocks, [{
    processes: ['P1', 'P2'],
    resources: ['R2', 'R1'],
    allocationCycle: ['P1', 'R2', 'P2', 'R1', 'P1'],
  }]);
  assert.deepEqual(report.deadlockedProcesses, ['P1', 'P2']);
  assert.deepEqual(report.metrics, { visitedCount: 2, examinedEdges: 2 });
});

test('Three-process deadlock is reported as one cycle', () => {
  const manager = createCircularWait(['P1', 'P2', 'P3'], ['R1', 'R2', 'R3']);

  assert.deepEqual(detectDeadlocks(manager).deadlocks, [{
    processes: ['P1', 'P2', 'P3'],
    resources: ['R2', 'R3', 'R1'],
    allocationCycle: ['P1', 'R2', 'P2', 'R3', 'P3', 'R1', 'P1'],
  }]);
});

test('Independent deadlocks are reported separately', () => {
  const manager = createManager(['P1', 'P2', 'P3', 'P4', 'P5'], ['R1', 'R2', 'R3', 'R4', 'R5']);
  createCircularWait(['P1', 'P2'], ['R1', 'R2'], manager);
  createCircularWait(['P3', 'P4', 'P5'], ['R3', 'R4', 'R5'], manager);

  const report = detectDeadlocks(manager);

  assert.deepEqual(report.deadlocks.map(({ processes }) => processes), [
    ['P1', 'P2'], ['P3', 'P4', 'P5'],
  ]);
  assert.deepEqual(report.deadlockedProcesses, ['P1', 'P2', 'P3', 'P4', 'P5']);
});

test('Processes that only depend on a deadlock are not part of it', () => {
  const manager = createManager(['P4', 'P1', 'P2'], ['R1', 'R2']);
  manager.requestResource('P4', 'R1');
  manager.releaseResource('P4', 'R1');
  createCircularWait(['P1', 'P2'], ['R1', 'R2'], manager);
  manager.requestResource('P4', 'R1');

  const report = detectDeadlocks(manager);

  assert.deepEqual(report.deadlocks.map(({ processes }) => processes), [['P1', 'P2']]);
  assert.deepEqual(report.deadlockedProcesses, ['P1', 'P2']);
  assert.equal(report.waitForGraph.hasEdge('P4', 'P1'), true);
});

test('deadlockedProcesses follows process creation order', () => {
  const manager = createManager(['P3', 'P1', 'P2'], ['R1', 'R2', 'R3']);
  createCircularWait(['P1', 'P2', 'P3'], ['R1', 'R2', 'R3'], manager);

  assert.deepEqual(detectDeadlocks(manager).deadlockedProcesses, ['P3', 'P1', 'P2']);
});

test('Terminating a deadlocked process removes the deadlock', () => {
  const manager = createCircularWait(['P1', 'P2'], ['R1', 'R2']);
  manager.terminateProcess('P2');

  const report = detectDeadlocks(manager);

  assert.equal(report.hasDeadlock, false);
  assert.deepEqual(report.waitForGraph.getVertices(), ['P1']);
});

test('detectDeadlocks does not change the manager', () => {
  const manager = createCircularWait(['P1', 'P2'], ['R1', 'R2']);
  const edgesBefore = manager.getAllocationGraph().getEdges();
  const report = detectDeadlocks(manager);

  report.waitForGraph.removeEdge('P1', 'P2');

  assert.deepEqual(manager.getAllocationGraph().getEdges(), edgesBefore);
  assert.deepEqual(manager.getProcesses().map(({ state }) => state), ['BLOCKED', 'BLOCKED']);
  assert.equal(detectDeadlocks(manager).hasDeadlock, true);
});
