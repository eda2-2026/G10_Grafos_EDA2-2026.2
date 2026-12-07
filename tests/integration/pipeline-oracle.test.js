import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectDeadlocks } from '../../src/deadlock/deadlock-detector.js';
import { analyzeImpact } from '../../src/deadlock/impact-analysis.js';
import { buildManager, randomSystemOperations } from '../../bench/generators.js';
import { assertManagerInvariants, assertMatchesOracle, oracleAnalysis } from '../support/oracle.js';

const SIZES = [
  { processes: 12, resources: 10, requestRate: 0.9 },
  { processes: 20, resources: 16, requestRate: 0.9 },
  { processes: 30, resources: 24, requestRate: 0.9 },
];
const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);

const systemFor = (seed) => buildManager(randomSystemOperations(seed, SIZES[seed % SIZES.length]));

test('Detection and impact analysis agree with a naive oracle on 200 random systems', () => {
  const coverage = { deadlocks: 0, multiple: 0, dependents: 0, waiting: 0 };

  for (const seed of SEEDS) {
    const manager = systemFor(seed);
    const report = detectDeadlocks(manager);
    const impact = analyzeImpact(manager, report);

    assertManagerInvariants(manager);
    assertMatchesOracle(manager, report, impact);

    coverage.deadlocks += report.hasDeadlock ? 1 : 0;
    coverage.multiple += report.deadlocks.length > 1 ? 1 : 0;
    coverage.dependents += impact.indirectlyBlocked.length > 0 ? 1 : 0;
    coverage.waiting += [...impact.classification.values()].includes('WAITING') ? 1 : 0;
  }

  // As sementes precisam exercitar todos os casos, não só sistemas sem espera.
  assert.ok(coverage.deadlocks >= 90, `only ${coverage.deadlocks} systems with deadlocks`);
  assert.ok(coverage.multiple >= 8, `only ${coverage.multiple} systems with several deadlocks`);
  assert.ok(coverage.dependents >= 80, `only ${coverage.dependents} systems with dependents`);
  assert.ok(coverage.waiting >= 120, `only ${coverage.waiting} systems with plain waiting`);
});

test('The oracle itself recognizes a ring, a dependent and a plain wait', () => {
  const manager = buildManager([
    ...['A', 'B', 'C', 'D', 'E'].map((id) => ({ type: 'createProcess', options: { id, name: id } })),
    ...['R1', 'R2', 'R3', 'R4'].map((id) => ({ type: 'createResource', options: { id, name: id } })),
    { type: 'requestResource', processId: 'A', resourceId: 'R1' },
    { type: 'requestResource', processId: 'B', resourceId: 'R2' },
    { type: 'requestResource', processId: 'C', resourceId: 'R3' },
    { type: 'requestResource', processId: 'E', resourceId: 'R4' },
    { type: 'requestResource', processId: 'A', resourceId: 'R2' },
    { type: 'requestResource', processId: 'B', resourceId: 'R1' },
    { type: 'requestResource', processId: 'C', resourceId: 'R1' },
    { type: 'requestResource', processId: 'D', resourceId: 'R4' },
  ]);
  const oracle = oracleAnalysis(manager);

  assert.deepEqual(Object.fromEntries(oracle.classification), {
    A: 'DEADLOCKED', B: 'DEADLOCKED', C: 'INDIRECTLY_BLOCKED', D: 'WAITING', E: 'ACTIVE',
  });
  assert.deepEqual(oracle.dependents.get('C'), { distance: 1, cycle: 'A,B' });
});
