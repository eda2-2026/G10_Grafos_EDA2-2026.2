import { ResourceManager } from '../managers/resource-manager.js';
import { detectDeadlocks } from './deadlock-detector.js';

/** Deadlock recovery strategies. All values are immutable. */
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
 * Choose which process of one deadlock to terminate, heuristically.
 * LOWEST_PRIORITY picks the lowest priority, FEWEST_RESOURCES the fewest held
 * resources and MOST_RECENT the last created process. Ties go to the most
 * recently created process, which has the least work to lose.
 *
 * @param {ResourceManager} manager
 * @param {{processes: string[]}} deadlock A deadlock from detectDeadlocks().
 * @param {string} strategy An automatic ResolutionStrategy value.
 * @returns {string} The victim's identifier.
 * @throws {TypeError} If the strategy is not automatic.
 * @description Time O(P + R·k) for P processes, R resources and a cycle of k.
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
 * Recover from deadlocks by terminating processes. Termination releases the
 * victim's resources and hands each one to its next waiter, which re-evaluates
 * the pending requests; deadlocks are then detected again.
 *
 * Automatic strategies repeat rounds until no deadlock remains, terminating
 * one victim per deadlock in each round. The loop always ends, because every
 * round terminates at least one process. MANUAL terminates only the given
 * deadlocked process and detects once more; other deadlocks may remain.
 *
 * @param {ResourceManager} manager
 * @param {{strategy: string, processId?: string}} options
 * @returns {{strategy: string, rounds: number,
 *   steps: Array<{round: number, victim: string, deadlockProcesses: string[],
 *     released: string[], grants: Array<{resourceId: string, processId: string}>}>,
 *   terminated: string[], before: object, after: object}}
 *   before and after are detectDeadlocks() reports.
 * @throws {TypeError} If the strategy is invalid.
 * @throws {Error} If MANUAL gets no process, an unknown one or one outside
 *   every deadlock.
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
 * Run every automatic strategy on its own fresh copy of a scenario and
 * summarize the cost of each recovery.
 *
 * @param {() => ResourceManager} createScenario Builds a new manager with the
 *   same scenario on every call.
 * @returns {Array<{strategy: string, terminated: string[],
 *   terminatedCount: number, priorityLost: number, resourcesReleased: number}>}
 * @throws {TypeError} If the factory does not return a ResourceManager.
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
