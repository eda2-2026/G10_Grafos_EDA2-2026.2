import { bfs } from '../algorithms/bfs.js';
import { reverseGraph } from '../algorithms/reverse-graph.js';
import { detectDeadlocks } from './deadlock-detector.js';

/** How a live process is affected by deadlocks. All values are immutable. */
export const ImpactClass = Object.freeze({
  DEADLOCKED: 'DEADLOCKED',
  INDIRECTLY_BLOCKED: 'INDIRECTLY_BLOCKED',
  WAITING: 'WAITING',
  ACTIVE: 'ACTIVE',
});

/**
 * Find the processes blocked indirectly by each deadlock and classify every
 * live process. The manager and the report are not changed.
 *
 * A process is indirectly blocked when its chain of waits reaches a deadlock
 * without being part of it. In the reversed wait-for graph these are the
 * vertices reachable from the cycle, so one BFS from any cycle vertex finds
 * them all. Following BFS predecessors from such a process walks its original
 * wait chain; the chain stops at the first deadlocked process, and its number
 * of edges is the distance to the deadlock. A BLOCKED process outside every
 * chain is only WAITING: its chain ends at an ACTIVE process.
 *
 * @param {import('../managers/resource-manager.js').ResourceManager} manager
 * @param {ReturnType<typeof detectDeadlocks>} [report] A detection report of
 *   the manager's current state, computed when omitted.
 * @returns {{classification: Map<string, string>,
 *   indirectlyBlocked: Array<{processId: string, deadlockIndex: number,
 *     distance: number, waitChain: string[]}>,
 *   byDeadlock: Array<{deadlockIndex: number, processes: string[],
 *     affected: string[]}>}}
 *   classification follows process creation order; indirectly blocked
 *   processes follow deadlock order, then BFS order.
 * @description With a supplied current report, time and space O(V + E + S)
 *   over the wait-for graph. Different deadlocks have disjoint components,
 *   so their BFS runs do not overlap. S is the total number of entries in
 *   the returned waitChain arrays; rebuilding these can take quadratic space
 *   and time for a long chain of dependents. When the report is omitted, add
 *   detectDeadlocks()'s O(P + Va + Ea) time and temporary space, where P counts
 *   all registered processes (including finished ones), and Va/Ea describe
 *   the allocation graph. No other graph searches are performed here.
 */
export function analyzeImpact(manager, report = detectDeadlocks(manager)) {
  const reversed = reverseGraph(report.waitForGraph);
  const indirectlyBlocked = [];
  const byDeadlock = [];
  const deadlocked = new Set(report.deadlockedProcesses);
  const affectedIds = new Set();

  report.deadlocks.forEach(({ processes }, deadlockIndex) => {
    const cycle = new Set(processes);
    const { order, predecessors } = bfs(reversed, processes[0]);
    const affected = [];

    for (const processId of order) {
      if (cycle.has(processId)) {
        continue;
      }

      const waitChain = [processId];

      while (!cycle.has(waitChain[waitChain.length - 1])) {
        waitChain.push(predecessors.get(waitChain[waitChain.length - 1]));
      }

      affected.push(processId);
      affectedIds.add(processId);
      indirectlyBlocked.push({
        processId, deadlockIndex, distance: waitChain.length - 1, waitChain,
      });
    }

    byDeadlock.push({ deadlockIndex, processes: [...processes], affected });
  });

  const classification = new Map();

  for (const vertex of report.waitForGraph.getVertices()) {
    classification.set(vertex, classify(manager, vertex, deadlocked, affectedIds));
  }

  return { classification, indirectlyBlocked, byDeadlock };
}

function classify(manager, processId, deadlocked, affectedIds) {
  if (deadlocked.has(processId)) {
    return ImpactClass.DEADLOCKED;
  }
  if (affectedIds.has(processId)) {
    return ImpactClass.INDIRECTLY_BLOCKED;
  }
  if (manager.getProcess(processId).state === 'BLOCKED') {
    return ImpactClass.WAITING;
  }
  return ImpactClass.ACTIVE;
}
