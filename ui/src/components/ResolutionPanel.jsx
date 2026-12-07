import { useState } from 'react';
import { strategyLabel, strategyLabels } from '../lib/labels.js';

function latestEvent(history, type) {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index].type === type) {
      return history[index];
    }
  }
  return null;
}

export default function ResolutionPanel({ snapshot, history, run }) {
  const [strategy, setStrategy] = useState('LOWEST_PRIORITY');
  const [manualId, setManualId] = useState('');
  const candidates = snapshot.deadlockedProcesses;
  const chosenManual = candidates.includes(manualId) ? manualId : (candidates[0] ?? '');
  const manual = strategy === 'MANUAL';
  const resolution = latestEvent(history, 'RESOLUTION_EXECUTED');
  const comparison = latestEvent(history, 'STRATEGIES_COMPARED');

  function resolve(event) {
    event.preventDefault();
    const options = manual ? { strategy, processId: chosenManual } : { strategy };
    run(
      (engine) => engine.resolveDeadlocks(options),
      (result) => (result.terminated.length === 0
        ? 'Não havia deadlock para resolver.'
        : `Encerrado: ${result.terminated.join(', ')}.`),
    );
  }

  return (
    <section className="panel">
      <h2>Resolução</h2>
      <form className="form" onSubmit={resolve}>
        <label>
          Estratégia
          <select value={strategy} onChange={(event) => setStrategy(event.target.value)}>
            {Object.keys(strategyLabels).map((value) => (
              <option key={value} value={value}>{strategyLabel(value)}</option>
            ))}
          </select>
        </label>
        {manual && (
          <label>
            Processo a encerrar
            <select
              value={chosenManual}
              onChange={(event) => setManualId(event.target.value)}
              disabled={candidates.length === 0}
            >
              {candidates.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
        )}
        <div className="button-grid">
          <button type="submit" className="primary" disabled={!snapshot.hasDeadlock}>
            Resolver deadlocks
          </button>
          <button
            type="button"
            disabled={!snapshot.hasDeadlock}
            onClick={() => run((engine) => engine.compareStrategies(), () => 'Estratégias comparadas.')}
          >
            Comparar estratégias
          </button>
        </div>
        {!snapshot.hasDeadlock && <p className="muted">Disponível quando houver um deadlock.</p>}
      </form>

      {resolution && (
        <div className="result">
          <h3>Última resolução</h3>
          <p>
            {strategyLabel(resolution.data.strategy)}, em {resolution.data.rounds}{' '}
            {resolution.data.rounds === 1 ? 'rodada' : 'rodadas'}.
            {' '}
            {resolution.data.terminated.length > 0
              ? `Processos encerrados: ${resolution.data.terminated.join(', ')}.`
              : 'Nenhum processo encerrado.'}
          </p>
        </div>
      )}

      {comparison && (
        <div className="result">
          <h3>Comparação de estratégias</h3>
          <table>
            <thead>
              <tr>
                <th scope="col">Estratégia</th>
                <th scope="col">Encerrados</th>
                <th scope="col" className="num">Prioridade perdida</th>
                <th scope="col" className="num">Recursos liberados</th>
              </tr>
            </thead>
            <tbody>
              {comparison.data.results.map((row) => (
                <tr key={row.strategy}>
                  <th scope="row">{strategyLabel(row.strategy)}</th>
                  <td>{row.terminated.join(', ') || 'nenhum'}</td>
                  <td className="num">{row.priorityLost}</td>
                  <td className="num">{row.resourcesReleased}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
