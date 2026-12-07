import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import {
  buildAllocationView, buildMetrics, buildWaitForView, impactClassName, nextFreeId,
} from '../../ui/src/lib/view-model.js';

function runScenario(id) {
  const engine = new SimulationEngine();
  engine.loadScenario(id);
  return { engine, snapshot: engine.runAll() };
}

test('impactClassName maps impact classes to CSS classes', () => {
  assert.equal(impactClassName('DEADLOCKED'), 'impact-deadlocked');
  assert.equal(impactClassName('INDIRECTLY_BLOCKED'), 'impact-indirectly-blocked');
  assert.equal(impactClassName(undefined), 'impact-active');
});

test('Allocation view of a simple deadlock marks the RAG cycle', () => {
  const { snapshot } = runScenario('simple-deadlock');
  const view = buildAllocationView(snapshot);

  assert.deepEqual(view.nodes, [
    { id: 'P1', kind: 'process', label: 'P1', className: 'impact-deadlocked' },
    { id: 'P2', kind: 'process', label: 'P2', className: 'impact-deadlocked' },
    { id: 'R1', kind: 'resource', label: 'R1', className: 'resource' },
    { id: 'R2', kind: 'resource', label: 'R2', className: 'resource' },
  ]);
  assert.equal(view.edges.length, 4);
  assert.ok(view.edges.every(({ inCycle, curved }) => inCycle && !curved));
  assert.deepEqual(
    view.edges.map(({ source, target, kind }) => [source, target, kind]),
    [['P1', 'R2', 'request'], ['P2', 'R1', 'request'], ['R1', 'P1', 'allocation'], ['R2', 'P2', 'allocation']],
  );
});

test('Wait-for view of a simple deadlock curves the opposite edges', () => {
  const { snapshot } = runScenario('simple-deadlock');
  const view = buildWaitForView(snapshot);

  assert.deepEqual(view.edges, [
    { source: 'P1', target: 'P2', kind: 'wait', inCycle: true, curved: true },
    { source: 'P2', target: 'P1', kind: 'wait', inCycle: true, curved: true },
  ]);
});

test('Cascading block colors dependents and keeps their edges outside the cycle', () => {
  const { snapshot } = runScenario('cascading-block');
  const view = buildWaitForView(snapshot);

  assert.deepEqual(
    view.nodes.map(({ id, className }) => [id, className]),
    [
      ['P1', 'impact-deadlocked'],
      ['P2', 'impact-deadlocked'],
      ['P3', 'impact-indirectly-blocked'],
      ['P4', 'impact-indirectly-blocked'],
    ],
  );
  assert.deepEqual(
    view.edges.map(({ source, target, inCycle }) => [source, target, inCycle]),
    [['P1', 'P2', true], ['P2', 'P1', true], ['P3', 'P1', false], ['P4', 'P3', false]],
  );

  const allocation = buildAllocationView(snapshot);
  const outside = allocation.edges.filter(({ inCycle }) => !inCycle);
  assert.deepEqual(
    outside.map(({ source, target }) => [source, target]).sort(),
    [['P3', 'R1'], ['P4', 'R3'], ['R3', 'P3']],
  );
});

test('Temporary waiting is colored as waiting and active', () => {
  const { snapshot } = runScenario('temporary-wait');

  assert.deepEqual(
    buildWaitForView(snapshot).nodes.map(({ id, className }) => [id, className]),
    [['P1', 'impact-active'], ['P2', 'impact-waiting']],
  );
});

test('Views do not change the snapshot', () => {
  const { snapshot } = runScenario('cascading-block');
  const before = structuredClone(snapshot);

  buildAllocationView(snapshot);
  buildWaitForView(snapshot);
  buildMetrics(snapshot, []);

  assert.deepEqual(snapshot, before);
});

test('buildMetrics counts entities, edges and DFS metrics', () => {
  const { engine, snapshot } = runScenario('cascading-block');

  assert.deepEqual(buildMetrics(snapshot, engine.getHistory()), {
    processes: 4,
    liveProcesses: 4,
    blocked: 4,
    resources: 3,
    allocated: 3,
    allocationEdges: 7,
    waitForEdges: 4,
    deadlocks: 1,
    indirectlyBlocked: 2,
    visitedCount: 4,
    examinedEdges: 4,
    events: engine.getHistory().length,
  });
});

test('nextFreeId suggests the first unused identifier', () => {
  assert.equal(nextFreeId('P', []), 'P1');
  assert.equal(nextFreeId('P', ['P1', 'P2', 'R1']), 'P3');
  assert.equal(nextFreeId('R', ['P1', 'R2']), 'R1');
});
