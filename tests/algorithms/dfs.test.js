import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dfs } from '../../src/algorithms/dfs.js';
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
    name: 'visits a single isolated vertex',
    vertices: ['A'],
    edges: [],
    start: 'A',
    order: ['A'],
    predecessors: [['A', null]],
    examinedEdges: 0,
  },
  {
    name: 'follows a linear graph',
    vertices: ['A', 'B', 'C', 'D'],
    edges: [['A', 'B'], ['B', 'C'], ['C', 'D']],
    start: 'A',
    order: ['A', 'B', 'C', 'D'],
    predecessors: [['A', null], ['B', 'A'], ['C', 'B'], ['D', 'C']],
    examinedEdges: 3,
  },
  {
    name: 'finishes each branch in recursive neighbor insertion order',
    vertices: ['A', 'B', 'C', 'D', 'E', 'F'],
    edges: [['A', 'C'], ['A', 'B'], ['C', 'F'], ['C', 'E'], ['B', 'D']],
    start: 'A',
    order: ['A', 'C', 'F', 'E', 'B', 'D'],
    predecessors: [
      ['A', null], ['C', 'A'], ['F', 'C'], ['E', 'C'], ['B', 'A'], ['D', 'B'],
    ],
    examinedEdges: 5,
  },
  {
    name: 'respects direction when starting inside a path',
    vertices: ['A', 'B', 'C'],
    edges: [['A', 'B'], ['B', 'C']],
    start: 'B',
    order: ['B', 'C'],
    predecessors: [['B', null], ['C', 'B']],
    examinedEdges: 1,
  },
  {
    name: 'handles cycles and counts edges to visited vertices',
    vertices: ['A', 'B', 'C'],
    edges: [['A', 'B'], ['B', 'C'], ['C', 'A'], ['C', 'B']],
    start: 'A',
    order: ['A', 'B', 'C'],
    predecessors: [['A', null], ['B', 'A'], ['C', 'B']],
    examinedEdges: 4,
  },
  {
    name: 'counts self-loops without revisiting their vertices',
    vertices: ['A', 'B'],
    edges: [['A', 'A'], ['A', 'B'], ['B', 'B']],
    start: 'A',
    order: ['A', 'B'],
    predecessors: [['A', null], ['B', 'A']],
    examinedEdges: 3,
  },
  {
    name: 'omits unreachable components from results and metrics',
    vertices: ['A', 'B', 'X', 'Y', 'Z'],
    edges: [['A', 'B'], ['X', 'Y'], ['Y', 'X'], ['Z', 'Z']],
    start: 'A',
    order: ['A', 'B'],
    predecessors: [['A', null], ['B', 'A']],
    examinedEdges: 1,
  },
  {
    name: 'preserves recursive predecessors across shared targets and cross edges',
    vertices: ['A', 'B', 'C', 'D'],
    edges: [['A', 'B'], ['A', 'C'], ['B', 'C'], ['B', 'D'], ['C', 'D']],
    start: 'A',
    order: ['A', 'B', 'C', 'D'],
    predecessors: [['A', null], ['B', 'A'], ['C', 'B'], ['D', 'C']],
    examinedEdges: 5,
  },
];

for (const scenario of scenarios) {
  test(`dfs ${scenario.name}`, () => {
    const graph = createGraph(scenario.vertices, scenario.edges);

    assert.deepEqual(dfs(graph, scenario.start), {
      order: scenario.order,
      predecessors: new Map(scenario.predecessors),
      visitedCount: scenario.order.length,
      examinedEdges: scenario.examinedEdges,
    });
  });
}

test('dfs rejects a missing start in an empty graph', () => {
  assert.throws(() => dfs(new DirectedGraph(), 'missing'), {
    name: 'Error',
    message: 'Vertex "missing" does not exist.',
  });
});

test('dfs rejects a missing start without adding it to the graph', () => {
  const graph = createGraph(['A'], [['A', 'A']]);

  assert.throws(() => dfs(graph, 'missing'), {
    name: 'Error',
    message: 'Vertex "missing" does not exist.',
  });
  assert.deepEqual(graph.getVertices(), ['A']);
  assert.deepEqual(graph.getEdges(), [['A', 'A']]);
});

test('dfs follows the graph contract for invalid start identifiers', () => {
  const graph = createGraph(['A']);

  for (const start of ['', ' ', '\t\n', null, undefined, 0, false, {}, [], Symbol('A')]) {
    assert.throws(() => dfs(graph, start), TypeError);
  }
  assert.deepEqual(graph.getVertices(), ['A']);
  assert.deepEqual(graph.getEdges(), []);
});

test('dfs traverses a 20000-vertex linear graph without call stack overflow', () => {
  const vertices = Array.from({ length: 20000 }, (_, index) => `v${index}`);
  const graph = createGraph(vertices);
  for (let index = 1; index < vertices.length; index += 1) {
    graph.addEdge(vertices[index - 1], vertices[index]);
  }

  const result = dfs(graph, vertices[0]);

  assert.deepEqual(result.order, vertices);
  assert.equal(result.visitedCount, vertices.length);
  assert.equal(result.examinedEdges, vertices.length - 1);
  assert.equal(result.predecessors.size, vertices.length);
  assert.equal(result.predecessors.get(vertices[0]), null);
  for (let index = 1; index < vertices.length; index += 1) {
    assert.equal(result.predecessors.get(vertices[index]), vertices[index - 1]);
  }
});

test('dfs preserves the original graph including neighbor insertion order', () => {
  const graph = createGraph(['A', 'B', 'C', 'isolated', 'X'], [
    ['A', 'C'], ['A', 'B'], ['B', 'A'], ['C', 'C'], ['X', 'X'],
  ]);
  const vertices = graph.getVertices();
  const edges = graph.getEdges();
  const neighbors = vertices.map(vertex => graph.getNeighbors(vertex));

  dfs(graph, 'A');

  assert.deepEqual(graph.getVertices(), vertices);
  assert.deepEqual(graph.getEdges(), edges);
  assert.deepEqual(vertices.map(vertex => graph.getNeighbors(vertex)), neighbors);
});

test('dfs returns independent results for successive starting vertices', () => {
  const graph = createGraph(['A', 'B', 'C'], [['A', 'B'], ['B', 'C']]);
  const first = dfs(graph, 'A');
  first.order.length = 0;
  first.predecessors.set('C', 'changed');

  assert.deepEqual(dfs(graph, 'B'), {
    order: ['B', 'C'],
    predecessors: new Map([['B', null], ['C', 'B']]),
    visitedCount: 2,
    examinedEdges: 1,
  });
  const repeated = dfs(graph, 'A');
  assert.deepEqual(repeated.order, ['A', 'B', 'C']);
  assert.equal(repeated.predecessors.get('C'), 'B');
  assert.deepEqual(graph.getEdges(), [['A', 'B'], ['B', 'C']]);
});
