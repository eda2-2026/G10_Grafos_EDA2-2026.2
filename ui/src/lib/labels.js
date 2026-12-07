/**
 * Rótulos em português para os valores produzidos pelo motor de simulação.
 * Valores desconhecidos mantêm o texto original, para que novos valores do motor
 * não impeçam o funcionamento da interface.
 */

export const eventLabels = Object.freeze({
  PROCESS_CREATED: 'Processo criado',
  RESOURCE_CREATED: 'Recurso criado',
  RESOURCE_ALLOCATED: 'Recurso alocado',
  PROCESS_BLOCKED: 'Processo bloqueado',
  RESOURCE_RELEASED: 'Recurso liberado',
  PROCESS_UNBLOCKED: 'Processo desbloqueado',
  DEADLOCK_DETECTED: 'Deadlock detectado',
  PROCESS_COMPLETED: 'Processo finalizado',
  PROCESS_TERMINATED: 'Processo encerrado',
  DEADLOCK_RESOLVED: 'Deadlock desfeito',
  RESOLUTION_EXECUTED: 'Resolução executada',
  STRATEGIES_COMPARED: 'Estratégias comparadas',
  SCENARIO_LOADED: 'Cenário carregado',
});

export const processStateLabels = Object.freeze({
  ACTIVE: 'Ativo',
  BLOCKED: 'Bloqueado',
  COMPLETED: 'Finalizado',
  TERMINATED: 'Encerrado',
});

export const impactLabels = Object.freeze({
  DEADLOCKED: 'Em deadlock',
  INDIRECTLY_BLOCKED: 'Bloqueado indiretamente',
  WAITING: 'Em espera',
  ACTIVE: 'Ativo',
});

export const strategyLabels = Object.freeze({
  MANUAL: 'Escolha manual',
  LOWEST_PRIORITY: 'Menor prioridade',
  FEWEST_RESOURCES: 'Menos recursos alocados',
  MOST_RECENT: 'Criado mais recentemente',
});

export const scenarioLabels = Object.freeze({
  'normal-execution': {
    name: 'Execução normal',
    description: 'Os processos usam e liberam um recurso sem precisar esperar.',
  },
  'temporary-wait': {
    name: 'Espera temporária',
    description: 'Um processo espera por um recurso ocupado, sem formar ciclo.',
  },
  'simple-deadlock': {
    name: 'Deadlock simples',
    description: 'Dois processos esperam um pelo outro.',
  },
  'complex-deadlock': {
    name: 'Deadlock entre três processos',
    description: 'Três processos formam uma espera circular.',
  },
  'multiple-deadlocks': {
    name: 'Deadlocks independentes',
    description: 'Dois pares de processos formam deadlocks separados.',
  },
  'cascading-block': {
    name: 'Bloqueio em cascata',
    description: 'Dois processos dependem de um deadlock, a distâncias 1 e 2.',
  },
  recovery: {
    name: 'Recuperação',
    description: 'Um deadlock entre dois processos é resolvido pela menor prioridade.',
  },
  'strategy-comparison': {
    name: 'Comparação de estratégias',
    description: 'Cada estratégia automática escolhe uma vítima diferente.',
  },
});

const operationLabels = Object.freeze({
  createProcess: 'Criar processo',
  createResource: 'Criar recurso',
  requestResource: 'Solicitar recurso',
  releaseResource: 'Liberar recurso',
  completeProcess: 'Finalizar processo',
  terminateProcess: 'Encerrar processo',
  resolveDeadlocks: 'Resolver deadlocks',
  compareStrategies: 'Comparar estratégias',
});

function lookup(table, value) {
  return Object.hasOwn(table, value) ? table[value] : String(value);
}

export const eventLabel = (type) => lookup(eventLabels, type);
export const processStateLabel = (state) => lookup(processStateLabels, state);
export const impactLabel = (impact) => lookup(impactLabels, impact);
export const strategyLabel = (strategy) => lookup(strategyLabels, strategy);

/**
 * @param {{id: string, name?: string, description?: string}} scenario
 * @returns {{name: string, description: string}}
 */
export function scenarioLabel(scenario) {
  return Object.hasOwn(scenarioLabels, scenario.id)
    ? scenarioLabels[scenario.id]
    : { name: scenario.name ?? scenario.id, description: scenario.description ?? '' };
}

/**
 * Descreve uma operação de cenário em português.
 * @param {{type: string, processId?: string, resourceId?: string,
 *   options?: object}} operation
 * @returns {string}
 */
export function describeOperation(operation) {
  const action = lookup(operationLabels, operation.type);

  switch (operation.type) {
    case 'createProcess':
    case 'createResource':
      return `${action} ${operation.options.id}`;
    case 'requestResource':
    case 'releaseResource':
      return `${action}: ${operation.processId} → ${operation.resourceId}`;
    case 'completeProcess':
    case 'terminateProcess':
      return `${action} ${operation.processId}`;
    case 'resolveDeadlocks':
      return `${action} (${strategyLabel(operation.options.strategy)})`;
    default:
      return action;
  }
}

/**
 * Descreve um evento em português a partir de seu tipo e de seus dados,
 * em vez de usar a descrição em inglês fornecida pelo motor.
 * @param {{type: string, data: object}} event
 * @returns {string}
 */
export function describeEvent({ type, data }) {
  switch (type) {
    case 'PROCESS_CREATED':
    case 'RESOURCE_CREATED':
      return `${data.id} (${data.name})`;
    case 'RESOURCE_ALLOCATED':
      return `${data.resourceId} para ${data.processId}`;
    case 'PROCESS_BLOCKED':
      return `${data.processId} espera ${data.resourceId}, que está com ${data.ownerId}`;
    case 'RESOURCE_RELEASED':
      return data.grantedTo
        ? `${data.processId} liberou ${data.resourceId}, repassado a ${data.grantedTo}`
        : `${data.processId} liberou ${data.resourceId}`;
    case 'PROCESS_UNBLOCKED':
      return `${data.processId} recebeu ${data.resourceId}`;
    case 'PROCESS_COMPLETED':
    case 'PROCESS_TERMINATED':
      return data.processId;
    case 'DEADLOCK_DETECTED':
    case 'DEADLOCK_RESOLVED':
      return data.processes.join(' → ');
    case 'RESOLUTION_EXECUTED':
      return `${strategyLabel(data.strategy)}: encerrou ${data.terminated.join(', ') || 'ninguém'}`;
    case 'STRATEGIES_COMPARED':
      return `${data.results.length} estratégias em cópias independentes`;
    case 'SCENARIO_LOADED':
      return scenarioLabel(data).name;
    default:
      return '';
  }
}
