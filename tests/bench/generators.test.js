import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';
import { analyzeImpact } from '../../src/deadlock/impact-analysis.js';
import {
  buildManager, cascadeOperations, createRandom, fanOperations, pairsOperations, randomGraph,
  randomSystemOperations, ringOperations,
} from '../../bench/generators.js';

test('createRandom is deterministic per seed and stays in [0, 1)', () => {
  const a = createRandom(42);
  const b = createRandom(42);
  const c = createRandom(43);
  const first = Array.from({ length: 100 }, () => a());

  assert.deepEqual(first, Array.from({ length: 100 }, () => b()));
  assert.notDeepEqual(first, Array.from({ length: 100 }, () => c()));
  assert.ok(first.every((value) => value >= 0 && value < 1));
});

test('randomGraph has the requested vertices and at most the requested edges', () => {
  const graph = randomGraph(500, 3, 7);

  assert.equal(graph.vertexCount(), 500);
  assert.ok(graph.edgeCount() <= 1500);
  assert.ok(graph.edgeCount() > 1400);
  assert.deepEqual(randomGraph(50, 3, 7).getEdges(), randomGraph(50, 3, 7).getEdges());
});

test('ringOperations builds a single deadlock containing every process', () => {
  const report = detectDeadlocks(buildManager(ringOperations(50)));

  assert.equal(report.deadlocks.length, 1);
  assert.equal(report.deadlocks[0].processes.length, 50);
  assert.equal(ringOperations(50).length, 200);
});

test('pairsOperations builds k independent two-process deadlocks', () => {
  const report = detectDeadlocks(buildManager(pairsOperations(30)));

  assert.equal(report.deadlocks.length, 30);
  assert.ok(report.deadlocks.every(({ processes }) => processes.length === 2));
  assert.equal(pairsOperations(30).length, 240);
});

test('cascadeOperations hangs Di at distance i from one deadlock', () => {
  const manager = buildManager(cascadeOperations(40));
  const impact = analyzeImpact(manager);

  assert.deepEqual(detectDeadlocks(manager).deadlockedProcesses, ['C1', 'C2']);
  assert.deepEqual(
    impact.indirectlyBlocked.map(({ processId, distance }) => [processId, distance]),
    Array.from({ length: 40 }, (_, index) => [`D${index + 1}`, index + 1]),
  );
});

test('fanOperations puts n dependents at distance 1 from one deadlock', () => {
  const manager = buildManager(fanOperations(30));
  const impact = analyzeImpact(manager);

  assert.equal(detectDeadlocks(manager).deadlocks.length, 1);
  assert.equal(impact.indirectlyBlocked.length, 30);
  assert.ok(impact.indirectlyBlocked.every(({ distance }) => distance === 1));
  assert.equal(fanOperations(30).length, 68);
});

test('randomSystemOperations is deterministic and replays without errors', () => {
  const operations = randomSystemOperations(9, { processes: 20, resources: 16 });

  assert.deepEqual(operations, randomSystemOperations(9, { processes: 20, resources: 16 }));
  assert.doesNotThrow(() => buildManager(operations));
  assert.notDeepEqual(operations, randomSystemOperations(10, { processes: 20, resources: 16 }));
});
