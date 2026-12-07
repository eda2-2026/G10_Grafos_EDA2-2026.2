import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  graphSize, bipartiteLayout, circularLayout, edgePath, selfLoopPath,
} from '../../ui/src/lib/graph-layout.js';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import { buildWaitForView } from '../../ui/src/lib/view-model.js';

const SIZE = { width: 640, height: 300, margin: 44 };

function assertInside(positions) {
  for (const { x, y } of positions.values()) {
    assert.ok(x >= SIZE.margin && x <= SIZE.width - SIZE.margin, `x=${x} outside`);
    assert.ok(y >= SIZE.margin && y <= SIZE.height - SIZE.margin, `y=${y} outside`);
  }
}

function minimumDistance(positions) {
  const points = [...positions.values()];
  let minimum = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      minimum = Math.min(minimum, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
    }
  }
  return minimum;
}

test('bipartiteLayout puts processes above resources, in order, inside the area', () => {
  const positions = bipartiteLayout(['P1', 'P2', 'P3'], ['R1', 'R2'], SIZE);

  assert.deepEqual([...positions.keys()], ['P1', 'P2', 'P3', 'R1', 'R2']);
  assert.ok(positions.get('P1').y < positions.get('R1').y);
  assert.ok(positions.get('P1').x < positions.get('P2').x);
  assert.ok(positions.get('P2').x < positions.get('P3').x);
  assert.equal(positions.get('P1').y, positions.get('P3').y);
  assertInside(positions);
  assert.ok(minimumDistance(positions) > 50);
});

test('bipartiteLayout centers a single vertex per row and handles empty rows', () => {
  const positions = bipartiteLayout(['P1'], [], SIZE);

  assert.deepEqual(positions.get('P1').x, SIZE.width / 2);
  assert.equal(positions.size, 1);
  assert.equal(bipartiteLayout([], [], SIZE).size, 0);
});

test('circularLayout starts at the top and keeps vertices apart', () => {
  const ids = Array.from({ length: 8 }, (_, index) => `P${index + 1}`);
  const positions = circularLayout(ids, SIZE);

  assert.equal(positions.size, 8);
  assert.equal(Math.round(positions.get('P1').x), SIZE.width / 2);
  assert.ok(positions.get('P1').y < SIZE.height / 2);
  assertInside(positions);
  assert.ok(minimumDistance(positions) > 45);
});

test('circularLayout puts a single vertex in the center', () => {
  assert.deepEqual(circularLayout(['P1'], SIZE).get('P1'), { x: 320, y: 150 });
});

test('Layouts are deterministic', () => {
  assert.deepEqual(
    [...circularLayout(['A', 'B', 'C'], SIZE)],
    [...circularLayout(['A', 'B', 'C'], SIZE)],
  );
  assert.deepEqual(
    [...bipartiteLayout(['A'], ['B'], SIZE)],
    [...bipartiteLayout(['A'], ['B'], SIZE)],
  );
});

test('edgePath trims straight arrows to the node borders', () => {
  assert.equal(edgePath({ x: 0, y: 0 }, { x: 100, y: 0 }, 20), 'M 20 0 L 80 0');
});

test('Curved opposite edges bend to different sides', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 200, y: 0 };
  const there = edgePath(a, b, 20, true);
  const back = edgePath(b, a, 20, true);
  const controlY = (path) => Number(path.split(' ')[5]);

  assert.match(there, /^M .* Q /);
  assert.ok(controlY(there) < 0);
  assert.ok(controlY(back) > 0);
});

test('edgePath degrades to a point for overlapping nodes', () => {
  assert.equal(edgePath({ x: 5, y: 5 }, { x: 10, y: 5 }, 20), 'M 5 5');
});

test('selfLoopPath draws a curve above the node', () => {
  const path = selfLoopPath({ x: 100, y: 100 }, 20);

  assert.match(path, /^M 88 84 C /);
  assert.ok(path.split(' ').map(Number).filter(Number.isFinite).some((value) => value < 50));
});

test('graphSize preserves the original area for empty, single-node and small graphs', () => {
  for (const count of [0, 1, 8]) {
    assert.deepEqual(graphSize('circular', count, 0, SIZE), SIZE);
    assert.deepEqual(graphSize('bipartite', count, count, SIZE), SIZE);
  }
});

for (const count of [15, 30, 60]) {
  test(`Circular drawing for ${count} processes keeps nodes apart and all cycle arrows visible`, () => {
    const ids = Array.from({ length: count }, (_, index) => `P${index + 1}`);
    const size = graphSize('circular', count, 0, SIZE);
    const positions = circularLayout(ids, size);

    assert.ok(minimumDistance(positions) >= 64 - 1e-8);
    for (const [index, id] of ids.entries()) {
      const path = edgePath(positions.get(id), positions.get(ids[(index + 1) % count]), 23);
      assert.match(path, / L /);
      assert.doesNotMatch(path, /NaN|Infinity/);
    }
    for (const { x, y } of positions.values()) {
      assert.ok(x >= size.margin && x <= size.width - size.margin);
      assert.ok(y >= size.margin && y <= size.height - size.margin);
    }
  });
}

test('A real 15-process deadlock retains every edge in the expanded wait-for drawing', () => {
  const engine = new SimulationEngine();
  const ids = Array.from({ length: 15 }, (_, index) => `P${index + 1}`);
  for (const [index, id] of ids.entries()) {
    engine.createProcess({ id, name: id });
    engine.createResource({ id: `R${index + 1}`, name: `R${index + 1}` });
    engine.requestResource(id, `R${index + 1}`);
  }
  for (const [index, id] of ids.entries()) {
    engine.requestResource(id, `R${(index + 1) % ids.length + 1}`);
  }
  const snapshot = engine.getSnapshot();
  const view = buildWaitForView(snapshot);
  const size = graphSize('circular', view.nodes.length, 0, SIZE);
  const positions = circularLayout(view.nodes.map(node => node.id), size);

  assert.equal(snapshot.deadlocks.length, 1);
  assert.equal(view.edges.length, 15);
  for (const edge of view.edges) {
    assert.equal(edge.inCycle, true);
    assert.match(edgePath(positions.get(edge.source), positions.get(edge.target), 23, edge.curved), / [LQ] /);
  }
});

for (const [processCount, resourceCount] of [[15, 2], [2, 30]]) {
  test(`Bipartite drawing expands for ${processCount} processes and ${resourceCount} resources`, () => {
    const processes = Array.from({ length: processCount }, (_, index) => `P${index + 1}`);
    const resources = Array.from({ length: resourceCount }, (_, index) => `R${index + 1}`);
    const size = graphSize('bipartite', processCount, resourceCount, SIZE);
    const positions = bipartiteLayout(processes, resources, size);

    assert.ok(size.width > SIZE.width);
    assert.equal(size.height, SIZE.height);
    assert.ok(minimumDistance(positions) >= 64 - 1e-8);
    assert.match(edgePath(positions.get(processes[0]), positions.get(resources[0]), 23), / L /);
  });
}
