/**
 * Deterministic graph layouts for the SVG views. Positions depend only on the
 * order of the identifiers, so the drawing never jumps between renders.
 */

/**
 * Spread values evenly across a span, centered when there is only one.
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
 * Processes on the top row and resources on the bottom row, in the given order.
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
 * Vertices on a circle, clockwise from the top, in the given order.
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
 * SVG path for an arrow between two node centers, trimmed to the node borders.
 * Curved edges bend to the left of their direction, so an edge and its
 * opposite (A -> B and B -> A) never overlap.
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {number} radius Distance from a center to where the arrow starts or ends.
 * @param {boolean} [curved=false]
 * @returns {string} An SVG path "d" attribute.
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
 * SVG path for a self-loop drawn above a node.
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
