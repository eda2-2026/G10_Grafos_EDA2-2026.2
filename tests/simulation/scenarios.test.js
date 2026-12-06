import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getScenario, listScenarios } from '../../src/simulation/scenarios.js';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import { EventType } from '../../src/simulation/event-log.js';

const expected = [
  { id: 'normal-execution', deadlocks: 0, directlyBlocked: [], indirectlyBlocked: [], waiting: [] },
  { id: 'temporary-wait', deadlocks: 0, directlyBlocked: [], indirectlyBlocked: [], waiting: ['P2'] },
  { id: 'simple-deadlock', deadlocks: 1, directlyBlocked: ['P1', 'P2'], indirectlyBlocked: [], waiting: [] },
  { id: 'complex-deadlock', deadlocks: 1, directlyBlocked: ['P1', 'P2', 'P3'], indirectlyBlocked: [], waiting: [] },
  { id: 'multiple-deadlocks', deadlocks: 2, directlyBlocked: ['P1', 'P2', 'P3', 'P4'], indirectlyBlocked: [], waiting: [] },
  { id: 'cascading-block', deadlocks: 1, directlyBlocked: ['P1', 'P2'], indirectlyBlocked: ['P3', 'P4'], waiting: [] },
  { id: 'recovery', deadlocks: 0, directlyBlocked: [], indirectlyBlocked: [], waiting: [] },
  { id: 'strategy-comparison', deadlocks: 1, directlyBlocked: ['P1', 'P2', 'P3'], indirectlyBlocked: [], waiting: [] },
];

test('Scenario catalog contains the eight planned scenarios with matching step counts', () => {
  const catalog = listScenarios();

  assert.deepEqual(catalog.map(item => item.id), expected.map(item => item.id));
  assert.equal(new Set(catalog.map(item => item.id)).size, 8);
  for (const item of catalog) {
    assert.ok(item.name.length > 0);
    assert.ok(item.description.length > 0);
    assert.equal(item.totalSteps, getScenario(item.id).operations.length);
    assert.ok(item.totalSteps > 0);
  }
});

test('Scenario definitions and catalog queries are independent of the internal registry', () => {
  const definition = getScenario('simple-deadlock');
  const catalog = listScenarios();
  definition.operations[0].options.id = 'changed';
  definition.operations.length = 0;
  catalog[0].id = 'changed';

  assert.equal(getScenario('simple-deadlock').operations[0].options.id, 'P1');
  assert.equal(listScenarios()[0].id, 'normal-execution');
});

test('Scenario lookup rejects invalid and nonexistent identifiers', () => {
  for (const id of ['', ' ', null, undefined, 1, {}, Symbol('scenario')]) {
    assert.throws(() => getScenario(id), TypeError);
  }
  assert.throws(() => getScenario('missing'), /does not exist/);
});

for (const scenario of expected) {
  test(`Scenario ${scenario.id} reaches its expected final state`, () => {
    const engine = new SimulationEngine();
    const loaded = engine.loadScenario(scenario.id);
    assert.equal(loaded.scenario.currentStep, 0);
    assert.deepEqual(loaded.processes, []);
    assert.deepEqual(engine.getHistory().map(event => event.type), [EventType.SCENARIO_LOADED]);

    const result = engine.runAll();

    assert.equal(result.deadlocks.length, scenario.deadlocks);
    assert.equal(result.hasDeadlock, scenario.deadlocks > 0);
    assert.deepEqual(result.deadlockedProcesses, scenario.directlyBlocked);
    assert.deepEqual(result.indirectlyBlocked.map(item => item.processId), scenario.indirectlyBlocked);
    assert.deepEqual(result.waitingProcesses, scenario.waiting);
    assert.equal(result.scenario.completed, true);
    assert.equal(result.scenario.currentStep, result.scenario.totalSteps);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
    assert.deepEqual(JSON.parse(JSON.stringify(engine.getHistory())), engine.getHistory());
  });

  test(`Scenario ${scenario.id} is reproducible step by step, in full and after restart`, () => {
    const stepped = new SimulationEngine();
    const full = new SimulationEngine();
    stepped.loadScenario(scenario.id);
    full.loadScenario(scenario.id);
    const totalSteps = stepped.getScenarioStatus().totalSteps;

    for (let index = 0; index < totalSteps; index += 1) {
      const result = stepped.step();
      assert.equal(result.currentStep, index + 1);
      assert.equal(result.completed, index + 1 === totalSteps);
      assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
    }
    const final = full.runAll();
    const history = full.getHistory();
    assert.deepEqual(stepped.getSnapshot(), final);
    assert.deepEqual(stepped.getHistory(), history);
    assert.deepEqual(history.map(event => event.id), history.map((_, index) => index + 1));
    assert.equal(stepped.step(), null);
    assert.deepEqual(stepped.runAll(), final);
    assert.deepEqual(stepped.getHistory(), history);

    stepped.restartScenario();
    assert.equal(stepped.getScenarioStatus().currentStep, 0);
    assert.equal(stepped.getScenarioStatus().completed, false);
    assert.equal(stepped.getHistory()[0].id, 1);
    assert.deepEqual(stepped.runAll(), final);
    assert.deepEqual(stepped.getHistory(), history);
  });
}

test('Normal execution completes both processes and releases the resource', () => {
  const engine = new SimulationEngine();
  engine.loadScenario('normal-execution');
  const snapshot = engine.runAll();

  assert.deepEqual(snapshot.processes.map(item => item.state), ['COMPLETED', 'COMPLETED']);
  assert.deepEqual(snapshot.ownership, []);
  assert.deepEqual(snapshot.allocationGraph, { vertices: ['R1'], edges: [] });
});

test('Recovery exposes its deadlock before the final explicit resolution step', () => {
  const engine = new SimulationEngine();
  engine.loadScenario('recovery');
  const totalSteps = engine.getScenarioStatus().totalSteps;
  for (let index = 0; index < totalSteps - 1; index += 1) {
    engine.step();
  }
  assert.equal(engine.getSnapshot().hasDeadlock, true);
  assert.equal(engine.getSnapshot().processes.every(item => item.state === 'BLOCKED'), true);

  const last = engine.step();

  assert.equal(last.operation.type, 'resolveDeadlocks');
  assert.deepEqual(last.result.terminated, ['P2']);
  assert.equal(engine.getSnapshot().hasDeadlock, false);
  assert.equal(engine.getSnapshot().processes[0].state, 'ACTIVE');
  assert.equal(engine.getHistory().filter(event => event.type === EventType.DEADLOCK_RESOLVED).length, 1);
});

test('Comparison scenario preserves the original deadlock and reports distinct victims', () => {
  const engine = new SimulationEngine();
  engine.loadScenario('strategy-comparison');
  engine.runAll();
  const event = engine.getHistory().find(item => item.type === EventType.STRATEGIES_COMPARED);

  assert.deepEqual(event.data.results.map(item => item.terminated), [['P1'], ['P2'], ['P3']]);
  assert.deepEqual(event.data.results.map(item => item.priorityLost), [1, 5, 9]);
  assert.deepEqual(event.data.results.map(item => item.resourcesReleased), [2, 1, 2]);
  assert.equal(engine.detectDeadlocks().hasDeadlock, true);
  assert.equal(engine.getSnapshot().processes.every(item => item.state === 'BLOCKED'), true);
});

test('Scenario selection rejects unknown IDs without clearing the current simulation', () => {
  const engine = new SimulationEngine();
  engine.loadScenario('simple-deadlock');
  engine.step();
  const before = engine.getSnapshot();
  const events = engine.getHistory();

  assert.throws(() => engine.loadScenario('missing'), /does not exist/);
  assert.throws(() => engine.loadScenario(null), TypeError);
  assert.deepEqual(engine.getSnapshot(), before);
  assert.deepEqual(engine.getHistory(), events);
});

test('A failed scenario operation does not advance its cursor or add success events', () => {
  const engine = new SimulationEngine();
  engine.loadScenario('simple-deadlock');
  engine.createProcess({ id: 'P1', name: 'Manually created' });
  const before = engine.getSnapshot();
  const events = engine.getHistory();

  assert.throws(() => engine.step(), /already in use/);
  assert.deepEqual(engine.getSnapshot(), before);
  assert.deepEqual(engine.getHistory(), events);
  assert.equal(engine.getScenarioStatus().currentStep, 0);
});

test('Loading a different scenario clears previous state, events and analysis', () => {
  const engine = new SimulationEngine();
  engine.loadScenario('simple-deadlock');
  engine.runAll();
  engine.loadScenario('temporary-wait');

  assert.deepEqual(engine.getSnapshot().processes, []);
  assert.equal(engine.detectDeadlocks().hasDeadlock, false);
  assert.equal(engine.getScenarioStatus().id, 'temporary-wait');
  assert.deepEqual(engine.getHistory().map(item => [item.id, item.type]), [[1, EventType.SCENARIO_LOADED]]);
});

test('Scenario execution methods reject use before a scenario is loaded', () => {
  const engine = new SimulationEngine();

  assert.throws(() => engine.step(), /No scenario/);
  assert.throws(() => engine.runAll(), /No scenario/);
  assert.throws(() => engine.restartScenario(), /No scenario/);
  assert.deepEqual(engine.getHistory(), []);
});
