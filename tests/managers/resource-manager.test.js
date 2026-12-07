import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResourceManager, RequestResult } from '../../src/managers/resource-manager.js';
import { ProcessState } from '../../src/models/process.js';

function createManager({ processes = [], resources = [] } = {}) {
  const manager = new ResourceManager();

  for (const id of processes) {
    manager.addProcess({ id, name: `Process ${id}` });
  }
  for (const id of resources) {
    manager.addResource({ id, name: `Resource ${id}` });
  }

  return manager;
}

function stateOf(manager, processId) {
  return manager.getProcess(processId).state;
}

/** Verifica a consistência entre filas, arestas, proprietários e estados. */
function assertInvariants(manager) {
  const graph = manager.getAllocationGraph();
  const resourceIds = new Set(manager.getResources().map(({ id }) => id));

  for (const { id: resourceId } of manager.getResources()) {
    const owners = graph.getNeighbors(resourceId);
    assert.ok(owners.length <= 1, `${resourceId} has more than one owner`);
    assert.equal(manager.getOwner(resourceId), owners[0] ?? null);

    const waiters = graph.getEdges()
      .filter(([source, target]) => target === resourceId && !resourceIds.has(source))
      .map(([source]) => source);
    const queue = manager.getWaitQueue(resourceId);
    assert.deepEqual([...queue].sort(), [...waiters].sort());
    assert.equal(new Set(queue).size, queue.length);
  }

  for (const process of manager.getProcesses()) {
    const finished = process.state === ProcessState.COMPLETED
      || process.state === ProcessState.TERMINATED;
    assert.equal(graph.hasVertex(process.id), !finished);

    if (finished) {
      continue;
    }

    const requests = graph.getNeighbors(process.id);
    assert.equal(process.state === ProcessState.BLOCKED, requests.length === 1);
    assert.ok(requests.length <= 1);

    if (requests.length === 1) {
      assert.ok(manager.getWaitQueue(requests[0]).includes(process.id));
    }
  }
}

test('RequestResult is frozen and has the expected values', () => {
  assert.deepEqual({ ...RequestResult }, { GRANTED: 'GRANTED', WAITING: 'WAITING' });
  assert.equal(Object.isFrozen(RequestResult), true);
});

test('addProcess and addResource return snapshots and create vertices', () => {
  const manager = new ResourceManager();

  assert.deepEqual(manager.addProcess({ id: 'P1', name: 'Editor', priority: 7 }), {
    id: 'P1', name: 'Editor', priority: 7, state: 'ACTIVE',
  });
  assert.deepEqual(manager.addResource({ id: 'R1', name: 'Printer', type: 'device' }), {
    id: 'R1', name: 'Printer', type: 'device', capacity: 1,
  });

  const graph = manager.getAllocationGraph();
  assert.deepEqual(graph.getVertices(), ['P1', 'R1']);
  assert.equal(graph.edgeCount(), 0);
  assert.equal(manager.isAvailable('R1'), true);
  assert.deepEqual(manager.getWaitQueue('R1'), []);
});

test('Registration rejects identifiers already used by any entity', () => {
  const manager = createManager({ processes: ['P1'], resources: ['R1'] });

  for (const register of [
    () => manager.addProcess({ id: 'P1', name: 'Again' }),
    () => manager.addProcess({ id: 'R1', name: 'Clash' }),
    () => manager.addResource({ id: 'R1', name: 'Again' }),
    () => manager.addResource({ id: 'P1', name: 'Clash' }),
  ]) {
    assert.throws(register, { name: 'Error', message: /already in use/ });
  }

  assert.equal(manager.getProcesses().length, 1);
  assert.equal(manager.getResources().length, 1);
});

test('Identifiers of finished processes stay reserved', () => {
  const manager = createManager({ processes: ['P1'] });
  manager.completeProcess('P1');

  assert.throws(() => manager.addProcess({ id: 'P1', name: 'Again' }), /already in use/);
});

test('Registration propagates model validation errors without changes', () => {
  const manager = new ResourceManager();

  assert.throws(() => manager.addProcess({ id: 'P1', name: 'X', priority: 11 }), TypeError);
  assert.throws(() => manager.addProcess({ id: ' ', name: 'X' }), TypeError);
  assert.throws(() => manager.addResource({ id: 'R1', name: '' }), TypeError);
  assert.throws(() => manager.addProcess(), TypeError);
  assert.equal(manager.getAllocationGraph().vertexCount(), 0);
});

test('getProcesses and getResources return snapshots in creation order', () => {
  const manager = createManager({ processes: ['P2', 'P1'], resources: ['R2', 'R1'] });

  assert.deepEqual(manager.getProcesses().map(({ id }) => id), ['P2', 'P1']);
  assert.deepEqual(manager.getResources().map(({ id }) => id), ['R2', 'R1']);

  manager.getProcesses()[0].state = 'BROKEN';
  assert.equal(stateOf(manager, 'P2'), ProcessState.ACTIVE);
});

test('requestResource grants a free resource with an R -> P edge', () => {
  const manager = createManager({ processes: ['P1'], resources: ['R1'] });

  assert.deepEqual(manager.requestResource('P1', 'R1'), {
    status: RequestResult.GRANTED, resourceId: 'R1', ownerId: 'P1',
  });
  assert.equal(manager.getOwner('R1'), 'P1');
  assert.equal(manager.isAvailable('R1'), false);
  assert.deepEqual(manager.getHeldResources('P1'), ['R1']);
  assert.equal(stateOf(manager, 'P1'), ProcessState.ACTIVE);
  assert.deepEqual(manager.getAllocationGraph().getEdges(), [['R1', 'P1']]);
  assertInvariants(manager);
});

test('requestResource blocks the requester of a busy resource', () => {
  const manager = createManager({ processes: ['P1', 'P2'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');

  assert.deepEqual(manager.requestResource('P2', 'R1'), {
    status: RequestResult.WAITING, resourceId: 'R1', ownerId: 'P1',
  });
  assert.equal(stateOf(manager, 'P2'), ProcessState.BLOCKED);
  assert.equal(manager.getRequestedResource('P2'), 'R1');
  assert.equal(manager.getRequestedResource('P1'), null);
  assert.deepEqual(manager.getWaitQueue('R1'), ['P2']);
  assert.equal(manager.getAllocationGraph().hasEdge('P2', 'R1'), true);
  assertInvariants(manager);
});

test('requestResource rejects a resource the process already holds', () => {
  const manager = createManager({ processes: ['P1'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');

  assert.throws(() => manager.requestResource('P1', 'R1'), /already holds/);
  assert.equal(stateOf(manager, 'P1'), ProcessState.ACTIVE);
  assertInvariants(manager);
});

test('requestResource requires an ACTIVE process', () => {
  const manager = createManager({ processes: ['P1', 'P2', 'P3'], resources: ['R1', 'R2'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');
  manager.completeProcess('P3');

  assert.throws(() => manager.requestResource('P2', 'R2'), /BLOCKED, not ACTIVE/);
  assert.throws(() => manager.requestResource('P3', 'R2'), /COMPLETED, not ACTIVE/);
  assert.equal(manager.isAvailable('R2'), true);
  assertInvariants(manager);
});

test('Operations reject unknown identifiers', () => {
  const manager = createManager({ processes: ['P1'], resources: ['R1'] });

  assert.throws(() => manager.requestResource('PX', 'R1'), /Process "PX" does not exist/);
  assert.throws(() => manager.requestResource('P1', 'RX'), /Resource "RX" does not exist/);
  assert.throws(() => manager.requestResource('R1', 'P1'), /Process "R1" does not exist/);
  assert.throws(() => manager.releaseResource('PX', 'R1'), /does not exist/);
  assert.throws(() => manager.releaseResource('P1', 'RX'), /does not exist/);
  assert.throws(() => manager.completeProcess('PX'), /does not exist/);
  assert.throws(() => manager.terminateProcess('PX'), /does not exist/);
  assert.throws(() => manager.getProcess('PX'), /does not exist/);
  assert.throws(() => manager.getResource('RX'), /does not exist/);
  assert.throws(() => manager.getOwner('RX'), /does not exist/);
  assert.throws(() => manager.isAvailable('RX'), /does not exist/);
  assert.throws(() => manager.getHeldResources('PX'), /does not exist/);
  assert.throws(() => manager.getRequestedResource('PX'), /does not exist/);
  assert.throws(() => manager.getWaitQueue('RX'), /does not exist/);
});

test('releaseResource frees a resource without waiters', () => {
  const manager = createManager({ processes: ['P1'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');

  assert.deepEqual(manager.releaseResource('P1', 'R1'), { resourceId: 'R1', grantedTo: null });
  assert.equal(manager.isAvailable('R1'), true);
  assert.deepEqual(manager.getHeldResources('P1'), []);
  assert.equal(manager.getAllocationGraph().edgeCount(), 0);
});

test('releaseResource hands the resource to waiters in FIFO order', () => {
  const manager = createManager({ processes: ['P1', 'P2', 'P3', 'P4'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P3', 'R1');
  manager.requestResource('P2', 'R1');
  manager.requestResource('P4', 'R1');
  assert.deepEqual(manager.getWaitQueue('R1'), ['P3', 'P2', 'P4']);

  assert.deepEqual(manager.releaseResource('P1', 'R1'), { resourceId: 'R1', grantedTo: 'P3' });
  assert.equal(manager.getOwner('R1'), 'P3');
  assert.equal(stateOf(manager, 'P3'), ProcessState.ACTIVE);
  assert.equal(manager.getRequestedResource('P3'), null);
  assert.deepEqual(manager.getWaitQueue('R1'), ['P2', 'P4']);
  assertInvariants(manager);

  assert.equal(manager.releaseResource('P3', 'R1').grantedTo, 'P2');
  assert.equal(manager.releaseResource('P2', 'R1').grantedTo, 'P4');
  assert.equal(manager.releaseResource('P4', 'R1').grantedTo, null);
  assert.equal(manager.isAvailable('R1'), true);
  assertInvariants(manager);
});

test('releaseResource rejects resources not held by the process', () => {
  const manager = createManager({ processes: ['P1', 'P2'], resources: ['R1', 'R2'] });
  manager.requestResource('P1', 'R1');

  assert.throws(() => manager.releaseResource('P2', 'R1'), /does not hold/);
  assert.throws(() => manager.releaseResource('P1', 'R2'), /does not hold/);
  assert.equal(manager.getOwner('R1'), 'P1');
  assertInvariants(manager);
});

test('A BLOCKED process cannot release its resources', () => {
  const manager = createManager({ processes: ['P1', 'P2'], resources: ['R1', 'R2'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');
  manager.requestResource('P1', 'R2');

  assert.throws(() => manager.releaseResource('P1', 'R1'), /BLOCKED, not ACTIVE/);
  assert.equal(manager.getOwner('R1'), 'P1');
});

test('completeProcess releases and hands over everything, then leaves the graph', () => {
  const manager = createManager({ processes: ['P1', 'P2', 'P3'], resources: ['R1', 'R2', 'R3'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P1', 'R2');
  manager.requestResource('P1', 'R3');
  manager.requestResource('P2', 'R2');
  manager.requestResource('P3', 'R3');

  assert.deepEqual(manager.completeProcess('P1'), {
    processId: 'P1',
    released: ['R1', 'R2', 'R3'],
    grants: [
      { resourceId: 'R2', processId: 'P2' },
      { resourceId: 'R3', processId: 'P3' },
    ],
  });
  assert.equal(stateOf(manager, 'P1'), ProcessState.COMPLETED);
  assert.equal(manager.getAllocationGraph().hasVertex('P1'), false);
  assert.equal(manager.isAvailable('R1'), true);
  assert.equal(manager.getOwner('R2'), 'P2');
  assert.equal(manager.getOwner('R3'), 'P3');
  assert.deepEqual(manager.getHeldResources('P1'), []);
  assert.equal(manager.getRequestedResource('P1'), null);
  assertInvariants(manager);
});

test('completeProcess requires an ACTIVE process', () => {
  const manager = createManager({ processes: ['P1', 'P2'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');

  assert.throws(() => manager.completeProcess('P2'), /BLOCKED, not ACTIVE/);
  manager.completeProcess('P1');
  assert.throws(() => manager.completeProcess('P1'), /COMPLETED, not ACTIVE/);
  assertInvariants(manager);
});

test('terminateProcess removes a BLOCKED process from its queue', () => {
  const manager = createManager({ processes: ['P1', 'P2', 'P3', 'P4'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');
  manager.requestResource('P3', 'R1');
  manager.requestResource('P4', 'R1');

  assert.deepEqual(manager.terminateProcess('P3'), { processId: 'P3', released: [], grants: [] });
  assert.equal(stateOf(manager, 'P3'), ProcessState.TERMINATED);
  assert.deepEqual(manager.getWaitQueue('R1'), ['P2', 'P4']);
  assert.equal(manager.getAllocationGraph().hasVertex('P3'), false);
  assertInvariants(manager);

  assert.equal(manager.releaseResource('P1', 'R1').grantedTo, 'P2');
});

test('terminateProcess of a BLOCKED holder hands its resources over', () => {
  const manager = createManager({ processes: ['P1', 'P2', 'P3'], resources: ['R1', 'R2'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');
  manager.requestResource('P3', 'R1');
  manager.requestResource('P1', 'R2');

  assert.deepEqual(manager.terminateProcess('P1'), {
    processId: 'P1',
    released: ['R1'],
    grants: [{ resourceId: 'R1', processId: 'P3' }],
  });
  assert.deepEqual(manager.getWaitQueue('R2'), []);
  assert.equal(stateOf(manager, 'P3'), ProcessState.ACTIVE);
  assertInvariants(manager);
});

test('Finished processes cannot be terminated or act again', () => {
  const manager = createManager({ processes: ['P1', 'P2'], resources: ['R1'] });
  manager.completeProcess('P1');
  manager.terminateProcess('P2');

  assert.throws(() => manager.terminateProcess('P1'), /already COMPLETED/);
  assert.throws(() => manager.terminateProcess('P2'), /already TERMINATED/);
  assert.throws(() => manager.requestResource('P2', 'R1'), /TERMINATED, not ACTIVE/);
  assert.throws(() => manager.releaseResource('P1', 'R1'), /COMPLETED, not ACTIVE/);
  assert.deepEqual(manager.getProcesses().map(({ state }) => state), ['COMPLETED', 'TERMINATED']);
});

test('Classic two-process deadlock forms a cycle that termination breaks', () => {
  const manager = createManager({ processes: ['P1', 'P2'], resources: ['R1', 'R2'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R2');
  assert.equal(manager.requestResource('P1', 'R2').status, RequestResult.WAITING);
  assert.equal(manager.requestResource('P2', 'R1').status, RequestResult.WAITING);

  const graph = manager.getAllocationGraph();
  for (const [source, target] of [['P1', 'R2'], ['R2', 'P2'], ['P2', 'R1'], ['R1', 'P1']]) {
    assert.equal(graph.hasEdge(source, target), true);
  }
  assert.equal(stateOf(manager, 'P1'), ProcessState.BLOCKED);
  assert.equal(stateOf(manager, 'P2'), ProcessState.BLOCKED);
  assertInvariants(manager);

  assert.deepEqual(manager.terminateProcess('P2'), {
    processId: 'P2',
    released: ['R2'],
    grants: [{ resourceId: 'R2', processId: 'P1' }],
  });
  assert.equal(stateOf(manager, 'P1'), ProcessState.ACTIVE);
  assert.deepEqual(manager.getHeldResources('P1'), ['R1', 'R2']);
  assert.deepEqual(manager.getAllocationGraph().getEdges(), [['R1', 'P1'], ['R2', 'P1']]);
  assertInvariants(manager);
});

test('getAllocationGraph returns an independent copy', () => {
  const manager = createManager({ processes: ['P1'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');

  const copy = manager.getAllocationGraph();
  copy.removeEdge('R1', 'P1');
  copy.addVertex('X');

  assert.equal(manager.getOwner('R1'), 'P1');
  assert.equal(manager.getAllocationGraph().hasVertex('X'), false);
  assert.notEqual(manager.getAllocationGraph(), manager.getAllocationGraph());
});

test('Query results do not expose internal collections', () => {
  const manager = createManager({ processes: ['P1', 'P2'], resources: ['R1'] });
  manager.requestResource('P1', 'R1');
  manager.requestResource('P2', 'R1');

  manager.getWaitQueue('R1').push('P1');
  manager.getHeldResources('P1').pop();
  manager.getProcess('P2').state = 'ACTIVE';

  assert.deepEqual(manager.getWaitQueue('R1'), ['P2']);
  assert.deepEqual(manager.getHeldResources('P1'), ['R1']);
  assert.equal(stateOf(manager, 'P2'), ProcessState.BLOCKED);
});
