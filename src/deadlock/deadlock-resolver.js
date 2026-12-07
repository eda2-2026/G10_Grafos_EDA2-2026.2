import { ResourceManager } from '../managers/resource-manager.js';
import { detectDeadlocks } from './deadlock-detector.js';

/** Estratégias de recuperação de deadlocks. Todos os valores são imutáveis. */
export const ResolutionStrategy = Object.freeze({
  MANUAL: 'MANUAL',
  LOWEST_PRIORITY: 'LOWEST_PRIORITY',
  FEWEST_RESOURCES: 'FEWEST_RESOURCES',
  MOST_RECENT: 'MOST_RECENT',
});

const automaticStrategies = [
  ResolutionStrategy.LOWEST_PRIORITY,
  ResolutionStrategy.FEWEST_RESOURCES,
  ResolutionStrategy.MOST_RECENT,
];

/**
 * Escolhe, por heurística, qual processo de um deadlock deve ser encerrado.
 * LOWEST_PRIORITY escolhe a menor prioridade; FEWEST_RESOURCES, a menor quantidade
 * de recursos adquiridos; MOST_RECENT, o processo criado por último. Empates são
 * resolvidos pelo processo mais recente, considerado o que tem menos trabalho a perder.
 *
 * @param {ResourceManager} manager
 * @param {{processes: string[]}} deadlock Um deadlock retornado por detectDeadlocks().
 * @param {string} strategy Um valor automático de ResolutionStrategy.
 * @returns {string} Identificador do processo escolhido.
 * @throws {TypeError} Se a estratégia não for automática.
 * @description Tempo O(P + R·k), com P processos, R recursos e um ciclo de k processos.
 */
export function chooseVictim(manager, deadlock, strategy) {
  if (!automaticStrategies.includes(strategy)) {
    throw new TypeError(
      'Victim strategy must be LOWEST_PRIORITY, FEWEST_RESOURCES or MOST_RECENT.',
    );
  }

  const creationIndex = new Map(manager.getProcesses().map(({ id }, index) => [id, index]));
  const cost = {
    [ResolutionStrategy.LOWEST_PRIORITY]: (id) => manager.getProcess(id).priority,
    [ResolutionStrategy.FEWEST_RESOURCES]: (id) => manager.getHeldResources(id).length,
    [ResolutionStrategy.MOST_RECENT]: () => 0,
  }[strategy];

  let victim = null;
  let victimCost = Infinity;

  for (const processId of deadlock.processes) {
    const processCost = cost(processId);

    if (processCost < victimCost
      || (processCost === victimCost && creationIndex.get(processId) > creationIndex.get(victim))) {
      victim = processId;
      victimCost = processCost;
    }
  }

  return victim;
}

/**
 * Recupera o sistema de deadlocks encerrando processos. O encerramento libera
 * os recursos do processo escolhido e os repassa aos próximos das filas, atendendo
 * as solicitações pendentes; os deadlocks são então detectados novamente.
 *
 * As estratégias automáticas repetem rodadas até não restar deadlock, encerrando
 * um participante por deadlock a cada rodada. O laço termina porque toda rodada
 * encerra pelo menos um processo. MANUAL encerra somente o processo indicado e
 * detecta novamente; outros deadlocks podem permanecer.
 *
 * @param {ResourceManager} manager
 * @param {{strategy: string, processId?: string}} options
 * @returns {{strategy: string, rounds: number,
 *   steps: Array<{round: number, victim: string, deadlockProcesses: string[],
 *     released: string[], grants: Array<{resourceId: string, processId: string}>}>,
 *   terminated: string[], before: object, after: object}}
 *   before e after são relatórios de detectDeadlocks().
 * @throws {TypeError} Se a estratégia for inválida.
 * @throws {Error} Se MANUAL não receber um processo, receber um desconhecido ou
 *   um processo que não participe de nenhum deadlock.
 */
export function resolveDeadlocks(manager, { strategy, processId } = {}) {
  if (!Object.values(ResolutionStrategy).includes(strategy)) {
    throw new TypeError(
      'Invalid strategy: expected MANUAL, LOWEST_PRIORITY, FEWEST_RESOURCES or MOST_RECENT.',
    );
  }

  const before = detectDeadlocks(manager);
  const steps = [];

  if (strategy === ResolutionStrategy.MANUAL) {
    if (processId === undefined) {
      throw new Error('MANUAL resolution requires a processId.');
    }

    manager.getProcess(processId);
    const deadlock = before.deadlocks.find(({ processes }) => processes.includes(processId));

    if (deadlock === undefined) {
      throw new Error(`Process "${processId}" is not in a deadlock.`);
    }

    steps.push(terminate(manager, processId, deadlock, 1));
    return buildResult(strategy, 1, steps, before, detectDeadlocks(manager));
  }

  let report = before;
  let rounds = 0;

  while (report.hasDeadlock) {
    rounds += 1;

    for (const deadlock of report.deadlocks) {
      steps.push(terminate(manager, chooseVictim(manager, deadlock, strategy), deadlock, rounds));
    }

    report = detectDeadlocks(manager);
  }

  return buildResult(strategy, rounds, steps, before, report);
}

/**
 * Executa cada estratégia automática em uma cópia nova e independente do cenário
 * e resume o custo de cada recuperação.
 *
 * @param {() => ResourceManager} createScenario Cria um novo gerenciador com
 *   o mesmo cenário a cada chamada.
 * @returns {Array<{strategy: string, terminated: string[],
 *   terminatedCount: number, priorityLost: number, resourcesReleased: number}>}
 * @throws {TypeError} Se a função de criação não retornar um ResourceManager.
 */
export function compareStrategies(createScenario) {
  return automaticStrategies.map((strategy) => {
    const manager = createScenario();

    if (!(manager instanceof ResourceManager)) {
      throw new TypeError('The scenario factory must return a ResourceManager.');
    }

    const { terminated, steps } = resolveDeadlocks(manager, { strategy });

    return {
      strategy,
      terminated,
      terminatedCount: terminated.length,
      priorityLost: terminated
        .reduce((total, id) => total + manager.getProcess(id).priority, 0),
      resourcesReleased: steps.reduce((total, step) => total + step.released.length, 0),
    };
  });
}

function terminate(manager, victim, deadlock, round) {
  const { released, grants } = manager.terminateProcess(victim);
  return { round, victim, deadlockProcesses: [...deadlock.processes], released, grants };
}

function buildResult(strategy, rounds, steps, before, after) {
  return {
    strategy,
    rounds,
    steps,
    terminated: steps.map(({ victim }) => victim),
    before,
    after,
  };
}
