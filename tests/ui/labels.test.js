import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventType } from '../../src/simulation/event-log.js';
import { ProcessState } from '../../src/models/process.js';
import { ImpactClass } from '../../src/deadlock/impact-analysis.js';
import { ResolutionStrategy } from '../../src/deadlock/deadlock-resolver.js';
import { listScenarios } from '../../src/simulation/scenarios.js';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import {
  describeEvent, describeOperation, eventLabel, eventLabels, impactLabel, impactLabels,
  processStateLabel, processStateLabels, scenarioLabel, scenarioLabels, strategyLabel,
  strategyLabels,
} from '../../ui/src/lib/labels.js';

const tables = [
  ['EventType', EventType, eventLabels],
  ['ProcessState', ProcessState, processStateLabels],
  ['ImpactClass', ImpactClass, impactLabels],
  ['ResolutionStrategy', ResolutionStrategy, strategyLabels],
];

for (const [name, values, labels] of tables) {
  test(`Every ${name} value has a Portuguese label`, () => {
    assert.deepEqual(Object.keys(labels).sort(), Object.values(values).sort());
    for (const label of Object.values(labels)) {
      assert.ok(label.trim().length > 0);
    }
  });
}

test('Every engine scenario has a Portuguese name and description', () => {
  assert.deepEqual(
    Object.keys(scenarioLabels).sort(),
    listScenarios().map(({ id }) => id).sort(),
  );
});

test('Unknown values fall back to the original text', () => {
  assert.equal(eventLabel('NEW_EVENT'), 'NEW_EVENT');
  assert.equal(processStateLabel('SLEEPING'), 'SLEEPING');
  assert.equal(impactLabel('OTHER'), 'OTHER');
  assert.equal(strategyLabel('RANDOM'), 'RANDOM');
  assert.equal(eventLabel('toString'), 'toString');
  assert.deepEqual(
    scenarioLabel({ id: 'new', name: 'New', description: 'Text' }),
    { name: 'New', description: 'Text' },
  );
});

test('Known values are translated', () => {
  assert.equal(eventLabel('DEADLOCK_DETECTED'), 'Deadlock detectado');
  assert.equal(processStateLabel('BLOCKED'), 'Bloqueado');
  assert.equal(scenarioLabel({ id: 'simple-deadlock' }).name, 'Deadlock simples');
});

test('describeOperation covers every operation of every scenario', () => {
  const engine = new SimulationEngine();

  for (const { id } of listScenarios()) {
    engine.loadScenario(id);
    let step;
    while ((step = engine.step()) !== null) {
      const text = describeOperation(step.operation);
      assert.ok(text.length > 0);
      assert.doesNotMatch(text, /undefined/);
      if (step.completed) {
        break;
      }
    }
  }

  assert.equal(
    describeOperation({ type: 'requestResource', processId: 'P1', resourceId: 'R1' }),
    'Solicitar recurso: P1 → R1',
  );
});

test('describeEvent produces Portuguese text for every event of every scenario', () => {
  const engine = new SimulationEngine();
  const seen = new Set();

  for (const { id } of listScenarios()) {
    engine.loadScenario(id);
    engine.runAll();
    for (const event of engine.getHistory()) {
      seen.add(event.type);
      const text = describeEvent(event);
      assert.ok(text.length > 0, `${event.type} has no description`);
      assert.doesNotMatch(text, /undefined/);
    }
  }

  engine.loadScenario('simple-deadlock');
  engine.runAll();
  engine.terminateProcess('P1');
  engine.completeProcess('P2');
  for (const event of engine.getHistory()) {
    seen.add(event.type);
    assert.doesNotMatch(describeEvent(event), /undefined/);
  }

  assert.deepEqual([...seen].sort(), Object.values(EventType).sort());
});
