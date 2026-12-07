import { bfs } from '../algorithms/bfs.js';
import { reverseGraph } from '../algorithms/reverse-graph.js';
import { detectDeadlocks } from './deadlock-detector.js';

/** Classificação do impacto de deadlocks sobre um processo vivo. Todos os valores são imutáveis. */
export const ImpactClass = Object.freeze({
  DEADLOCKED: 'DEADLOCKED',
  INDIRECTLY_BLOCKED: 'INDIRECTLY_BLOCKED',
  WAITING: 'WAITING',
  ACTIVE: 'ACTIVE',
});

/**
 * Encontra processos bloqueados indiretamente por cada deadlock e classifica
 * todos os processos vivos. O gerenciador e o relatório não são modificados.
 *
 * Um processo é bloqueado indiretamente quando sua cadeia de espera chega a um
 * deadlock sem que ele participe do ciclo. No grafo de espera reverso, esses
 * vértices são alcançáveis a partir do ciclo; uma BFS iniciada em qualquer
 * participante encontra todos eles. Seguir os predecessores da BFS a partir de
 * um dependente percorre sua cadeia original de espera até o primeiro participante
 * do deadlock. A quantidade de arestas é a distância até o deadlock.
 * Um processo BLOCKED fora dessas cadeias é apenas WAITING: sua espera termina
 * em um processo ACTIVE.
 *
 * @param {import('../managers/resource-manager.js').ResourceManager} manager
 * @param {ReturnType<typeof detectDeadlocks>} [report] Relatório de detecção do
 *   estado atual do gerenciador, calculado quando omitido.
 * @returns {{classification: Map<string, string>,
 *   indirectlyBlocked: Array<{processId: string, deadlockIndex: number,
 *     distance: number, waitChain: string[]}>,
 *   byDeadlock: Array<{deadlockIndex: number, processes: string[],
 *     affected: string[]}>}}
 *   classification segue a ordem de criação; os bloqueados indiretos seguem
 *   a ordem dos deadlocks e, depois, a ordem da BFS.
 * @description Com um relatório atual fornecido, tempo e espaço O(V + E + S)
 *   sobre o grafo de espera. Deadlocks distintos têm componentes disjuntos, então
 *   suas buscas BFS não se sobrepõem. S é o total de elementos dos arrays waitChain
 *   retornados; reconstruí-los pode consumir tempo e espaço quadráticos em uma
 *   cadeia longa de dependentes. Quando o relatório é omitido, soma-se o custo
 *   O(P + Va + Ea) de tempo e espaço temporário de detectDeadlocks(), sendo P o
 *   total de processos cadastrados, inclusive finalizados, e Va/Ea os vértices
 *   e arestas do grafo de alocação. Não há outras buscas em grafos nesta função.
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
