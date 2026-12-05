/** The complete set of process states. All values are immutable strings. */
export const ProcessState = Object.freeze({
  ACTIVE: 'ACTIVE',
  BLOCKED: 'BLOCKED',
  COMPLETED: 'COMPLETED',
  TERMINATED: 'TERMINATED',
});

const allowedTransitions = {
  [ProcessState.ACTIVE]: [
    ProcessState.BLOCKED,
    ProcessState.COMPLETED,
    ProcessState.TERMINATED,
  ],
  [ProcessState.BLOCKED]: [ProcessState.ACTIVE, ProcessState.TERMINATED],
  [ProcessState.COMPLETED]: [],
  [ProcessState.TERMINATED]: [],
};

/**
 * A process with read-only identity, name and priority, initially ACTIVE.
 * Text is preserved exactly, without trimming or coercion, but empty and
 * whitespace-only strings are rejected. Priority 1 is lowest and 10 highest.
 * Instances are frozen to prevent public attributes from being replaced;
 * only transitionTo() changes the private state.
 * No resource relationships or graph references are stored here.
 */
export class Process {
  #id;
  #name;
  #priority;
  #state = ProcessState.ACTIVE;

  /**
   * @param {{id: string, name: string, priority?: number}} options
   * @throws {TypeError} If text is invalid or priority is not an integer 1..10.
   */
  constructor({ id, name, priority = 5 } = {}) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new TypeError('Process id must be a non-empty string.');
    }
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new TypeError('Process name must be a non-empty string.');
    }
    if (!Number.isInteger(priority) || priority < 1 || priority > 10) {
      throw new TypeError('Process priority must be an integer between 1 and 10.');
    }

    this.#id = id;
    this.#name = name;
    this.#priority = priority;
    Object.freeze(this);
  }

  /** @returns {string} The immutable identifier. */
  get id() {
    return this.#id;
  }

  /** @returns {string} The read-only descriptive name. */
  get name() {
    return this.#name;
  }

  /** @returns {number} The read-only priority, from 1 to 10. */
  get priority() {
    return this.#priority;
  }

  /** @returns {string} The current state, changed only by transitionTo(). */
  get state() {
    return this.#state;
  }

  /**
   * Change state: ACTIVE -> BLOCKED, COMPLETED or TERMINATED;
   * BLOCKED -> ACTIVE or TERMINATED. Terminal states cannot transition.
   * A failed transition leaves the process unchanged.
   * @param {string} nextState A ProcessState value.
   * @returns {void}
   * @throws {TypeError} If nextState is not a ProcessState value.
   * @throws {Error} If the transition is forbidden, including self-transitions.
   */
  transitionTo(nextState) {
    if (!Object.values(ProcessState).includes(nextState)) {
      throw new TypeError(
        'Invalid process state: expected ACTIVE, BLOCKED, COMPLETED or TERMINATED.',
      );
    }
    if (!allowedTransitions[this.#state].includes(nextState)) {
      throw new Error(
        `Cannot transition process "${this.#id}" from ${this.#state} to ${nextState}.`,
      );
    }

    this.#state = nextState;
  }

  /** @returns {boolean} Whether the process is ACTIVE. */
  isActive() {
    return this.#state === ProcessState.ACTIVE;
  }

  /** @returns {boolean} Whether the process is BLOCKED. */
  isBlocked() {
    return this.#state === ProcessState.BLOCKED;
  }

  /** @returns {boolean} Whether the process is COMPLETED or TERMINATED. */
  isFinished() {
    return this.#state === ProcessState.COMPLETED
      || this.#state === ProcessState.TERMINATED;
  }

  /**
   * Return a fresh, mutable value object, independent of this instance.
   * @returns {{id: string, name: string, priority: number, state: string}}
   */
  toSnapshot() {
    return {
      id: this.#id,
      name: this.#name,
      priority: this.#priority,
      state: this.#state,
    };
  }
}
