import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reverseGraph } from '../../src/algorithms/reverse-graph.js';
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

function edgeKeys(graph) {
  return graph.getEdges().map(edge => JSON.stringify(edge)).sort();
}

const scenarios = [
  {
    name: 'handles an empty graph',
    vertices: [],
    edges: [],
    reversedEdges: [],
  },
  {
    name: 'preserves isolated vertices and their insertion order',
    vertices: ['C', 'A', 'B'],
    edges: [],
    reversedEdges: [],
  },
  {
    name: 'reverses a single edge',
    vertices: ['A', 'B'],
    edges: [['A', 'B']],
    reversedEdges: [['B', 'A']],
  },
  {
    name: 'reverses multiple edges',
    vertices: ['A', 'B', 'C', 'D'],
    edges: [['A', 'B'], ['B', 'C'], ['A', 'D']],
    reversedEdges: [['B', 'A'], ['C', 'B'], ['D', 'A']],
  },
  {
    name: 'reverses a cycle while preserving both directions of a pair',
    vertices: ['A', 'B', 'C'],
    edges: [['A', 'B'], ['B', 'A'], ['B', 'C'], ['C', 'A']],
    reversedEdges: [['B', 'A'], ['A', 'B'], ['C', 'B'], ['A', 'C']],
  },
  {
    name: 'preserves self-loops',
    vertices: ['A', 'B'],
    edges: [['A', 'A'], ['A', 'B'], ['B', 'B']],
    reversedEdges: [['A', 'A'], ['B', 'A'], ['B', 'B']],
  },
  {
    name: 'preserves disconnected components and an isolated vertex',
    vertices: ['A', 'B', 'C', 'D', 'isolated'],
    edges: [['A', 'B'], ['C', 'D']],
    reversedEdges: [['B', 'A'], ['D', 'C']],
  },
  {
    name: 'preserves identifiers exactly without normalization',
    vertices: [' A ', 'A', '__proto__'],
    edges: [[' A ', 'A'], ['A', '__proto__']],
    reversedEdges: [['A', ' A '], ['__proto__', 'A']],
  },
];

for (const scenario of scenarios) {
  test(`reverseGraph ${scenario.name}`, () => {
    const graph = createGraph(scenario.vertices, scenario.edges);
    const reversed = reverseGraph(graph);

    assert.ok(reversed instanceof DirectedGraph);
    assert.notStrictEqual(reversed, graph);
    assert.deepEqual(reversed.getVertices(), scenario.vertices);
    assert.deepEqual(
      edgeKeys(reversed),
      scenario.reversedEdges.map(edge => JSON.stringify(edge)).sort(),
    );
    assert.equal(reversed.vertexCount(), graph.vertexCount());
    assert.equal(reversed.edgeCount(), graph.edgeCount());
  });
}

test('reverseGraph leaves the original graph and neighbor order unchanged', () => {
  const graph = createGraph(['A', 'B', 'C', 'isolated'], [
    ['A', 'C'], ['A', 'B'], ['C', 'A'], ['B', 'B'],
  ]);
  const vertices = graph.getVertices();
  const edges = graph.getEdges();
  const neighbors = vertices.map(vertex => graph.getNeighbors(vertex));

  reverseGraph(graph);

  assert.deepEqual(graph.getVertices(), vertices);
  assert.deepEqual(graph.getEdges(), edges);
  assert.deepEqual(vertices.map(vertex => graph.getNeighbors(vertex)), neighbors);
});

test('reverseGraph result mutations do not affect the original graph', () => {
  const graph = createGraph(['A', 'B', 'C'], [['A', 'B'], ['B', 'C']]);
  const reversed = reverseGraph(graph);
  reversed.removeEdge('B', 'A');
  reversed.removeVertex('C');
  reversed.addVertex('D');
  reversed.addEdge('A', 'D');

  assert.deepEqual(graph.getVertices(), ['A', 'B', 'C']);
  assert.deepEqual(graph.getEdges(), [['A', 'B'], ['B', 'C']]);
  assert.equal(graph.vertexCount(), 3);
  assert.equal(graph.edgeCount(), 2);
});

test('reverseGraph result is independent of subsequent original graph mutations', () => {
  const graph = createGraph(['A', 'B', 'C'], [['A', 'B'], ['B', 'C']]);
  const reversed = reverseGraph(graph);
  graph.removeEdge('A', 'B');
  graph.removeVertex('C');
  graph.addVertex('D');
  graph.addEdge('D', 'A');

  assert.deepEqual(reversed.getVertices(), ['A', 'B', 'C']);
  assert.deepEqual(reversed.getEdges(), [['B', 'A'], ['C', 'B']]);
  assert.equal(reversed.vertexCount(), 3);
  assert.equal(reversed.edgeCount(), 2);
});

test('reverseGraph applied twice restores structure regardless of neighbor order', () => {
  const graph = createGraph(['A', 'B', 'C', 'D', 'isolated'], [
    ['A', 'D'], ['A', 'B'], ['B', 'C'], ['C', 'A'], ['C', 'C'], ['D', 'B'],
  ]);
  const restored = reverseGraph(reverseGraph(graph));

  assert.notStrictEqual(restored, graph);
  assert.deepEqual(restored.getVertices(), graph.getVertices());
  assert.deepEqual(edgeKeys(restored), edgeKeys(graph));
  assert.equal(restored.vertexCount(), graph.vertexCount());
  assert.equal(restored.edgeCount(), graph.edgeCount());
});
