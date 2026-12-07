import { useCallback, useRef, useState } from 'react';
import { SimulationEngine } from '../../src/simulation/simulator.js';
import ScenarioBar from './components/ScenarioBar.jsx';
import EntityForms from './components/EntityForms.jsx';
import OperationsPanel from './components/OperationsPanel.jsx';
import GraphView from './components/GraphView.jsx';
import DeadlockPanel from './components/DeadlockPanel.jsx';
import ResolutionPanel from './components/ResolutionPanel.jsx';
import EventHistory from './components/EventHistory.jsx';
import MetricsPanel from './components/MetricsPanel.jsx';
import { buildAllocationView, buildWaitForView } from './lib/view-model.js';

export default function App() {
  const engineRef = useRef(null);
  if (engineRef.current === null) {
    engineRef.current = new SimulationEngine();
  }
  const engine = engineRef.current;

  const [snapshot, setSnapshot] = useState(() => engine.getSnapshot());
  const [history, setHistory] = useState(() => engine.getHistory());
  const [notice, setNotice] = useState(null);

  /**
   * Run one engine operation. On success the whole view is refreshed from the
   * engine; on failure the engine is unchanged and the error is shown.
   */
  const run = useCallback((operation, successMessage) => {
    try {
      const result = operation(engine);
      setSnapshot(engine.getSnapshot());
      setHistory(engine.getHistory());
      setNotice(successMessage ? { kind: 'ok', text: successMessage(result) } : null);
      return true;
    } catch (error) {
      setNotice({ kind: 'error', text: `Operação inválida: ${error.message}` });
      return false;
    }
  }, [engine]);

  const allocationView = buildAllocationView(snapshot);
  const waitForView = buildWaitForView(snapshot);

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <h1>DeadlockGraph</h1>
          <p>Simulador de alocação de recursos e deadlocks</p>
        </div>
        <ScenarioBar engine={engine} scenario={snapshot.scenario} run={run} />
      </header>

      {notice && (
        <div className={`notice notice-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          <button type="button" className="link-button" onClick={() => setNotice(null)}>
            Fechar
          </button>
        </div>
      )}

      <main className="workspace">
        <aside className="column controls" aria-label="Controles">
          <EntityForms snapshot={snapshot} run={run} />
          <OperationsPanel snapshot={snapshot} run={run} />
        </aside>

        <section className="column graphs" aria-label="Grafos">
          <GraphView
            title="Grafo de alocação"
            caption="Processos em cima, recursos embaixo"
            view={allocationView}
            layout="bipartite"
            legend="allocation"
          />
          <GraphView
            title="Grafo de espera"
            caption="Uma seta P1 → P2 indica que P1 aguarda um recurso de P2"
            view={waitForView}
            layout="circular"
            legend="wait"
          />
        </section>

        <aside className="column analysis" aria-label="Análise">
          <DeadlockPanel snapshot={snapshot} />
          <ResolutionPanel snapshot={snapshot} history={history} run={run} />
        </aside>
      </main>

      <footer className="ledger">
        <EventHistory history={history} />
        <MetricsPanel snapshot={snapshot} history={history} />
      </footer>
    </div>
  );
}
