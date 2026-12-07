import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import { runEngineOperation } from '../../ui/src/lib/engine-operation.js';

test('UI execution returns the actual snapshot, history and cursor after a partial batch failure', () => {
  const engine = new SimulationEngine();
  engine.loadScenario('simple-deadlock');
  engine.createProcess({ id: 'P2', name: 'Created manually' });

  const outcome = runEngineOperation(engine, current => current.runAll());

  assert.equal(outcome.success, false);
  assert.equal(outcome.notice.kind, 'error');
  assert.match(outcome.notice.text, /Identifier "P2" is already in use/);
  assert.equal(outcome.snapshot.scenario.currentStep, 1);
  assert.deepEqual(outcome.snapshot.processes.map(item => item.id), ['P2', 'P1']);
  assert.equal(outcome.history.at(-1).type, 'PROCESS_CREATED');
  assert.equal(outcome.history.at(-1).data.id, 'P1');
  assert.deepEqual(outcome.snapshot, engine.getSnapshot());
  assert.deepEqual(outcome.history, engine.getHistory());
});

test('UI execution preserves normal success messages and updates the complete view', () => {
  const engine = new SimulationEngine();
  const outcome = runEngineOperation(
    engine,
    current => current.createProcess({ id: 'P1', name: 'First' }),
    result => `Processo ${result.id} criado.`,
  );

  assert.equal(outcome.success, true);
  assert.deepEqual(outcome.notice, { kind: 'ok', text: 'Processo P1 criado.' });
  assert.equal(outcome.snapshot.processes[0].id, 'P1');
  assert.equal(outcome.history[0].data.id, 'P1');
});

test('UI execution reports an atomic failure without adding success events', () => {
  const engine = new SimulationEngine();
  const before = engine.getSnapshot();
  const outcome = runEngineOperation(engine, current => current.requestResource('missing', 'R1'));

  assert.equal(outcome.success, false);
  assert.equal(outcome.notice.kind, 'error');
  assert.deepEqual(outcome.snapshot, before);
  assert.deepEqual(outcome.history, []);
});

test('UI execution clears previous notices when no success message is requested', () => {
  const engine = new SimulationEngine();
  const outcome = runEngineOperation(engine, current => current.loadScenario('simple-deadlock'));

  assert.equal(outcome.success, true);
  assert.equal(outcome.notice, null);
  assert.equal(outcome.snapshot.scenario.currentStep, 0);
});

test('UI execution still refreshes when a success message fails after the command succeeds', () => {
  const engine = new SimulationEngine();
  const outcome = runEngineOperation(
    engine,
    current => current.createProcess({ id: 'P1', name: 'First' }),
    () => { throw new Error('Message failed.'); },
  );

  assert.equal(outcome.success, false);
  assert.match(outcome.notice.text, /Message failed/);
  assert.equal(outcome.snapshot.processes[0].id, 'P1');
  assert.equal(outcome.history[0].data.id, 'P1');
});
