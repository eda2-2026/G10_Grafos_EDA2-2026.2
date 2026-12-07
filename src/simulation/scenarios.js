import { ResolutionStrategy } from '../deadlock/deadlock-resolver.js';

function setup(processes, resources) {
  return [
    ...processes.map(process => {
      const options = typeof process === 'string' ? { id: process } : process;
      return { type: 'createProcess', options: { name: `Process ${options.id}`, ...options } };
    }),
    ...resources.map(id => ({ type: 'createResource', options: { id, name: `Resource ${id}` } })),
  ];
}

function request(processId, resourceId) {
  return { type: 'requestResource', processId, resourceId };
}

function circularWait(processes, resources) {
  return [
    ...processes.map((id, index) => request(id, resources[index])),
    ...processes.map((id, index) => request(id, resources[(index + 1) % resources.length])),
  ];
}

function simpleDeadlock() {
  return [
    ...setup(['P1', 'P2'], ['R1', 'R2']),
    ...circularWait(['P1', 'P2'], ['R1', 'R2']),
  ];
}

const scenarios = [
  {
    id: 'normal-execution',
    name: 'Normal execution',
    description: 'Processes acquire and release a resource without waiting.',
    operations: [
      ...setup(['P1', 'P2'], ['R1']),
      request('P1', 'R1'),
      { type: 'releaseResource', processId: 'P1', resourceId: 'R1' },
      request('P2', 'R1'),
      { type: 'releaseResource', processId: 'P2', resourceId: 'R1' },
      { type: 'completeProcess', processId: 'P1' },
      { type: 'completeProcess', processId: 'P2' },
    ],
  },
  {
    id: 'temporary-wait',
    name: 'Temporary waiting',
    description: 'One process waits for an occupied resource without a cycle.',
    operations: [...setup(['P1', 'P2'], ['R1']), request('P1', 'R1'), request('P2', 'R1')],
  },
  {
    id: 'simple-deadlock',
    name: 'Simple deadlock',
    description: 'Two processes wait for each other.',
    operations: simpleDeadlock(),
  },
  {
    id: 'complex-deadlock',
    name: 'Complex deadlock',
    description: 'Three processes form a circular wait.',
    operations: [
      ...setup(['P1', 'P2', 'P3'], ['R1', 'R2', 'R3']),
      ...circularWait(['P1', 'P2', 'P3'], ['R1', 'R2', 'R3']),
    ],
  },
  {
    id: 'multiple-deadlocks',
    name: 'Multiple deadlocks',
    description: 'Two independent process pairs form deadlocks.',
    operations: [
      ...setup(['P1', 'P2', 'P3', 'P4'], ['R1', 'R2', 'R3', 'R4']),
      ...circularWait(['P1', 'P2'], ['R1', 'R2']),
      ...circularWait(['P3', 'P4'], ['R3', 'R4']),
    ],
  },
  {
    id: 'cascading-block',
    name: 'Cascading block',
    description: 'Two additional processes depend on a deadlock at distances 1 and 2.',
    operations: [
      ...setup(['P1', 'P2', 'P3', 'P4'], ['R1', 'R2', 'R3']),
      ...circularWait(['P1', 'P2'], ['R1', 'R2']),
      request('P3', 'R3'), request('P3', 'R1'), request('P4', 'R3'),
    ],
  },
  {
    id: 'recovery',
    name: 'Recovery',
    description: 'A two-process deadlock is explicitly resolved by lowest priority.',
    operations: [
      ...simpleDeadlock(),
      { type: 'resolveDeadlocks', options: { strategy: ResolutionStrategy.LOWEST_PRIORITY } },
    ],
  },
  {
    id: 'strategy-comparison',
    name: 'Strategy comparison',
    description: 'Each automatic strategy chooses a different victim in independent copies.',
    operations: [
      ...setup([
        { id: 'P1', priority: 1 }, { id: 'P2', priority: 5 }, { id: 'P3', priority: 9 },
      ], ['R1', 'R2', 'R3', 'R4', 'R5']),
      request('P1', 'R4'), request('P3', 'R5'),
      ...circularWait(['P1', 'P2', 'P3'], ['R1', 'R2', 'R3']),
      { type: 'compareStrategies' },
    ],
  },
];

/** @returns {Array<{id: string, name: string, description: string, totalSteps: number}>} Metadados novos. */
export function listScenarios() {
  return scenarios.map(({ id, name, description, operations }) => ({
    id, name, description, totalSteps: operations.length,
  }));
}

/**
 * @param {string} id Identificador exato de um cenário retornado por listScenarios().
 * @returns {{id: string, name: string, description: string, operations: object[]}} Cópia profunda.
 * @throws {TypeError} Se o identificador for inválido.
 * @throws {Error} Se o cenário não existir.
 */
export function getScenario(id) {
  if (typeof id !== 'string' || id.trim().length === 0) {
    throw new TypeError('Scenario id must be a non-empty string.');
  }
  const scenario = scenarios.find(candidate => candidate.id === id);
  if (scenario === undefined) {
    throw new Error(`Scenario "${id}" does not exist.`);
  }
  return structuredClone(scenario);
}
