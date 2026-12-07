/**
 * Posicionamentos determinísticos de grafos para as visualizações SVG.
 * As posições dependem somente da ordem dos identificadores, evitando mudanças
 * inesperadas no desenho entre renderizações.
 */

/**
 * Amplia a área de desenho para manter pelo menos 64 unidades entre os centros
 * dos nós. Assim, os nós de 40 unidades e suas setas recortadas não se sobrepõem.
 * Grafos pequenos mantêm o tamanho original; desenhos maiores permitem rolagem em GraphView.
 * @param {'bipartite'|'circular'} layout
 * @param {number} processCount
 * @param {number} resourceCount
 * @param {{width: number, height: number, margin: number}} baseSize
 * @returns {{width: number, height: number, margin: number}}
 */
export function graphSize(layout, processCount, resourceCount, baseSize) {
  const spacing = 64;
  const { width, height, margin } = baseSize;

  if (layout === 'bipartite') {
    const columns = Math.max(processCount, resourceCount);
    return {
      width: Math.max(width, 2 * margin + Math.max(0, columns - 1) * spacing),
      height,
      margin,
    };
  }

  // Centros vizinhos em um círculo ficam separados por 2 * radius * sin(pi / n).
  const radius = processCount > 1 ? spacing / (2 * Math.sin(Math.PI / processCount)) : 0;
  const diameter = Math.ceil(2 * (radius + margin));
  return { width: Math.max(width, diameter), height: Math.max(height, diameter), margin };
}

/**
 * Distribui valores uniformemente em um intervalo e centraliza quando há apenas um.
 * @param {number} count
 * @param {number} start
 * @param {number} end
 * @returns {number[]}
 */
function spread(count, start, end) {
  if (count === 1) {
    return [(start + end) / 2];
  }
  return Array.from({ length: count }, (_, index) => start + ((end - start) * index) / (count - 1));
}

/**
 * Posiciona processos na linha superior e recursos na inferior, na ordem fornecida.
 * @param {string[]} processIds
 * @param {string[]} resourceIds
 * @param {{width: number, height: number, margin: number}} size
 * @returns {Map<string, {x: number, y: number}>}
 */
export function bipartiteLayout(processIds, resourceIds, { width, height, margin }) {
  const positions = new Map();
  const rows = [
    [processIds, margin + (height - 2 * margin) * 0.12],
    [resourceIds, height - margin - (height - 2 * margin) * 0.12],
  ];

  for (const [ids, y] of rows) {
    spread(ids.length, margin, width - margin).forEach((x, index) => {
      positions.set(ids[index], { x, y });
    });
  }

  return positions;
}

/**
 * Distribui os vértices em círculo, no sentido horário a partir do topo, na ordem fornecida.
 * @param {string[]} ids
 * @param {{width: number, height: number, margin: number}} size
 * @returns {Map<string, {x: number, y: number}>}
 */
export function circularLayout(ids, { width, height, margin }) {
  const positions = new Map();
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) / 2 - margin;

  ids.forEach((id, index) => {
    if (ids.length === 1) {
      positions.set(id, { x: cx, y: cy });
      return;
    }
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / ids.length;
    positions.set(id, { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
  });

  return positions;
}

/**
 * Caminho SVG de uma seta entre centros de nós, recortado nas bordas dos nós.
 * As arestas curvas se desviam à esquerda de seu sentido, impedindo a sobreposição
 * de arestas opostas, como A -> B e B -> A.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} radius Distância do centro ao início ou ao fim da seta.
 * @param {boolean} [curved=false]
 * @returns {string} Valor do atributo SVG "d" de um caminho.
 */
export function edgePath(from, to, radius, curved = false) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);

  if (length <= 2 * radius) {
    return `M ${round(from.x)} ${round(from.y)}`;
  }

  const ux = dx / length;
  const uy = dy / length;

  if (!curved) {
    return `M ${round(from.x + ux * radius)} ${round(from.y + uy * radius)} `
      + `L ${round(to.x - ux * radius)} ${round(to.y - uy * radius)}`;
  }

  const bend = Math.min(60, length * 0.25);
  const control = {
    x: (from.x + to.x) / 2 + uy * bend,
    y: (from.y + to.y) / 2 - ux * bend,
  };
  const start = towards(from, control, radius);
  const end = towards(to, control, radius);

  return `M ${round(start.x)} ${round(start.y)} `
    + `Q ${round(control.x)} ${round(control.y)} ${round(end.x)} ${round(end.y)}`;
}

/**
 * Caminho SVG de um laço desenhado acima do nó.
 * @param {{x: number, y: number}} center
 * @param {number} radius
 * @returns {string}
 */
export function selfLoopPath(center, radius) {
  const { x, y } = center;
  return `M ${round(x - radius * 0.6)} ${round(y - radius * 0.8)} `
    + `C ${round(x - radius * 1.6)} ${round(y - radius * 3)} ${round(x + radius * 1.6)} `
    + `${round(y - radius * 3)} ${round(x + radius * 0.6)} ${round(y - radius * 0.8)}`;
}

function towards(point, target, distance) {
  const dx = target.x - point.x;
  const dy = target.y - point.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: point.x + (dx / length) * distance, y: point.y + (dy / length) * distance };
}

function round(value) {
  return Math.round(value * 10) / 10;
}
