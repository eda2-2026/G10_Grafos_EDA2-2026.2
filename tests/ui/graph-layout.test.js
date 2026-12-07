import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bipartiteLayout, circularLayout, edgePath, selfLoopPath,
} from '../../ui/src/lib/graph-layout.js';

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
