import { buildMetrics } from '../lib/view-model.js';

export default function MetricsPanel({ snapshot, history }) {
  const m = buildMetrics(snapshot, history);
  const rows = [
    ['Processos vivos', `${m.liveProcesses} de ${m.processes}`],
    ['Processos bloqueados', m.blocked],
    ['Recursos alocados', `${m.allocated} de ${m.resources}`],
    ['Arestas no grafo de alocação', m.allocationEdges],
    ['Arestas no grafo de espera', m.waitForEdges],
    ['Deadlocks', m.deadlocks],
    ['Bloqueados indiretamente', m.indirectlyBlocked],
    ['Vértices visitados pela DFS', m.visitedCount],
    ['Arestas examinadas pela DFS', m.examinedEdges],
    ['Eventos registrados', m.events],
  ];

  return (
    <section className="panel metrics">
      <h2>Métricas</h2>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
