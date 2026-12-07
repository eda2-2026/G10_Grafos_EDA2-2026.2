/**
 * Recurso com atributos descritivos somente para leitura e capacidade fixa em 1.
 * Os textos são preservados exatamente, sem remoção de espaços ou coerção, mas
 * strings vazias ou compostas apenas por espaços em branco são rejeitadas.
 * Os tipos são textos descritivos livres. As instâncias são congeladas para impedir
 * a substituição de atributos públicos. Não são armazenadas relações de propriedade,
 * disponibilidade ou outras relações do recurso.
 */
export class Resource {
  #id;
  #name;
  #type;
  #capacity = 1;

  /**
   * @param {{id: string, name: string, type?: string}} options
   * A capacidade é fixa e não é uma opção do construtor.
   * @throws {TypeError} Se id, name ou type não for uma string não vazia.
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

  /** @returns {string} Identificador imutável. */
  get id() {
    return this.#id;
  }

  /** @returns {string} Nome descritivo somente para leitura. */
  get name() {
    return this.#name;
  }

  /** @returns {string} Tipo descritivo somente para leitura; o padrão é generic. */
  get type() {
    return this.#type;
  }

  /** @returns {number} Capacidade fixa e imutável igual a 1. */
  get capacity() {
    return this.#capacity;
  }

  /**
   * Retorna um novo objeto de dados mutável, independente desta instância.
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
