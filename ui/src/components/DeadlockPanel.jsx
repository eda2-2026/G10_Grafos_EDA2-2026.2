export default function DeadlockPanel({ snapshot }) {
  const { deadlocks, indirectlyBlocked, waitingProcesses } = snapshot;

  return (
    <section className={`panel verdict ${deadlocks.length > 0 ? 'verdict-alarm' : 'verdict-clear'}`}>
      <h2>
        {deadlocks.length === 0 && 'Nenhum deadlock'}
        {deadlocks.length === 1 && '1 deadlock detectado'}
        {deadlocks.length > 1 && `${deadlocks.length} deadlocks detectados`}
      </h2>

      {deadlocks.length === 0 ? (
        <p className="muted">
          Não há espera circular no grafo de espera.
          {waitingProcesses.length > 0 && ` Em espera temporária: ${waitingProcesses.join(', ')}.`}
        </p>
      ) : (
        <ol className="deadlock-list">
          {deadlocks.map((deadlock, index) => (
            <li key={deadlock.processes.join()}>
              <h3>Ciclo {index + 1}: {deadlock.processes.join(', ')}</h3>
              <p className="cycle-path" aria-label="Ciclo no grafo de alocação">
                {deadlock.allocationCycle.map((vertex, position) => (
                  <span key={`${vertex}-${position}`}>
                    {position > 0 && <span className="arrow" aria-hidden="true"> → </span>}
                    <span className={position % 2 === 0 ? 'vertex-process' : 'vertex-resource'}>{vertex}</span>
                  </span>
                ))}
              </p>
              <p className="muted">
                {deadlock.processes.map((processId, position) => (
                  `${processId} aguarda ${deadlock.resources[position]}`
                )).join('; ')}.
              </p>
            </li>
          ))}
        </ol>
      )}

      {indirectlyBlocked.length > 0 && (
        <>
          <h3>Bloqueados indiretamente</h3>
          <p className="muted">Não fazem parte do ciclo, mas dependem dele para continuar.</p>
          <ul className="impact-list">
            {indirectlyBlocked.map(({ processId, deadlockIndex, distance, waitChain }) => (
              <li key={processId}>
                <strong>{processId}</strong>
                <span>{waitChain.join(' → ')}</span>
                <span className="tag">
                  ciclo {deadlockIndex + 1}, {distance === 1 ? '1 aresta' : `${distance} arestas`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
