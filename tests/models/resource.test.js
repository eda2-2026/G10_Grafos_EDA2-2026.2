import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Resource } from '../../src/models/resource.js';

test('Resource exposes valid descriptive attributes and capacity 1', () => {
  const resource = new Resource({ id: 'R1', name: 'Database Lock', type: 'mutex' });

  assert.equal(resource.id, 'R1');
  assert.equal(resource.name, 'Database Lock');
  assert.equal(resource.type, 'mutex');
  assert.equal(resource.capacity, 1);
  assert.deepEqual(resource.toSnapshot(), {
    id: 'R1', name: 'Database Lock', type: 'mutex', capacity: 1,
  });
});

test('Resource defaults omitted and undefined type to generic', () => {
  const omitted = new Resource({ id: 'R1', name: 'Resource 1' });
  const undefinedType = new Resource({ id: 'R2', name: 'Resource 2', type: undefined });

  assert.equal(omitted.type, 'generic');
  assert.equal(undefinedType.type, 'generic');
});

for (const type of ['mutex', 'database', 'custom resource type']) {
  test(`Resource accepts the descriptive type "${type}" with capacity 1`, () => {
    const resource = new Resource({ id: 'R1', name: 'Resource 1', type });

    assert.equal(resource.type, type);
    assert.equal(resource.capacity, 1);
  });
}

const invalidTextValues = [
  '', ' ', '\t\n', '\u00a0', null, undefined, 0, true, false,
  {}, [], new String('R1'), Symbol('text'), 1n, () => 'text',
];

for (const attribute of ['id', 'name', 'type']) {
  test(`Resource rejects invalid ${attribute} values`, () => {
    for (const value of invalidTextValues) {
      // Um tipo opcional undefined seleciona o valor padrão documentado.
      if (attribute === 'type' && value === undefined) {
        continue;
      }
      assert.throws(() => new Resource({
        id: 'R1', name: 'Resource 1', type: 'mutex', [attribute]: value,
      }), {
        name: 'TypeError',
        message: `Resource ${attribute} must be a non-empty string.`,
      });
    }
  });
}

test('Resource rejects missing constructor data', () => {
  for (const options of [undefined, null, {}, { id: 'R1' }, { name: 'Resource 1' }]) {
    assert.throws(() => new Resource(options), TypeError);
  }
});

test('Resource preserves identifiers, names and types without normalization', () => {
  const resource = new Resource({ id: ' R1 ', name: ' Resource 1 ', type: ' mutex ' });

  assert.deepEqual(resource.toSnapshot(), {
    id: ' R1 ', name: ' Resource 1 ', type: ' mutex ', capacity: 1,
  });
});

test('Resource capacity remains 1 even if an unsupported capacity option is supplied', () => {
  for (const capacity of [0, 2, 100, null, '2']) {
    const resource = new Resource({ id: 'R1', name: 'Resource 1', capacity });

    assert.equal(resource.capacity, 1);
    assert.equal(resource.toSnapshot().capacity, 1);
  }
});

for (const [attribute, replacement] of [
  ['id', 'changed'],
  ['name', 'changed'],
  ['type', 'changed'],
  ['capacity', 2],
]) {
  test(`Resource prevents direct assignment and replacement of ${attribute}`, () => {
    const resource = new Resource({ id: 'R1', name: 'Resource 1', type: 'mutex' });
    const before = resource.toSnapshot();

    assert.throws(() => { resource[attribute] = replacement; }, TypeError);
    assert.throws(() => Object.defineProperty(resource, attribute, {
      value: replacement,
    }), TypeError);
    assert.deepEqual(resource.toSnapshot(), before);
  });
}

test('Resource snapshots are independent mutable objects', () => {
  const resource = new Resource({ id: 'R1', name: 'Resource 1', type: 'mutex' });
  const snapshot = resource.toSnapshot();
  const secondSnapshot = resource.toSnapshot();
  assert.notStrictEqual(snapshot, secondSnapshot);
  snapshot.id = 'changed';
  snapshot.name = 'changed';
  snapshot.type = 'changed';
  snapshot.capacity = 99;

  const expected = { id: 'R1', name: 'Resource 1', type: 'mutex', capacity: 1 };
  assert.deepEqual(resource.toSnapshot(), expected);
  assert.deepEqual(secondSnapshot, expected);
});

test('Resource does not modify or retain the constructor options object', () => {
  const options = { id: 'R1', name: 'Resource 1', type: 'mutex' };
  const before = { ...options };
  const resource = new Resource(options);
  assert.deepEqual(options, before);
  options.id = 'changed';
  options.name = 'changed';
  options.type = 'changed';
  options.capacity = 2;

  assert.deepEqual(resource.toSnapshot(), { ...before, capacity: 1 });
});

test('Resource instances keep their descriptive attributes independent', () => {
  const first = new Resource({ id: 'R1', name: 'First', type: 'mutex' });
  const second = new Resource({ id: 'R2', name: 'Second', type: 'file' });
  first.toSnapshot().name = 'changed';

  assert.notStrictEqual(first, second);
  assert.deepEqual(first.toSnapshot(), {
    id: 'R1', name: 'First', type: 'mutex', capacity: 1,
  });
  assert.deepEqual(second.toSnapshot(), {
    id: 'R2', name: 'Second', type: 'file', capacity: 1,
  });
});
