import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Process, ProcessState } from '../../src/models/process.js';

test('Process exposes valid attributes and starts ACTIVE', () => {
  const process = new Process({ id: 'P1', name: 'Process 1', priority: 8 });

  assert.equal(process.id, 'P1');
  assert.equal(process.name, 'Process 1');
  assert.equal(process.priority, 8);
  assert.equal(process.state, ProcessState.ACTIVE);
  assert.equal(process.isActive(), true);
  assert.equal(process.isBlocked(), false);
  assert.equal(process.isFinished(), false);
  assert.deepEqual(process.toSnapshot(), {
    id: 'P1', name: 'Process 1', priority: 8, state: 'ACTIVE',
  });
});

test('Process defaults omitted and undefined priority to 5', () => {
  const omitted = new Process({ id: 'P1', name: 'Process 1' });
  const undefinedPriority = new Process({ id: 'P2', name: 'Process 2', priority: undefined });

  assert.equal(omitted.priority, 5);
  assert.equal(undefinedPriority.priority, 5);
});

for (const priority of [1, 10]) {
  test(`Process accepts boundary priority ${priority}`, () => {
    const process = new Process({ id: 'P1', name: 'Process 1', priority });

    assert.equal(process.priority, priority);
  });
}

test('Process rejects invalid priorities without coercion', () => {
  const invalidPriorities = [
    0, -1, 11, 100, 1.5, 9.9, NaN, Infinity, -Infinity,
    '5', '', null, true, false, {}, [], new Number(5), 5n, Symbol('priority'),
  ];

  for (const priority of invalidPriorities) {
    assert.throws(() => new Process({ id: 'P1', name: 'Process 1', priority }), {
      name: 'TypeError',
      message: 'Process priority must be an integer between 1 and 10.',
    });
  }
});

const invalidTextValues = [
  '', ' ', '\t\n', '\u00a0', null, undefined, 0, true, false,
  {}, [], new String('P1'), Symbol('text'), 1n, () => 'text',
];

for (const attribute of ['id', 'name']) {
  test(`Process rejects invalid ${attribute} values`, () => {
    for (const value of invalidTextValues) {
      assert.throws(() => new Process({
        id: 'P1', name: 'Process 1', [attribute]: value,
      }), {
        name: 'TypeError',
        message: `Process ${attribute} must be a non-empty string.`,
      });
    }
  });
}

test('Process rejects missing constructor data', () => {
  for (const options of [undefined, null, {}, { id: 'P1' }, { name: 'Process 1' }]) {
    assert.throws(() => new Process(options), TypeError);
  }
});

test('Process preserves identifiers and names without normalization', () => {
  const process = new Process({ id: ' P1 ', name: ' Process 1 ' });

  assert.equal(process.id, ' P1 ');
  assert.equal(process.name, ' Process 1 ');
});

test('Process always starts ACTIVE regardless of an extra state option', () => {
  for (const state of ['BLOCKED', 'COMPLETED', 'TERMINATED', 'unknown', null]) {
    const process = new Process({ id: 'P1', name: 'Process 1', state });

    assert.equal(process.state, ProcessState.ACTIVE);
  }
});

for (const [attribute, replacement] of [
  ['id', 'changed'],
  ['name', 'changed'],
  ['priority', 10],
  ['state', ProcessState.TERMINATED],
]) {
  test(`Process prevents direct assignment and replacement of ${attribute}`, () => {
    const process = new Process({ id: 'P1', name: 'Process 1', priority: 3 });
    const before = process.toSnapshot();

    assert.throws(() => { process[attribute] = replacement; }, TypeError);
    assert.throws(() => Object.defineProperty(process, attribute, {
      value: replacement,
    }), TypeError);
    assert.deepEqual(process.toSnapshot(), before);

    process.transitionTo(ProcessState.BLOCKED);
    assert.equal(process.state, ProcessState.BLOCKED);
  });
}

test('ProcessState exposes exactly the four immutable state values', () => {
  const expected = {
    ACTIVE: 'ACTIVE',
    BLOCKED: 'BLOCKED',
    COMPLETED: 'COMPLETED',
    TERMINATED: 'TERMINATED',
  };

  assert.deepEqual(ProcessState, expected);
  assert.throws(() => { ProcessState.ACTIVE = 'changed'; }, TypeError);
  assert.throws(() => { ProcessState.UNKNOWN = 'UNKNOWN'; }, TypeError);
  assert.throws(() => { delete ProcessState.TERMINATED; }, TypeError);
  assert.throws(() => Object.defineProperty(ProcessState, 'BLOCKED', {
    value: 'changed',
  }), TypeError);
  assert.deepEqual(ProcessState, expected);
});

const transitions = [
  ['ACTIVE', 'ACTIVE', false],
  ['ACTIVE', 'BLOCKED', true],
  ['ACTIVE', 'COMPLETED', true],
  ['ACTIVE', 'TERMINATED', true],
  ['BLOCKED', 'ACTIVE', true],
  ['BLOCKED', 'BLOCKED', false],
  ['BLOCKED', 'COMPLETED', false],
  ['BLOCKED', 'TERMINATED', true],
  ['COMPLETED', 'ACTIVE', false],
  ['COMPLETED', 'BLOCKED', false],
  ['COMPLETED', 'COMPLETED', false],
  ['COMPLETED', 'TERMINATED', false],
  ['TERMINATED', 'ACTIVE', false],
  ['TERMINATED', 'BLOCKED', false],
  ['TERMINATED', 'COMPLETED', false],
  ['TERMINATED', 'TERMINATED', false],
];

for (const [currentState, nextState, allowed] of transitions) {
  test(`Process ${allowed ? 'allows' : 'rejects'} ${currentState} -> ${nextState}`, () => {
    const process = new Process({ id: 'P1', name: 'Process 1', priority: 7 });
    if (currentState !== 'ACTIVE') {
      process.transitionTo(currentState);
    }
    const before = process.toSnapshot();

    if (allowed) {
      process.transitionTo(nextState);
    } else {
      assert.throws(() => process.transitionTo(nextState), {
        name: 'Error',
        message: `Cannot transition process "P1" from ${currentState} to ${nextState}.`,
      });
      assert.deepEqual(process.toSnapshot(), before);
    }

    const expectedState = allowed ? nextState : currentState;
    assert.deepEqual(process.toSnapshot(), {
      id: 'P1', name: 'Process 1', priority: 7, state: expectedState,
    });
    assert.equal(process.state, expectedState);
    assert.equal(process.isActive(), expectedState === 'ACTIVE');
    assert.equal(process.isBlocked(), expectedState === 'BLOCKED');
    assert.equal(process.isFinished(), ['COMPLETED', 'TERMINATED'].includes(expectedState));
  });
}

test('Process rejects nonexistent states and invalid state types without mutation', () => {
  const process = new Process({ id: 'P1', name: 'Process 1' });
  const before = process.toSnapshot();
  const invalidStates = [
    '', ' ', 'active', 'UNKNOWN', ' ACTIVE ', '__proto__', 'toString',
    null, undefined, 0, true, {}, [], new String('ACTIVE'), Symbol('ACTIVE'),
  ];

  for (const state of invalidStates) {
    assert.throws(() => process.transitionTo(state), {
      name: 'TypeError',
      message: 'Invalid process state: expected ACTIVE, BLOCKED, COMPLETED or TERMINATED.',
    });
    assert.deepEqual(process.toSnapshot(), before);
  }
});

test('Process can repeatedly block and resume before finishing', () => {
  const process = new Process({ id: 'P1', name: 'Process 1' });

  for (let index = 0; index < 3; index += 1) {
    process.transitionTo(ProcessState.BLOCKED);
    assert.equal(process.isBlocked(), true);
    process.transitionTo(ProcessState.ACTIVE);
    assert.equal(process.isActive(), true);
  }
  process.transitionTo(ProcessState.COMPLETED);
  assert.equal(process.isFinished(), true);
});

test('Process snapshots are independent of mutations and subsequent state changes', () => {
  const process = new Process({ id: 'P1', name: 'Process 1', priority: 3 });
  const snapshot = process.toSnapshot();
  const secondSnapshot = process.toSnapshot();
  assert.notStrictEqual(snapshot, secondSnapshot);
  snapshot.id = 'changed';
  snapshot.name = 'changed';
  snapshot.priority = 10;
  snapshot.state = ProcessState.TERMINATED;

  assert.deepEqual(process.toSnapshot(), {
    id: 'P1', name: 'Process 1', priority: 3, state: 'ACTIVE',
  });
  process.transitionTo(ProcessState.BLOCKED);
  assert.equal(secondSnapshot.state, ProcessState.ACTIVE);
  assert.equal(process.toSnapshot().state, ProcessState.BLOCKED);
});

test('Process does not modify or retain the constructor options object', () => {
  const options = { id: 'P1', name: 'Process 1', priority: 3 };
  const before = { ...options };
  const process = new Process(options);
  assert.deepEqual(options, before);
  options.id = 'changed';
  options.name = 'changed';
  options.priority = 10;
  options.state = ProcessState.TERMINATED;

  assert.deepEqual(process.toSnapshot(), { ...before, state: 'ACTIVE' });
});

test('Process instances keep their attributes and state independent', () => {
  const first = new Process({ id: 'P1', name: 'First', priority: 2 });
  const second = new Process({ id: 'P2', name: 'Second', priority: 9 });
  first.transitionTo(ProcessState.BLOCKED);
  assert.equal(second.state, ProcessState.ACTIVE);
  second.transitionTo(ProcessState.COMPLETED);

  assert.deepEqual(first.toSnapshot(), {
    id: 'P1', name: 'First', priority: 2, state: 'BLOCKED',
  });
  assert.deepEqual(second.toSnapshot(), {
    id: 'P2', name: 'Second', priority: 9, state: 'COMPLETED',
  });
});
