import { useId } from 'react';
import { graphSize, bipartiteLayout, circularLayout, edgePath, selfLoopPath } from '../lib/graph-layout.js';
import { impactLabel } from '../lib/labels.js';

const SIZE = { width: 640, height: 300, margin: 44 };
const NODE_RADIUS = 20;

const legends = {
  allocation: [
    { swatch: 'line', label: 'Recurso alocado ao processo (R → P)' },
    { swatch: 'dashed', label: 'Processo solicita o recurso (P → R)' },
    { swatch: 'cycle', label: 'Aresta de um ciclo (deadlock)' },
  ],
  wait: ['DEADLOCKED', 'INDIRECTLY_BLOCKED', 'WAITING', 'ACTIVE'].map((value) => ({
    swatch: `impact-${value.toLowerCase().replaceAll('_', '-')}`,
    label: impactLabel(value),
  })),
};

export default function GraphView({ title, caption, view, layout, legend }) {
  const markerId = useId().replaceAll(':', '');
  const processIds = view.nodes.filter(({ kind }) => kind === 'process').map(({ id }) => id);
  const resourceIds = view.nodes.filter(({ kind }) => kind === 'resource').map(({ id }) => id);
  const size = graphSize(layout, processIds.length, resourceIds.length, SIZE);
  const positions = layout === 'bipartite'
    ? bipartiteLayout(processIds, resourceIds, size)
    : circularLayout(processIds, size);
  const description = view.edges.length === 0
    ? 'Sem arestas.'
    : `Arestas: ${view.edges.map(({ source, target }) => `${source} para ${target}`).join('; ')}.`;

  return (
    <figure className="graph-card">
      <figcaption>
        <h2>{title}</h2>
        <p>{caption}</p>
      </figcaption>

      <div className={`graph-canvas${view.nodes.length === 0 ? ' graph-canvas-empty' : ''}`}>
        {view.nodes.length === 0 ? (
          <p className="empty graph-empty">O grafo aparece aqui quando houver processos ou recursos.</p>
        ) : (
          <svg
            viewBox={`0 0 ${size.width} ${size.height}`}
            width={size.width}
            height={size.height}
            style={{ minWidth: size.width > SIZE.width ? size.width : undefined }}
            role="img"
            aria-label={`${title}. ${description}`}
          >
            <defs>
              {['plain', 'cycle'].map((variant) => (
                <marker
                  key={variant}
                  id={`${markerId}-${variant}`}
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" className={`arrow-${variant}`} />
                </marker>
              ))}
            </defs>

            {view.edges.map((edge) => {
              const from = positions.get(edge.source);
              const to = positions.get(edge.target);
              const d = edge.source === edge.target
                ? selfLoopPath(from, NODE_RADIUS)
                : edgePath(from, to, NODE_RADIUS + 3, edge.curved);
              return (
                <path
                  key={`${edge.source}-${edge.target}`}
                  d={d}
                  className={`edge edge-${edge.kind}${edge.inCycle ? ' edge-cycle' : ''}`}
                  markerEnd={`url(#${markerId}-${edge.inCycle ? 'cycle' : 'plain'})`}
                />
              );
            })}

            {view.nodes.map((node) => {
              const { x, y } = positions.get(node.id);
              return (
                <g key={node.id} className={`node node-${node.kind} ${node.className}`} transform={`translate(${x} ${y})`}>
                  {node.kind === 'resource' ? (
                    <rect x={-NODE_RADIUS} y={-NODE_RADIUS} width={NODE_RADIUS * 2} height={NODE_RADIUS * 2} rx="3" />
                  ) : (
                    <circle r={NODE_RADIUS} />
                  )}
                  <text dy="0.35em">{node.label}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <ul className="legend">
        {legends[legend].map(({ swatch, label }) => (
          <li key={label}>
            <span className={`swatch swatch-${swatch}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </figure>
  );
}
