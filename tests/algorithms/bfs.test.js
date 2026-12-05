import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bfs } from '../../src/algorithms/bfs.js';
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
    distances: [['A', 0]],
    predecessors: [['A', null]],
    examinedEdges: 0,
  },
  {
    name: 'follows a linear graph',
    vertices: ['A', 'B', 'C', 'D'],
    edges: [['A', 'B'], ['B', 'C'], ['C', 'D']],
    start: 'A',
    order: ['A', 'B', 'C', 'D'],
    distances: [['A', 0], ['B', 1], ['C', 2], ['D', 3]],
    predecessors: [['A', null], ['B', 'A'], ['C', 'B'], ['D', 'C']],
    examinedEdges: 3,
  },
  {
    name: 'visits branches by level and neighbor insertion order',
    vertices: ['A', 'B', 'C', 'D', 'E', 'F'],
    edges: [['A', 'C'], ['A', 'B'], ['C', 'F'], ['C', 'E'], ['B', 'D']],
    start: 'A',
    order: ['A', 'C', 'B', 'F', 'E', 'D'],
    distances: [['A', 0], ['C', 1], ['B', 1], ['F', 2], ['E', 2], ['D', 2]],
    predecessors: [
      ['A', null], ['C', 'A'], ['B', 'A'], ['F', 'C'], ['E', 'C'], ['D', 'B'],
    ],
    examinedEdges: 5,
  },
  {
    name: 'respects direction when starting inside a path',
    vertices: ['A', 'B', 'C'],
    edges: [['A', 'B'], ['B', 'C']],
    start: 'B',
    order: ['B', 'C'],
    distances: [['B', 0], ['C', 1]],
    predecessors: [['B', null], ['C', 'B']],
    examinedEdges: 1,
  },
  {
    name: 'handles cycles and counts edges to visited vertices',
    vertices: ['A', 'B', 'C'],
    edges: [['A', 'B'], ['B', 'C'], ['C', 'A'], ['C', 'B']],
    start: 'A',
    order: ['A', 'B', 'C'],
    distances: [['A', 0], ['B', 1], ['C', 2]],
    predecessors: [['A', null], ['B', 'A'], ['C', 'B']],
    examinedEdges: 4,
  },
  {
    name: 'counts self-loops without revisiting their vertices',
    vertices: ['A', 'B'],
    edges: [['A', 'A'], ['A', 'B'], ['B', 'B']],
    start: 'A',
    order: ['A', 'B'],
    distances: [['A', 0], ['B', 1]],
    predecessors: [['A', null], ['B', 'A']],
    examinedEdges: 3,
  },
  {
    name: 'omits unreachable components from results and metrics',
    vertices: ['A', 'B', 'X', 'Y', 'Z'],
    edges: [['A', 'B'], ['X', 'Y'], ['Y', 'X'], ['Z', 'Z']],
    start: 'A',
    order: ['A', 'B'],
    distances: [['A', 0], ['B', 1]],
    predecessors: [['A', null], ['B', 'A']],
    examinedEdges: 1,
  },
  {
    name: 'discovers shared targets once and keeps the first predecessor',
    vertices: ['A', 'B', 'C', 'D'],
    edges: [['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D']],
    start: 'A',
    order: ['A', 'B', 'C', 'D'],
    distances: [['A', 0], ['B', 1], ['C', 1], ['D', 2]],
    predecessors: [['A', null], ['B', 'A'], ['C', 'A'], ['D', 'B']],
    examinedEdges: 4,
  },
];

for (const scenario of scenarios) {
  test(`bfs ${scenario.name}`, () => {
    const graph = createGraph(scenario.vertices, scenario.edges);

    assert.deepEqual(bfs(graph, scenario.start), {
      order: scenario.order,
      distances: new Map(scenario.distances),
      predecessors: new Map(scenario.predecessors),
      visitedCount: scenario.order.length,
      examinedEdges: scenario.examinedEdges,
    });
  });
}

test('bfs keeps shortest distances when longer routes reach the same target', () => {
  const graph = createGraph(['A', 'B', 'C', 'D', 'E'], [
    ['A', 'B'], ['A', 'D'], ['B', 'C'], ['C', 'D'], ['D', 'E'],
  ]);

  assert.deepEqual(bfs(graph, 'A'), {
    order: ['A', 'B', 'D', 'C', 'E'],
    distances: new Map([['A', 0], ['B', 1], ['D', 1], ['C', 2], ['E', 2]]),
    predecessors: new Map([
      ['A', null], ['B', 'A'], ['D', 'A'], ['C', 'B'], ['E', 'D'],
    ]),
    visitedCount: 5,
    examinedEdges: 5,
  });
});

test('bfs rejects a missing start in an empty graph', () => {
  assert.throws(() => bfs(new DirectedGraph(), 'missing'), {
    name: 'Error',
    message: 'Vertex "missing" does not exist.',
  });
});

test('bfs rejects a missing start without adding it to the graph', () => {
  const graph = createGraph(['A'], [['A', 'A']]);

  assert.throws(() => bfs(graph, 'missing'), {
    name: 'Error',
    message: 'Vertex "missing" does not exist.',
  });
  assert.deepEqual(graph.getVertices(), ['A']);
  assert.deepEqual(graph.getEdges(), [['A', 'A']]);
});

test('bfs follows the graph contract for invalid start identifiers', () => {
  const graph = createGraph(['A']);

  for (const start of ['', ' ', '\t\n', null, undefined, 0, false, {}, [], Symbol('A')]) {
    assert.throws(() => bfs(graph, start), TypeError);
  }
  assert.deepEqual(graph.getVertices(), ['A']);
  assert.deepEqual(graph.getEdges(), []);
});

test('bfs preserves the original graph including neighbor insertion order', () => {
  const graph = createGraph(['A', 'B', 'C', 'isolated', 'X'], [
    ['A', 'C'], ['A', 'B'], ['B', 'A'], ['C', 'C'], ['X', 'X'],
  ]);
  const vertices = graph.getVertices();
  const edges = graph.getEdges();
  const neighbors = vertices.map(vertex => graph.getNeighbors(vertex));

  bfs(graph, 'A');

  assert.deepEqual(graph.getVertices(), vertices);
  assert.deepEqual(graph.getEdges(), edges);
  assert.deepEqual(vertices.map(vertex => graph.getNeighbors(vertex)), neighbors);
});

test('bfs returns independent results for successive starting vertices', () => {
  const graph = createGraph(['A', 'B', 'C'], [['A', 'B'], ['B', 'C']]);
  const first = bfs(graph, 'A');
  first.order.length = 0;
  first.distances.set('B', 99);
  first.predecessors.set('C', 'changed');

  assert.deepEqual(bfs(graph, 'B'), {
    order: ['B', 'C'],
    distances: new Map([['B', 0], ['C', 1]]),
    predecessors: new Map([['B', null], ['C', 'B']]),
    visitedCount: 2,
    examinedEdges: 1,
  });
  const repeated = bfs(graph, 'A');
  assert.deepEqual(repeated.order, ['A', 'B', 'C']);
  assert.equal(repeated.distances.get('B'), 1);
  assert.equal(repeated.predecessors.get('C'), 'B');
  assert.deepEqual(graph.getEdges(), [['A', 'B'], ['B', 'C']]);
});
