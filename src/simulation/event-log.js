/** Tipos de eventos emitidos por SimulationEngine, na ordem das operações. */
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
 * Histórico determinístico de eventos em memória, sem relógio nem persistência.
 * Os dados devem ser compatíveis com structuredClone; o motor fornece dados JSON.
 * Todas as entradas e os eventos retornados são copiados. Falhas não consomem IDs.
 */
export class EventLog {
  #events = [];
  #nextId = 1;

  /**
   * @param {string} type Tipo de evento não vazio.
   * @param {string} description Descrição não vazia.
   * @param {*} [data={}] Dados independentes da operação.
   * @returns {{id: number, type: string, description: string, data: *}}
   * @throws {TypeError} Se type ou description for inválido.
   * @throws {Error} Se os dados não puderem ser clonados.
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

  /** @returns {Array<object>} Cópia profunda de todo o histórico de eventos. */
  getEvents() {
    return structuredClone(this.#events);
  }

  /** Limpa o histórico e reinicia os IDs sequenciais em 1. */
  clear() {
    this.#events = [];
    this.#nextId = 1;
  }
}
