import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findCycles } from '../../src/algorithms/cycle-detection.js';
import { DirectedGraph } from '../../src/structures/directed-graph.js';

function createGraph(vertices, edges = []) {
  const graph = new DirectedGraph();
  for (const vertex of vertices) {
    graph.addVertex(vertex);
  }
  for (const [source, target] of edges) {
    graph.addEdge(source, target);
  }
  return graph;
}

const scenarios = [
  {
    name: 'finds nothing in an empty graph',
    vertices: [],
    edges: [],
    cycles: [],
    visitedCount: 0,
    examinedEdges: 0,
  },
  {
    name: 'finds nothing in isolated vertices',
    vertices: ['A', 'B'],
    edges: [],
    cycles: [],
    visitedCount: 2,
    examinedEdges: 0,
  },
  {
    name: 'finds nothing in a DAG with shared descendants',
    vertices: ['A', 'B', 'C', 'D'],
    edges: [['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D']],
    cycles: [],
    visitedCount: 4,
    examinedEdges: 4,
  },
  {
    name: 'reports a self-loop as a one-vertex cycle',
    vertices: ['A', 'B'],
    edges: [['A', 'B'], ['B', 'B']],
    cycles: [['B']],
    visitedCount: 2,
    examinedEdges: 2,
  },
  {
    name: 'finds a two-vertex cycle',
    vertices: ['A', 'B'],
    edges: [['A', 'B'], ['B', 'A']],
    cycles: [['A', 'B']],
    visitedCount: 2,
    examinedEdges: 2,
  },
  {
    name: 'finds a three-vertex cycle starting where the back edge points',
    vertices: ['X', 'A', 'B', 'C'],
    edges: [['X', 'A'], ['A', 'B'], ['B', 'C'], ['C', 'A']],
    cycles: [['A', 'B', 'C']],
    visitedCount: 4,
    examinedEdges: 4,
  },
  {
    name: 'finds disjoint cycles in different components',
    vertices: ['A', 'B', 'C', 'D', 'E'],
    edges: [['A', 'B'], ['B', 'A'], ['C', 'D'], ['D', 'E'], ['E', 'C']],
    cycles: [['A', 'B'], ['C', 'D', 'E']],
    visitedCount: 5,
    examinedEdges: 5,
  },
  {
    name: 'finds a cycle reachable only from a later root',
    vertices: ['A', 'B', 'C'],
    edges: [['C', 'B'], ['B', 'C']],
    cycles: [['B', 'C']],
    visitedCount: 3,
    examinedEdges: 2,
  },
  {
    name: 'does not report cross edges into finished vertices as cycles',
    vertices: ['A', 'B', 'C'],
    edges: [['A', 'B'], ['C', 'B']],
    cycles: [],
    visitedCount: 3,
    examinedEdges: 2,
  },
  {
    name: 'reports one cycle per back edge in general graphs',
    vertices: ['A', 'B', 'C'],
    edges: [['A', 'B'], ['B', 'C'], ['C', 'A'], ['C', 'B']],
    cycles: [['A', 'B', 'C'], ['B', 'C']],
    visitedCount: 3,
    examinedEdges: 4,
  },
];

for (const scenario of scenarios) {
  test(`findCycles ${scenario.name}`, () => {
    const graph = createGraph(scenario.vertices, scenario.edges);
    const result = findCycles(graph);

    assert.deepEqual(result, {
      hasCycle: scenario.cycles.length > 0,
      cycles: scenario.cycles,
      visitedCount: scenario.visitedCount,
      examinedEdges: scenario.examinedEdges,
    });
  });
}

test('findCycles does not change the graph', () => {
  const graph = createGraph(['A', 'B', 'C'], [['A', 'B'], ['B', 'C'], ['C', 'A']]);

  findCycles(graph);

  assert.deepEqual(graph.getVertices(), ['A', 'B', 'C']);
  assert.deepEqual(graph.getEdges(), [['A', 'B'], ['B', 'C'], ['C', 'A']]);
});

test('findCycles returns fresh collections on every call', () => {
  const graph = createGraph(['A', 'B'], [['A', 'B'], ['B', 'A']]);
  const first = findCycles(graph);
  first.cycles[0].push('X');

  assert.deepEqual(findCycles(graph).cycles, [['A', 'B']]);
});

test('findCycles finds a 20000-vertex cycle without call stack overflow', () => {
  const vertices = Array.from({ length: 20000 }, (_, index) => `v${index}`);
  const edges = vertices.map((vertex, index) => [vertex, vertices[(index + 1) % vertices.length]]);
  const result = findCycles(createGraph(vertices, edges));

  assert.equal(result.cycles.length, 1);
  assert.deepEqual(result.cycles[0], vertices);
  assert.equal(result.visitedCount, 20000);
  assert.equal(result.examinedEdges, 20000);
});
