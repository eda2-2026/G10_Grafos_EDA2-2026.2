import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventLog, EventType } from '../../src/simulation/event-log.js';

test('EventLog starts empty', () => {
  assert.deepEqual(new EventLog().getEvents(), []);
});

test('EventLog records type, description, data and sequential IDs', () => {
  const log = new EventLog();
  const first = log.record('CREATED', 'Created an entity.', { id: 'P1' });
  log.record('UPDATED', 'Updated an entity.');
  log.record('FINISHED', 'Finished an entity.');

  assert.deepEqual(first, {
    id: 1, type: 'CREATED', description: 'Created an entity.', data: { id: 'P1' },
  });
  assert.deepEqual(log.getEvents().map(event => event.id), [1, 2, 3]);
  assert.deepEqual(log.getEvents()[1].data, {});
});

test('EventLog copies both supplied data and the returned record', () => {
  const log = new EventLog();
  const data = { nested: { ids: ['P1'] } };
  const event = log.record('CREATED', 'Created.', data);
  data.nested.ids.push('P2');
  event.data.nested.ids.push('P3');
  event.description = 'changed';

  assert.deepEqual(log.getEvents(), [{
    id: 1, type: 'CREATED', description: 'Created.', data: { nested: { ids: ['P1'] } },
  }]);
});

test('EventLog queries return deep independent collections', () => {
  const log = new EventLog();
  log.record('CREATED', 'Created.', { ids: ['P1'] });
  const events = log.getEvents();
  events[0].data.ids[0] = 'changed';
  events.push({ id: 99 });

  assert.equal(log.getEvents().length, 1);
  assert.deepEqual(log.getEvents()[0].data, { ids: ['P1'] });
});

test('EventLog clear removes events and restarts IDs without changing past copies', () => {
  const log = new EventLog();
  log.record('CREATED', 'Created.');
  const before = log.getEvents();
  log.clear();

  assert.deepEqual(log.getEvents(), []);
  assert.equal(log.record('NEW', 'New.').id, 1);
  assert.equal(before[0].type, 'CREATED');
});

for (const field of ['type', 'description']) {
  test(`EventLog rejects invalid ${field} without consuming IDs`, () => {
    const log = new EventLog();
    for (const invalid of ['', ' ', '\n', null, undefined, 1, {}, [], Symbol('event')]) {
      const args = field === 'type' ? [invalid, 'Description.'] : ['TYPE', invalid];
      assert.throws(() => log.record(...args), TypeError);
    }
    assert.deepEqual(log.getEvents(), []);
    assert.equal(log.record('VALID', 'Valid.').id, 1);
  });
}

test('EventLog rejects uncloneable data without appending a partial record', () => {
  const log = new EventLog();

  assert.throws(() => log.record('INVALID', 'Invalid.', { action: () => {} }));
  assert.deepEqual(log.getEvents(), []);
  assert.equal(log.record('VALID', 'Valid.').id, 1);
});

test('EventLog instances have independent histories and ID sequences', () => {
  const first = new EventLog();
  const second = new EventLog();
  first.record('FIRST', 'First.');
  first.record('FIRST', 'First again.');

  assert.equal(second.record('SECOND', 'Second.').id, 1);
  second.clear();
  assert.equal(first.getEvents().length, 2);
});

test('EventType cannot be changed', () => {
  assert.equal(EventType.DEADLOCK_DETECTED, 'DEADLOCK_DETECTED');
  assert.throws(() => { EventType.DEADLOCK_DETECTED = 'changed'; }, TypeError);
  assert.throws(() => { EventType.EXTRA = 'EXTRA'; }, TypeError);
});
