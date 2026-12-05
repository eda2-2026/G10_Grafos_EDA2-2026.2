import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DirectedGraph } from '../../src/structures/directed-graph.js';

test('starts with an empty graph', () => {
  const graph = new DirectedGraph();

  assert.equal(graph.vertexCount(), 0);
  assert.equal(graph.edgeCount(), 0);
  assert.deepEqual(graph.getVertices(), []);
  assert.deepEqual(graph.getEdges(), []);
  assert.equal(graph.hasVertex('A'), false);
  assert.equal(graph.hasEdge('A', 'B'), false);
});

test('keeps graph instances independent', () => {
  const first = new DirectedGraph();
  const second = new DirectedGraph();
  first.addVertex('A');
  first.addEdge('A', 'A');

  assert.deepEqual(second.getVertices(), []);
  assert.deepEqual(second.getEdges(), []);
});

test('adds isolated vertices in insertion order', () => {
  const graph = new DirectedGraph();

  assert.equal(graph.addVertex('B'), true);
  assert.equal(graph.addVertex('A'), true);
  assert.equal(graph.hasVertex('B'), true);
  assert.deepEqual(graph.getVertices(), ['B', 'A']);
  assert.deepEqual(graph.getNeighbors('B'), []);
  assert.equal(graph.vertexCount(), 2);
  assert.equal(graph.edgeCount(), 0);
});

test('ignores duplicate vertices without losing their edges', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');
  graph.addEdge('A', 'B');

  assert.equal(graph.addVertex('A'), false);
  assert.deepEqual(graph.getVertices(), ['A', 'B']);
  assert.deepEqual(graph.getNeighbors('A'), ['B']);
  assert.equal(graph.vertexCount(), 2);
  assert.equal(graph.edgeCount(), 1);
});

test('preserves vertex identifiers without normalization or coercion', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex(' A ');
  graph.addVertex('a');
  graph.addVertex('0');
  graph.addVertex('__proto__');

  assert.deepEqual(graph.getVertices(), ['A', ' A ', 'a', '0', '__proto__']);
  assert.equal(graph.vertexCount(), 5);
});

test('adds directed edges between existing vertices', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');

  assert.equal(graph.addEdge('A', 'B'), true);
  assert.equal(graph.hasEdge('A', 'B'), true);
  assert.equal(graph.hasEdge('B', 'A'), false);
  assert.deepEqual(graph.getNeighbors('A'), ['B']);
  assert.deepEqual(graph.getNeighbors('B'), []);
  assert.deepEqual(graph.getEdges(), [['A', 'B']]);
  assert.equal(graph.edgeCount(), 1);
});

test('ignores duplicate edges', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');
  graph.addEdge('A', 'B');

  assert.equal(graph.addEdge('A', 'B'), false);
  assert.deepEqual(graph.getNeighbors('A'), ['B']);
  assert.deepEqual(graph.getEdges(), [['A', 'B']]);
  assert.equal(graph.edgeCount(), 1);
});

test('stores opposite directions as distinct edges', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');
  graph.addEdge('A', 'B');
  graph.addEdge('B', 'A');

  assert.equal(graph.hasEdge('A', 'B'), true);
  assert.equal(graph.hasEdge('B', 'A'), true);
  assert.equal(graph.edgeCount(), 2);
});

test('returns neighbors in edge insertion order', () => {
  const graph = new DirectedGraph();
  for (const vertex of ['A', 'B', 'C', 'D']) {
    graph.addVertex(vertex);
  }
  graph.addEdge('A', 'D');
  graph.addEdge('A', 'B');
  graph.addEdge('C', 'A');

  assert.deepEqual(graph.getNeighbors('A'), ['D', 'B']);
  assert.deepEqual(graph.getNeighbors('B'), []);
  assert.deepEqual(graph.getNeighbors('C'), ['A']);
});

test('returns edges grouped by source and then neighbor insertion order', () => {
  const graph = new DirectedGraph();
  for (const vertex of ['A', 'B', 'C']) {
    graph.addVertex(vertex);
  }
  graph.addEdge('B', 'C');
  graph.addEdge('A', 'C');
  graph.addEdge('A', 'B');

  assert.deepEqual(graph.getEdges(), [['A', 'C'], ['A', 'B'], ['B', 'C']]);
});

test('does not expose its internal collections as public properties', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');

  assert.deepEqual(Reflect.ownKeys(graph), []);
});

test('returns independent vertex arrays', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  const vertices = graph.getVertices();
  vertices[0] = 'changed';
  vertices.push('injected');
  graph.addVertex('B');

  assert.deepEqual(graph.getVertices(), ['A', 'B']);
  assert.deepEqual(vertices, ['changed', 'injected']);
});

test('returns independent neighbor arrays', () => {
  const graph = new DirectedGraph();
  for (const vertex of ['A', 'B', 'C']) {
    graph.addVertex(vertex);
  }
  graph.addEdge('A', 'B');
  const neighbors = graph.getNeighbors('A');
  neighbors[0] = 'changed';
  neighbors.push('injected');
  graph.addEdge('A', 'C');

  assert.deepEqual(graph.getNeighbors('A'), ['B', 'C']);
  assert.deepEqual(neighbors, ['changed', 'injected']);
});

test('returns independent edge arrays including each pair', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');
  graph.addEdge('A', 'B');
  const edges = graph.getEdges();
  edges[0][0] = 'changed source';
  edges[0][1] = 'changed target';
  edges.push(['injected', 'edge']);
  graph.addEdge('B', 'A');

  assert.deepEqual(graph.getEdges(), [['A', 'B'], ['B', 'A']]);
  assert.deepEqual(edges, [['changed source', 'changed target'], ['injected', 'edge']]);
});

test('removes only the requested edge direction', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');
  graph.addEdge('A', 'B');
  graph.addEdge('B', 'A');

  assert.equal(graph.removeEdge('A', 'B'), true);
  assert.equal(graph.hasEdge('A', 'B'), false);
  assert.equal(graph.hasEdge('B', 'A'), true);
  assert.deepEqual(graph.getNeighbors('A'), []);
  assert.equal(graph.vertexCount(), 2);
  assert.equal(graph.edgeCount(), 1);
});

test('returns false when removing an absent edge between existing vertices', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');

  assert.equal(graph.removeEdge('A', 'B'), false);
  graph.addEdge('A', 'B');
  assert.equal(graph.removeEdge('A', 'B'), true);
  assert.equal(graph.removeEdge('A', 'B'), false);
  assert.equal(graph.edgeCount(), 0);
});

test('removes isolated vertices without changing other vertices', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');

  assert.equal(graph.removeVertex('A'), true);
  assert.equal(graph.hasVertex('A'), false);
  assert.deepEqual(graph.getVertices(), ['B']);
  assert.equal(graph.vertexCount(), 1);
  assert.equal(graph.edgeCount(), 0);
});

test('removes all incoming and outgoing edges while preserving unrelated edges', () => {
  const graph = new DirectedGraph();
  for (const vertex of ['A', 'B', 'C', 'D', 'E']) {
    graph.addVertex(vertex);
  }
  for (const [source, target] of [
    ['A', 'B'], ['B', 'A'], ['B', 'C'], ['C', 'B'], ['B', 'B'],
    ['D', 'B'], ['D', 'E'], ['C', 'C'],
  ]) {
    graph.addEdge(source, target);
  }

  assert.equal(graph.removeVertex('B'), true);
  assert.deepEqual(graph.getVertices(), ['A', 'C', 'D', 'E']);
  assert.deepEqual(graph.getEdges(), [['C', 'C'], ['D', 'E']]);
  assert.deepEqual(graph.getNeighbors('A'), []);
  assert.deepEqual(graph.getNeighbors('C'), ['C']);
  assert.deepEqual(graph.getNeighbors('D'), ['E']);
  assert.equal(graph.hasEdge('A', 'B'), false);
  assert.equal(graph.hasEdge('B', 'C'), false);
  assert.equal(graph.vertexCount(), 4);
  assert.equal(graph.edgeCount(), 2);
});

test('readding a removed vertex does not restore old edges', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addVertex('B');
  graph.addEdge('A', 'B');
  graph.addEdge('B', 'A');
  graph.removeVertex('A');

  assert.equal(graph.addVertex('A'), true);
  assert.deepEqual(graph.getVertices(), ['B', 'A']);
  assert.deepEqual(graph.getNeighbors('A'), []);
  assert.deepEqual(graph.getNeighbors('B'), []);
  assert.equal(graph.edgeCount(), 0);
});

test('supports disconnected components and isolated vertices', () => {
  const graph = new DirectedGraph();
  for (const vertex of ['A', 'B', 'C', 'D', 'E']) {
    graph.addVertex(vertex);
  }
  graph.addEdge('A', 'B');
  graph.addEdge('C', 'D');

  assert.deepEqual(graph.getEdges(), [['A', 'B'], ['C', 'D']]);
  assert.deepEqual(graph.getNeighbors('E'), []);
  assert.equal(graph.hasEdge('B', 'C'), false);
  assert.equal(graph.vertexCount(), 5);
  assert.equal(graph.edgeCount(), 2);
});

test('supports a directed cycle', () => {
  const graph = new DirectedGraph();
  for (const vertex of ['A', 'B', 'C']) {
    graph.addVertex(vertex);
  }
  graph.addEdge('A', 'B');
  graph.addEdge('B', 'C');
  graph.addEdge('C', 'A');

  assert.deepEqual(graph.getEdges(), [['A', 'B'], ['B', 'C'], ['C', 'A']]);
  assert.deepEqual(graph.getNeighbors('C'), ['A']);
  assert.equal(graph.edgeCount(), 3);
});

test('supports self-loops without counting duplicates', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');

  assert.equal(graph.addEdge('A', 'A'), true);
  assert.equal(graph.addEdge('A', 'A'), false);
  assert.equal(graph.hasEdge('A', 'A'), true);
  assert.deepEqual(graph.getNeighbors('A'), ['A']);
  assert.deepEqual(graph.getEdges(), [['A', 'A']]);
  assert.equal(graph.vertexCount(), 1);
  assert.equal(graph.edgeCount(), 1);

  assert.equal(graph.removeEdge('A', 'A'), true);
  assert.equal(graph.hasVertex('A'), true);
  assert.equal(graph.edgeCount(), 0);
});

test('removes a vertex with a self-loop exactly once', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addEdge('A', 'A');
  graph.removeVertex('A');

  assert.equal(graph.vertexCount(), 0);
  assert.equal(graph.edgeCount(), 0);
  assert.deepEqual(graph.getEdges(), []);
});

test('keeps counts correct throughout successive mutations', () => {
  const graph = new DirectedGraph();
  for (const vertex of ['A', 'B', 'C']) {
    graph.addVertex(vertex);
  }
  graph.addEdge('A', 'B');
  graph.addEdge('B', 'C');
  graph.addEdge('C', 'A');
  graph.addEdge('C', 'C');
  assert.equal(graph.vertexCount(), 3);
  assert.equal(graph.edgeCount(), 4);

  graph.removeEdge('A', 'B');
  assert.equal(graph.edgeCount(), 3);
  graph.removeVertex('C');
  assert.equal(graph.vertexCount(), 2);
  assert.equal(graph.edgeCount(), 0);
  graph.removeVertex('A');
  graph.removeVertex('B');
  assert.equal(graph.vertexCount(), 0);
  assert.equal(graph.edgeCount(), 0);
});

test('rejects querying neighbors of a missing vertex', () => {
  const graph = new DirectedGraph();

  assert.throws(() => graph.getNeighbors('missing'), {
    name: 'Error',
    message: 'Vertex "missing" does not exist.',
  });
});

test('rejects removing a missing vertex without changing the graph', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');
  graph.addEdge('A', 'A');

  assert.throws(() => graph.removeVertex('missing'), {
    name: 'Error',
    message: 'Vertex "missing" does not exist.',
  });
  assert.deepEqual(graph.getVertices(), ['A']);
  assert.deepEqual(graph.getEdges(), [['A', 'A']]);
});

for (const method of ['addEdge', 'removeEdge']) {
  for (const [source, target] of [
    ['missing', 'A'], ['A', 'missing'], ['missing', 'also missing'],
  ]) {
    test(`${method} rejects missing vertices (${source} -> ${target}) without mutation`, () => {
      const graph = new DirectedGraph();
      graph.addVertex('A');
      graph.addVertex('B');
      graph.addEdge('A', 'B');

      assert.throws(() => graph[method](source, target), {
        name: 'Error',
        message: 'Vertex "missing" does not exist.',
      });
      assert.deepEqual(graph.getVertices(), ['A', 'B']);
      assert.deepEqual(graph.getEdges(), [['A', 'B']]);
      assert.equal(graph.vertexCount(), 2);
      assert.equal(graph.edgeCount(), 1);
    });
  }
}

test('edge existence queries return false for missing vertices', () => {
  const graph = new DirectedGraph();
  graph.addVertex('A');

  assert.equal(graph.hasEdge('missing', 'A'), false);
  assert.equal(graph.hasEdge('A', 'missing'), false);
  assert.equal(graph.hasEdge('missing', 'also missing'), false);
});

const invalidIdentifiers = [
  '', ' ', '\t\n', null, undefined, 0, 42, NaN, true, false,
  {}, [], new String('A'), Symbol('A'), 1n, () => 'A',
];

for (const method of ['addVertex', 'removeVertex', 'hasVertex', 'getNeighbors']) {
  test(`${method} rejects invalid identifiers without mutation`, () => {
    const graph = new DirectedGraph();
    graph.addVertex('A');
    graph.addEdge('A', 'A');

    for (const vertex of invalidIdentifiers) {
      assert.throws(() => graph[method](vertex), TypeError);
    }

    assert.deepEqual(graph.getVertices(), ['A']);
    assert.deepEqual(graph.getEdges(), [['A', 'A']]);
  });
}

for (const method of ['addEdge', 'removeEdge', 'hasEdge']) {
  test(`${method} rejects invalid identifiers in either endpoint without mutation`, () => {
    const graph = new DirectedGraph();
    graph.addVertex('A');
    graph.addEdge('A', 'A');

    for (const vertex of invalidIdentifiers) {
      assert.throws(() => graph[method](vertex, 'A'), TypeError);
      assert.throws(() => graph[method]('A', vertex), TypeError);
    }

    assert.deepEqual(graph.getVertices(), ['A']);
    assert.deepEqual(graph.getEdges(), [['A', 'A']]);
  });
}
