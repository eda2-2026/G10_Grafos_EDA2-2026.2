import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResourceManager } from '../../src/managers/resource-manager.js';
import { DirectedGraph } from '../../src/structures/directed-graph.js';
import { buildWaitForGraph, getLiveProcessIds } from '../../src/deadlock/wait-for-graph.js';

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

function waitForGraphOf(manager) {
  return buildWaitForGraph(manager.getAllocationGraph(), getLiveProcessIds(manager));
}

function assertOutDegreeAtMostOne(graph) {
  for (const vertex of graph.getVertices()) {
    assert.ok(graph.getNeighbors(vertex).length <= 1, `${vertex} waits for many processes`);
  }
}

test('Empty allocation graph yields an empty wait-for graph', () => {
  const graph = buildWaitForGraph(new DirectedGraph(), []);

  assert.equal(graph.vertexCount(), 0);
  assert.equal(graph.edgeCount(), 0);
});

test('Allocations alone create isolated process vertices without resources', () => {
  const manager = createManager(['P1', 'P2'], ['R1', 'R2']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');

  const graph = waitForGraphOf(manager);

  assert.deepEqual(graph.getVertices(), ['P1', 'P2']);
  assert.equal(graph.edgeCount(), 0);
});

test('A process waiting for a held resource waits for its owner', () => {
  const manager = createManager(['P1', 'P2'], ['R1']);
  manager.requestResource('P2', 'R1');
  manager.requestResource('P1', 'R1');

  assert.deepEqual(waitForGraphOf(manager).getEdges(), [['P1', 'P2']]);
});

test('Several waiters of one owner all point to it', () => {
  const manager = createManager(['P1', 'P2', 'P3', 'P4'], ['R1', 'R2']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P1', 'R2');
  manager.requestResource('P2', 'R1');
  manager.requestResource('P3', 'R2');
  manager.requestResource('P4', 'R1');

  const graph = waitForGraphOf(manager);

  assert.deepEqual(graph.getEdges(), [['P2', 'P1'], ['P3', 'P1'], ['P4', 'P1']]);
  assertOutDegreeAtMostOne(graph);
});

test('Two-process deadlock becomes a two-vertex cycle', () => {
  const manager = createManager(['P1', 'P2'], ['R1', 'R2']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');
  manager.requestResource('P1', 'R2');
  manager.requestResource('P2', 'R1');

  assert.deepEqual(waitForGraphOf(manager).getEdges(), [['P1', 'P2'], ['P2', 'P1']]);
});

test('Three-process deadlock becomes a three-vertex cycle', () => {
  const manager = createManager(['P1', 'P2', 'P3'], ['R1', 'R2', 'R3']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');
  manager.requestResource('P3', 'R3');
  manager.requestResource('P1', 'R2');
  manager.requestResource('P2', 'R3');
  manager.requestResource('P3', 'R1');

  assert.deepEqual(waitForGraphOf(manager).getEdges(), [
    ['P1', 'P2'], ['P2', 'P3'], ['P3', 'P1'],
  ]);
});

test('A dependent chain hangs from a deadlock', () => {
  const manager = createManager(['P1', 'P2', 'P4'], ['R1', 'R2']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');
  manager.requestResource('P1', 'R2');
  manager.requestResource('P2', 'R1');
  manager.requestResource('P4', 'R1');

  const graph = waitForGraphOf(manager);

  assert.deepEqual(graph.getEdges(), [['P1', 'P2'], ['P2', 'P1'], ['P4', 'P1']]);
  assertOutDegreeAtMostOne(graph);
});

test('Finished processes are left out of the wait-for graph', () => {
  const manager = createManager(['P1', 'P2', 'P3'], ['R1']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');
  manager.completeProcess('P3');
  manager.terminateProcess('P1');

  assert.deepEqual(getLiveProcessIds(manager), ['P2']);
  const graph = waitForGraphOf(manager);
  assert.deepEqual(graph.getVertices(), ['P2']);
  assert.equal(graph.edgeCount(), 0);
});

test('Unknown process identifiers are ignored and order is preserved', () => {
  const manager = createManager(['P1', 'P2'], ['R1']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');

  const graph = buildWaitForGraph(manager.getAllocationGraph(), ['P2', 'PX', 'P1']);

  assert.deepEqual(graph.getVertices(), ['P2', 'P1']);
  assert.deepEqual(graph.getEdges(), [['P2', 'P1']]);
});

test('Building the wait-for graph does not change the allocation graph', () => {
  const manager = createManager(['P1', 'P2'], ['R1']);
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');
  const allocationGraph = manager.getAllocationGraph();
  const edgesBefore = allocationGraph.getEdges();

  const graph = buildWaitForGraph(allocationGraph, ['P1', 'P2']);
  graph.removeEdge('P2', 'P1');

  assert.deepEqual(allocationGraph.getEdges(), edgesBefore);
  assert.equal(allocationGraph.vertexCount(), 3);
});

test('buildWaitForGraph rejects invalid arguments', () => {
  assert.throws(() => buildWaitForGraph({}, []), TypeError);
  assert.throws(() => buildWaitForGraph(new DirectedGraph(), null), TypeError);
  assert.throws(() => buildWaitForGraph(new DirectedGraph(), 5), TypeError);
  assert.throws(() => buildWaitForGraph(new DirectedGraph(), ['']), TypeError);
});
