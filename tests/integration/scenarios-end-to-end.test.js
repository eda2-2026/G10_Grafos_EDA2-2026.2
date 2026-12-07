import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import { getScenario, listScenarios } from '../../src/simulation/scenarios.js';
import { ResourceManager } from '../../src/managers/resource-manager.js';
import { resolveDeadlocks } from '../../src/deadlock/deadlock-resolver.js';
import { applyOperation } from '../../bench/generators.js';
import { assertManagerInvariants, assertMatchesOracle } from '../support/oracle.js';

/**
 * Executa cada cenário passo a passo no motor e, em paralelo, num gerenciador
 * espelho. Depois de cada passo, o snapshot do motor precisa coincidir com o
 * espelho e com o oráculo ingênuo.
 */
function applyToMirror(mirror, operation) {
  if (operation.type === 'resolveDeadlocks') {
    resolveDeadlocks(mirror, operation.options);
  } else if (operation.type !== 'compareStrategies') {
    applyOperation(mirror, operation);
  }
}

function assertSnapshotMatchesMirror(snapshot, mirror) {
  assert.deepEqual(snapshot.processes, mirror.getProcesses());
  assert.deepEqual(
    snapshot.ownership,
    mirror.getResources()
      .map(({ id }) => ({ resourceId: id, processId: mirror.getOwner(id) }))
      .filter(({ processId }) => processId !== null),
  );
  assert.deepEqual(
    snapshot.waitQueues,
    mirror.getResources().map(({ id }) => ({ resourceId: id, processIds: mirror.getWaitQueue(id) })),
  );
  assert.deepEqual(snapshot.allocationGraph.edges, mirror.getAllocationGraph().getEdges());
}

for (const { id, totalSteps } of listScenarios()) {
  test(`Scenario "${id}" stays consistent with the oracle at every step`, () => {
    const engine = new SimulationEngine();
    const mirror = new ResourceManager();
    const { operations } = getScenario(id);
    let historyLength = engine.loadScenario(id) && engine.getHistory().length;
    let steps = 0;

    for (let step = engine.step(); step !== null; step = engine.step()) {
      steps += 1;
      applyToMirror(mirror, operations[steps - 1]);

      const snapshot = engine.getSnapshot();
      const impact = {
        classification: new Map(snapshot.classification.map(
          ({ processId, classification }) => [processId, classification],
        )),
        indirectlyBlocked: snapshot.indirectlyBlocked,
      };

      assert.equal(snapshot.scenario.currentStep, steps);
      assertSnapshotMatchesMirror(snapshot, mirror);
      assertManagerInvariants(mirror);
      assertMatchesOracle(mirror, snapshot, impact);

      const history = engine.getHistory();
      assert.ok(history.length > historyLength, `step ${steps} recorded no event`);
      historyLength = history.length;
    }

    assert.equal(steps, totalSteps);
    assert.equal(engine.getScenarioStatus().completed, true);
  });
}
