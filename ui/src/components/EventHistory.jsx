import { describeEvent, eventLabel } from '../lib/labels.js';

const tone = {
  DEADLOCK_DETECTED: 'alarm',
  PROCESS_BLOCKED: 'warn',
  PROCESS_TERMINATED: 'alarm',
  DEADLOCK_RESOLVED: 'ok',
  PROCESS_UNBLOCKED: 'ok',
  PROCESS_COMPLETED: 'ok',
};

export default function EventHistory({ history }) {
  const events = [...history].reverse();

  return (
    <section className="panel history">
      <h2>Histórico de eventos</h2>
      {events.length === 0 ? (
        <p className="empty">Os eventos da simulação aparecem aqui, do mais recente para o mais antigo.</p>
      ) : (
        <ol className="event-list" reversed>
          {events.map((event) => (
            <li key={event.id} className={`event event-${tone[event.type] ?? 'neutral'}`}>
              <span className="event-id">{event.id}</span>
              <strong>{eventLabel(event.type)}</strong>
              <span>{describeEvent(event)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
