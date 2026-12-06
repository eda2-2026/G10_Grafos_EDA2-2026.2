/** Event types emitted by SimulationEngine, in operation order. */
export const EventType = Object.freeze({
  PROCESS_CREATED: 'PROCESS_CREATED',
  RESOURCE_CREATED: 'RESOURCE_CREATED',
  RESOURCE_ALLOCATED: 'RESOURCE_ALLOCATED',
  PROCESS_BLOCKED: 'PROCESS_BLOCKED',
  RESOURCE_RELEASED: 'RESOURCE_RELEASED',
  PROCESS_UNBLOCKED: 'PROCESS_UNBLOCKED',
  DEADLOCK_DETECTED: 'DEADLOCK_DETECTED',
  PROCESS_COMPLETED: 'PROCESS_COMPLETED',
  PROCESS_TERMINATED: 'PROCESS_TERMINATED',
  DEADLOCK_RESOLVED: 'DEADLOCK_RESOLVED',
  RESOLUTION_EXECUTED: 'RESOLUTION_EXECUTED',
  STRATEGIES_COMPARED: 'STRATEGIES_COMPARED',
  SCENARIO_LOADED: 'SCENARIO_LOADED',
});

/**
 * An in-memory, deterministic event history. No clock or persistence is used.
 * Data must be structured-cloneable; the engine supplies JSON-compatible data.
 * All inputs and returned events are copied. Failed records consume no ID.
 */
export class EventLog {
  #events = [];
  #nextId = 1;

  /**
   * @param {string} type A non-empty event type.
   * @param {string} description A non-empty description.
   * @param {*} [data={}] Independent operation data.
   * @returns {{id: number, type: string, description: string, data: *}}
   * @throws {TypeError} If type or description is invalid.
   * @throws {Error} If data cannot be cloned.
   */
  record(type, description, data = {}) {
    if (typeof type !== 'string' || type.trim().length === 0) {
      throw new TypeError('Event type must be a non-empty string.');
    }
    if (typeof description !== 'string' || description.trim().length === 0) {
      throw new TypeError('Event description must be a non-empty string.');
    }

    const event = { id: this.#nextId, type, description, data: structuredClone(data) };
    this.#events.push(event);
    this.#nextId += 1;
    return structuredClone(event);
  }

  /** @returns {Array<object>} A deep copy of the entire event history. */
  getEvents() {
    return structuredClone(this.#events);
  }

  /** Clear the history and restart sequential IDs at 1. */
  clear() {
    this.#events = [];
    this.#nextId = 1;
  }
}
