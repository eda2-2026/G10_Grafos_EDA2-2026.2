import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { bfs } from '../src/algorithms/bfs.js';
import { dfs } from '../src/algorithms/dfs.js';
import { reverseGraph } from '../src/algorithms/reverse-graph.js';
import { findCycles } from '../src/algorithms/cycle-detection.js';
import { buildWaitForGraph, getLiveProcessIds } from '../src/deadlock/wait-for-graph.js';
import { detectDeadlocks } from '../src/deadlock/deadlock-detector.js';
import { analyzeImpact } from '../src/deadlock/impact-analysis.js';
import { resolveDeadlocks, ResolutionStrategy } from '../src/deadlock/deadlock-resolver.js';
import { SimulationEngine } from '../src/simulation/simulator.js';
import {
  buildManager, cascadeOperations, fanOperations, pairsOperations, randomGraph, ringOperations,
} from './generators.js';

/**
 * Benchmarks dos algoritmos e do pipeline de deadlocks.
 *
 * Uso: npm run bench            imprime as tabelas
 *      npm run bench -- --write  também grava docs/benchmarks.md
 *
 * Cada medição: entradas montadas fora do cronômetro, 2 execuções de aquecimento
 * e mediana de 7 execuções. A razão t(n)/t(n/2) fica perto de 2 para custo
 * linear e perto de 4 para custo quadrático.
 */

const RUNS = 7;
const WARMUP = 2;
const LINEAR = [1000, 2000, 4000, 8000, 16000, 32000, 64000];
const QUADRATIC = [500, 1000, 2000, 4000];

const graphSize = (graph) => ({ vertices: graph.vertexCount(), edges: graph.edgeCount() });
const managerSize = (manager) => graphSize(manager.getAllocationGraph());

const engineOperation = (engine, operation) => {
  switch (operation.type) {
    case 'createProcess': return engine.createProcess(operation.options);
    case 'createResource': return engine.createResource(operation.options);
    default: return engine.requestResource(operation.processId, operation.resourceId);
  }
};

/**
 * Cada caso define setup(n) -> {input, size}, que roda fora do cronômetro, e
 * run(input), que é medido. Casos que alteram a entrada recebem uma cópia nova
 * a cada execução (fresh: true).
 */
const cases = [
  {
    name: 'BFS', expected: 'O(V + E)', input: 'grafo aleatório, 3 arestas por vértice', sizes: LINEAR,
    setup: (n) => { const graph = randomGraph(n, 3, n); return { input: graph, size: graphSize(graph) }; },
    run: (graph) => bfs(graph, 'V0'),
  },
  {
    name: 'DFS', expected: 'O(V + E)', input: 'grafo aleatório, 3 arestas por vértice', sizes: LINEAR,
    setup: (n) => { const graph = randomGraph(n, 3, n); return { input: graph, size: graphSize(graph) }; },
    run: (graph) => dfs(graph, 'V0'),
  },
  {
    name: 'Grafo reverso', expected: 'O(V + E)', input: 'grafo aleatório, 3 arestas por vértice', sizes: LINEAR,
    setup: (n) => { const graph = randomGraph(n, 3, n); return { input: graph, size: graphSize(graph) }; },
    run: (graph) => reverseGraph(graph),
  },
  {
    name: 'Detecção de ciclos (findCycles)', expected: 'O(V + E)', input: 'grafo de espera de n/2 pares em deadlock', sizes: LINEAR,
    setup: (n) => {
      const graph = detectDeadlocks(buildManager(pairsOperations(n / 2))).waitForGraph;
      return { input: graph, size: graphSize(graph) };
    },
    run: (graph) => findCycles(graph),
  },
  {
    name: 'Construção do grafo de espera', expected: 'O(V + E)', input: 'anel com n processos', sizes: LINEAR,
    setup: (n) => {
      const manager = buildManager(ringOperations(n));
      return { input: [manager.getAllocationGraph(), getLiveProcessIds(manager)], size: managerSize(manager) };
    },
    run: ([graph, ids]) => buildWaitForGraph(graph, ids),
  },
  {
    name: 'detectDeadlocks', expected: 'O(V + E)', input: 'anel com n processos (1 ciclo de tamanho n)', sizes: LINEAR,
    setup: (n) => { const manager = buildManager(ringOperations(n)); return { input: manager, size: managerSize(manager) }; },
    run: (manager) => detectDeadlocks(manager),
  },
  {
    name: 'detectDeadlocks', expected: 'O(V + E)', input: 'n/2 pares em deadlock', sizes: LINEAR,
    setup: (n) => { const manager = buildManager(pairsOperations(n / 2)); return { input: manager, size: managerSize(manager) }; },
    run: (manager) => detectDeadlocks(manager),
  },
  {
    name: 'analyzeImpact', expected: 'O(V + E + S), S = n', input: 'leque: n dependentes à distância 1', sizes: LINEAR,
    setup: (n) => {
      const manager = buildManager(fanOperations(n));
      return { input: [manager, detectDeadlocks(manager)], size: managerSize(manager) };
    },
    run: ([manager, report]) => analyzeImpact(manager, report),
  },
  {
    name: 'analyzeImpact', expected: 'O(V + E + S), S ≈ n²/2', input: 'cascata: cadeia de n dependentes', sizes: QUADRATIC,
    setup: (n) => {
      const manager = buildManager(cascadeOperations(n));
      return { input: [manager, detectDeadlocks(manager)], size: managerSize(manager) };
    },
    run: ([manager, report]) => analyzeImpact(manager, report),
  },
  {
    name: 'resolveDeadlocks (LOWEST_PRIORITY)', expected: 'O(V + E)', input: 'anel com n processos (1 vítima)', sizes: LINEAR, fresh: true,
    setup: (n) => { const manager = buildManager(ringOperations(n)); return { input: manager, size: managerSize(manager) }; },
    run: (manager) => resolveDeadlocks(manager, { strategy: ResolutionStrategy.LOWEST_PRIORITY }),
  },
  {
    name: 'resolveDeadlocks (LOWEST_PRIORITY)', expected: 'O(k · (V + E)), k = n/2', input: 'n/2 pares (n/2 vítimas)', sizes: QUADRATIC, fresh: true,
    setup: (n) => { const manager = buildManager(pairsOperations(n / 2)); return { input: manager, size: managerSize(manager) }; },
    run: (manager) => resolveDeadlocks(manager, { strategy: ResolutionStrategy.LOWEST_PRIORITY }),
  },
  {
    name: 'SimulationEngine: montar o cenário', expected: 'O(n · (V + E))', input: 'anel com n processos, operação por operação', sizes: [100, 200, 400, 800], fresh: true,
    setup: (n) => {
      const operations = ringOperations(n);
      return { input: operations, size: managerSize(buildManager(operations)) };
    },
    run: (operations) => {
      const engine = new SimulationEngine();
      operations.forEach((operation) => engineOperation(engine, operation));
    },
  },
];

function measure(testCase, n) {
  const total = WARMUP + RUNS;
  const inputs = testCase.fresh
    ? Array.from({ length: total }, () => testCase.setup(n))
    : Array(total).fill(testCase.setup(n));
  const times = [];

  inputs.forEach(({ input }, index) => {
    const start = performance.now();
    testCase.run(input);
    const elapsed = performance.now() - start;
    if (index >= WARMUP) {
      times.push(elapsed);
    }
  });

  times.sort((a, b) => a - b);
  return { ...inputs[0].size, median: times[Math.floor(RUNS / 2)] };
}

const format = (value) => (value < 10 ? value.toFixed(3) : value.toFixed(1));

function table(testCase) {
  const lines = [
    `### ${testCase.name}`,
    '',
    `Entrada: ${testCase.input}. Complexidade esperada: ${testCase.expected}.`,
    '',
    '| n | V | E | mediana (ms) | razão |',
    '|---:|---:|---:|---:|---:|',
  ];
  let previous = null;

  for (const n of testCase.sizes) {
    const { vertices, edges, median } = measure(testCase, n);
    const ratio = previous === null ? '—' : (median / previous).toFixed(2);
    lines.push(`| ${n} | ${vertices} | ${edges} | ${format(median)} | ${ratio} |`);
    previous = median;
  }

  return lines.join('\n');
}

const header = [
  '# Benchmarks',
  '',
  'Gerado por `npm run bench -- --write`. Apenas rode o comando.',
].join('\n');

const sections = [];
console.log(`${header}\n`);
for (const testCase of cases) {
  const section = table(testCase);
  sections.push(section);
  console.log(`${section}\n`);
}

if (process.argv.includes('--write')) {
  const target = fileURLToPath(new URL('../docs/benchmarks.md', import.meta.url));
  writeFileSync(target, `${header}\n\n${sections.join('\n\n')}\n`);
  console.log(`Gravado em ${target}`);
}
