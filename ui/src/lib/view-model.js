/**
 * Turn SimulationEngine snapshots into nodes and edges ready to draw.
 * Pure functions: the snapshot is never changed.
 */

function edgeKey(source, target) {
  return `${source}\u0000${target}`;
}

function cycleEdges(snapshot, pick) {
  const keys = new Set();

  for (const deadlock of snapshot.deadlocks) {
    const path = pick(deadlock);
    for (let index = 0; index + 1 < path.length; index += 1) {
      keys.add(edgeKey(path[index], path[index + 1]));
    }
  }

  return keys;
}

function classificationMap(snapshot) {
  return new Map(snapshot.classification.map(({ processId, classification }) => [
    processId, classification,
  ]));
}

function withReverse(edges) {
  const keys = new Set(edges.map(([source, target]) => edgeKey(source, target)));
  return (source, target) => keys.has(edgeKey(target, source));
}

/**
 * Allocation graph (RAG): processes and resources, allocations (R -> P) and
 * requests (P -> R). Edges of a deadlock's allocationCycle are marked inCycle.
 * @param {object} snapshot A SimulationEngine.getSnapshot() result.
 * @returns {{nodes: Array<{id: string, kind: string, label: string,
 *   className: string}>, edges: Array<{source: string, target: string,
 *   kind: string, inCycle: boolean, curved: boolean}>}}
 */
export function buildAllocationView(snapshot) {
  const resourceIds = new Set(snapshot.resources.map(({ id }) => id));
  const classes = classificationMap(snapshot);
  const inCycle = cycleEdges(snapshot, ({ allocationCycle }) => allocationCycle);
  const { vertices, edges } = snapshot.allocationGraph;
  const hasReverse = withReverse(edges);

  return {
    nodes: vertices.map((id) => (resourceIds.has(id)
      ? { id, kind: 'resource', label: id, className: 'resource' }
      : { id, kind: 'process', label: id, className: impactClassName(classes.get(id)) })),
    edges: edges.map(([source, target]) => ({
      source,
      target,
      kind: resourceIds.has(source) ? 'allocation' : 'request',
      inCycle: inCycle.has(edgeKey(source, target)),
      curved: hasReverse(source, target),
    })),
  };
}

/**
 * Wait-for graph (WFG): live processes only, colored by impact class.
 * @param {object} snapshot A SimulationEngine.getSnapshot() result.
 * @returns {{nodes: object[], edges: object[]}} Same shape as buildAllocationView.
 */
export function buildWaitForView(snapshot) {
  const classes = classificationMap(snapshot);
  const inCycle = cycleEdges(snapshot, ({ processes }) => [...processes, processes[0]]);
  const { vertices, edges } = snapshot.waitForGraph;
  const hasReverse = withReverse(edges);

  return {
    nodes: vertices.map((id) => ({
      id, kind: 'process', label: id, className: impactClassName(classes.get(id)),
    })),
    edges: edges.map(([source, target]) => ({
      source,
      target,
      kind: 'wait',
      inCycle: inCycle.has(edgeKey(source, target)),
      curved: hasReverse(source, target),
    })),
  };
}

/**
 * @param {string|undefined} impact An ImpactClass value.
 * @returns {string} A CSS class name, e.g. "impact-deadlocked".
 */
export function impactClassName(impact) {
  return `impact-${(impact ?? 'ACTIVE').toLowerCase().replaceAll('_', '-')}`;
}

/**
 * Counts shown in the metrics panel.
 * @param {object} snapshot
 * @param {object[]} history
 */
export function buildMetrics(snapshot, history) {
  const live = snapshot.processes
    .filter(({ state }) => state === 'ACTIVE' || state === 'BLOCKED');

  return {
    processes: snapshot.processes.length,
    liveProcesses: live.length,
    blocked: live.filter(({ state }) => state === 'BLOCKED').length,
    resources: snapshot.resources.length,
    allocated: snapshot.ownership.length,
    allocationEdges: snapshot.allocationGraph.edges.length,
    waitForEdges: snapshot.waitForGraph.edges.length,
    deadlocks: snapshot.deadlocks.length,
    indirectlyBlocked: snapshot.indirectlyBlocked.length,
    visitedCount: snapshot.metrics.visitedCount,
    examinedEdges: snapshot.metrics.examinedEdges,
    events: history.length,
  };
}

/**
 * Suggest the first identifier "<prefix><n>" (n >= 1) not used yet.
 * @param {string} prefix
 * @param {Iterable<string>} usedIds
 * @returns {string}
 */
export function nextFreeId(prefix, usedIds) {
  const used = new Set(usedIds);
  let number = 1;
  while (used.has(`${prefix}${number}`)) {
    number += 1;
  }
  return `${prefix}${number}`;
}
