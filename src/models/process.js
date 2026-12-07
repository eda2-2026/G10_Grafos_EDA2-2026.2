/** Conjunto completo dos estados de processo. Todos os valores são strings imutáveis. */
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
 * Processo com identificador, nome e prioridade somente para leitura, inicialmente ACTIVE.
 * Os textos são preservados exatamente, sem remoção de espaços ou coerção, mas
 * strings vazias ou compostas apenas por espaços em branco são rejeitadas.
 * A prioridade 1 é a menor e 10 é a maior. As instâncias são congeladas para impedir
 * a substituição de atributos públicos; somente transitionTo() muda o estado privado.
 * Não são armazenadas relações com recursos nem referências a grafos.
 */
export class Process {
  #id;
  #name;
  #priority;
  #state = ProcessState.ACTIVE;

  /**
   * @param {{id: string, name: string, priority?: number}} options
   * @throws {TypeError} Se um texto for inválido ou a prioridade não for um inteiro de 1 a 10.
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

  /** @returns {string} Identificador imutável. */
  get id() {
    return this.#id;
  }

  /** @returns {string} Nome descritivo somente para leitura. */
  get name() {
    return this.#name;
  }

  /** @returns {number} Prioridade somente para leitura, de 1 a 10. */
  get priority() {
    return this.#priority;
  }

  /** @returns {string} Estado atual, alterado somente por transitionTo(). */
  get state() {
    return this.#state;
  }

  /**
   * Altera o estado: ACTIVE -> BLOCKED, COMPLETED ou TERMINATED;
   * BLOCKED -> ACTIVE ou TERMINATED. Estados terminais não permitem transições.
   * Uma transição inválida deixa o processo inalterado.
   * @param {string} nextState Um valor de ProcessState.
   * @returns {void}
   * @throws {TypeError} Se nextState não for um valor de ProcessState.
   * @throws {Error} Se a transição for proibida, inclusive para o próprio estado.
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

  /** @returns {boolean} Se o processo está no estado ACTIVE. */
  isActive() {
    return this.#state === ProcessState.ACTIVE;
  }

  /** @returns {boolean} Se o processo está no estado BLOCKED. */
  isBlocked() {
    return this.#state === ProcessState.BLOCKED;
  }

  /** @returns {boolean} Se o processo está no estado COMPLETED ou TERMINATED. */
  isFinished() {
    return this.#state === ProcessState.COMPLETED
      || this.#state === ProcessState.TERMINATED;
  }

  /**
   * Retorna um novo objeto de dados mutável, independente desta instância.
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
