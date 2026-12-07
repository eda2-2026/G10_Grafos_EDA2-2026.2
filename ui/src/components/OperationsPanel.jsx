import { useState } from 'react';
import { processStateLabel } from '../lib/labels.js';
import { impactClassName } from '../lib/view-model.js';

function isLive({ state }) {
  return state === 'ACTIVE' || state === 'BLOCKED';
}

export default function OperationsPanel({ snapshot, run }) {
  const live = snapshot.processes.filter(isLive);
  const [processId, setProcessId] = useState('');
  const [resourceId, setResourceId] = useState('');
  const chosenProcess = live.some(({ id }) => id === processId) ? processId : (live[0]?.id ?? '');
  const chosenResource = snapshot.resources.some(({ id }) => id === resourceId)
    ? resourceId : (snapshot.resources[0]?.id ?? '');
  const owner = new Map(snapshot.ownership.map((item) => [item.resourceId, item.processId]));
  const impact = new Map(snapshot.classification.map((item) => [item.processId, item.classification]));
  const noProcess = chosenProcess === '';
  const noPair = noProcess || chosenResource === '';

  return (
    <section className="panel">
      <h2>Operações</h2>
      <div className="field-row">
        <label>
          Processo
          <select value={chosenProcess} onChange={(event) => setProcessId(event.target.value)} disabled={noProcess}>
            {live.map(({ id, state }) => (
              <option key={id} value={id}>{id} ({processStateLabel(state).toLowerCase()})</option>
            ))}
          </select>
        </label>
        <label>
          Recurso
          <select
            value={chosenResource}
            onChange={(event) => setResourceId(event.target.value)}
            disabled={snapshot.resources.length === 0}
          >
            {snapshot.resources.map(({ id }) => (
              <option key={id} value={id}>{id} ({owner.has(id) ? `com ${owner.get(id)}` : 'livre'})</option>
            ))}
          </select>
        </label>
      </div>
      <div className="button-grid">
        <button
          type="button"
          disabled={noPair}
          onClick={() => run(
            (e) => e.requestResource(chosenProcess, chosenResource),
            (r) => (r.status === 'GRANTED'
              ? `${chosenResource} alocado a ${chosenProcess}.`
              : `${chosenProcess} bloqueado: ${chosenResource} está com ${r.ownerId}.`),
          )}
        >
          Solicitar
        </button>
        <button
          type="button"
          disabled={noPair}
          onClick={() => run(
            (e) => e.releaseResource(chosenProcess, chosenResource),
            (r) => (r.grantedTo
              ? `${chosenResource} liberado e repassado a ${r.grantedTo}.`
              : `${chosenResource} liberado.`),
          )}
        >
          Liberar
        </button>
        <button
          type="button"
          disabled={noProcess}
          onClick={() => run((e) => e.completeProcess(chosenProcess), () => `${chosenProcess} finalizado.`)}
        >
          Finalizar
        </button>
        <button
          type="button"
          className="danger"
          disabled={noProcess}
          onClick={() => run((e) => e.terminateProcess(chosenProcess), () => `${chosenProcess} encerrado.`)}
        >
          Encerrar
        </button>
      </div>

      <h3>Processos</h3>
      {snapshot.processes.length === 0 ? (
        <p className="empty">Nenhum processo ainda. Crie um acima ou carregue um cenário.</p>
      ) : (
        <ul className="entity-list">
          {snapshot.processes.map(({ id, name, priority, state }) => (
            <li key={id} className={isLive({ state }) ? '' : 'finished'}>
              <span className={`dot ${isLive({ state }) ? impactClassName(impact.get(id)) : 'finished'}`} aria-hidden="true" />
              <strong>{id}</strong>
              <span className="muted">{name}</span>
              <span className="tag">prioridade {priority}</span>
              <span className="tag">{processStateLabel(state)}</span>
            </li>
          ))}
        </ul>
      )}

      <h3>Recursos</h3>
      {snapshot.resources.length === 0 ? (
        <p className="empty">Nenhum recurso ainda.</p>
      ) : (
        <ul className="entity-list">
          {snapshot.waitQueues.map(({ resourceId: id, processIds }) => (
            <li key={id}>
              <span className="square" aria-hidden="true" />
              <strong>{id}</strong>
              <span className="muted">{owner.has(id) ? `com ${owner.get(id)}` : 'livre'}</span>
              {processIds.length > 0 && <span className="tag">fila: {processIds.join(', ')}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
