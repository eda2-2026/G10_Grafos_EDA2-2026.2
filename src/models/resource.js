/**
 * A resource with read-only descriptive attributes and fixed capacity 1.
 * Text is preserved exactly, without trimming or coercion, but empty and
 * whitespace-only strings are rejected. Types are descriptive free-form text.
 * Instances are frozen to prevent public attributes from being replaced.
 * Ownership, availability and other resource relationships are not stored here.
 */
export class Resource {
  #id;
  #name;
  #type;
  #capacity = 1;

  /**
   * @param {{id: string, name: string, type?: string}} options
   * Capacity is fixed and is not a constructor option.
   * @throws {TypeError} If id, name or type is not a non-empty string.
   */
  constructor({ id, name, type = 'generic' } = {}) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new TypeError('Resource id must be a non-empty string.');
    }
    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new TypeError('Resource name must be a non-empty string.');
    }
    if (typeof type !== 'string' || type.trim().length === 0) {
      throw new TypeError('Resource type must be a non-empty string.');
    }

    this.#id = id;
    this.#name = name;
    this.#type = type;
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

  /** @returns {string} The read-only descriptive type, defaulting to generic. */
  get type() {
    return this.#type;
  }

  /** @returns {number} The fixed, immutable capacity of 1. */
  get capacity() {
    return this.#capacity;
  }

  /**
   * Return a fresh, mutable value object, independent of this instance.
   * @returns {{id: string, name: string, type: string, capacity: number}}
   */
  toSnapshot() {
    return {
      id: this.#id,
      name: this.#name,
      type: this.#type,
      capacity: this.#capacity,
    };
  }
}
