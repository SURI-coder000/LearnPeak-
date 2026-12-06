/**
 * Deterministic hand-drawn SVG path generators so elements feel sketched by hand
 * on paper while remaining 100% reproducible across React renders and unit-testable.
 */

function seededRand(seed: number): () => number {
  let state = Math.abs(Math.floor(seed * 9301 + 49297)) % 233280 || 1337;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

export interface SketchLineResult {
  path: string;
  length: number;
}

export function sketchLinePath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed = 1
): SketchLineResult {
  const rand = seededRand(seed + x1 * 7 + y1 * 13 + x2 * 19 + y2 * 23);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    return { path: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`, length: 1 };
  }

  // Slight organic bow perpendicular to the stroke
  const nx = -dy / dist;
  const ny = dx / dist;
  const bow = Math.min(4.5, dist * 0.018) * (rand() - 0.5) * 2;
  const midX = (x1 + x2) / 2 + nx * bow;
  const midY = (y1 + y2) / 2 + ny * bow;

  const j1x = (rand() - 0.5) * 1.4;
  const j1y = (rand() - 0.5) * 1.4;
  const j2x = (rand() - 0.5) * 1.4;
  const j2y = (rand() - 0.5) * 1.4;

  const path = `M ${(x1 + j1x).toFixed(1)} ${(y1 + j1y).toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${(x2 + j2x).toFixed(1)} ${(y2 + j2y).toFixed(1)}`;
  return {
    path,
    length: Math.max(12, Math.round(dist * 1.04)),
  };
}

export interface SketchArrowResult {
  shaftPath: string;
  shaftLength: number;
  headPath: string;
  headLength: number;
  midX: number;
  midY: number;
  normalX: number;
  normalY: number;
}

export function sketchArrowPaths(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed = 1
): SketchArrowResult {
  const shaft = sketchLinePath(x1, y1, x2, y2, seed);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const headLen = Math.min(18, Math.max(10, dist * 0.14));
  const spread = Math.PI / 6.2;

  const lx = x2 - headLen * Math.cos(angle - spread);
  const ly = y2 - headLen * Math.sin(angle - spread);
  const rx = x2 - headLen * Math.cos(angle + spread);
  const ry = y2 - headLen * Math.sin(angle + spread);

  const headPath = `M ${lx.toFixed(1)} ${ly.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${rx.toFixed(1)} ${ry.toFixed(1)}`;
  const nx = dist > 1 ? -(y2 - y1) / dist : 0;
  const ny = dist > 1 ? (x2 - x1) / dist : -1;

  return {
    shaftPath: shaft.path,
    shaftLength: shaft.length,
    headPath,
    headLength: Math.round(headLen * 2.2),
    midX: (x1 + x2) / 2,
    midY: (y1 + y2) / 2,
    normalX: nx,
    normalY: ny,
  };
}

export interface SketchShapeResult {
  strokePath: string;
  fillPath: string;
  length: number;
}

export function sketchRectPath(
  x: number,
  y: number,
  width: number,
  height: number,
  seed = 1
): SketchShapeResult {
  const w = Math.max(8, width);
  const h = Math.max(8, height);
  const r = Math.min(10, w * 0.08, h * 0.08);
  const rand = seededRand(seed + x * 3 + y * 5 + w * 11 + h * 17);

  const jitter = () => (rand() - 0.5) * 2.2;
  const top = sketchLinePath(x + r, y, x + w - r, y, seed + 1);
  const right = sketchLinePath(x + w, y + r, x + w, y + h - r, seed + 2);
  const bottom = sketchLinePath(x + w - r, y + h, x + r, y + h, seed + 3);
  const left = sketchLinePath(x, y + h - r, x, y + r, seed + 4);

  // Continuous single stroke around rounded hand-sketched rectangle
  const x0 = x + jitter();
  const y0 = y + jitter();
  const strokePath = [
    `M ${(x0 + r).toFixed(1)} ${y0.toFixed(1)}`,
    `Q ${(x + w / 2).toFixed(1)} ${(y + jitter()).toFixed(1)} ${(x + w - r).toFixed(1)} ${(y + jitter()).toFixed(1)}`,
    `Q ${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w + jitter()).toFixed(1)} ${(y + r).toFixed(1)}`,
    `Q ${(x + w + jitter()).toFixed(1)} ${(y + h / 2).toFixed(1)} ${(x + w + jitter()).toFixed(1)} ${(y + h - r).toFixed(1)}`,
    `Q ${(x + w).toFixed(1)} ${(y + h).toFixed(1)} ${(x + w - r).toFixed(1)} ${(y + h + jitter()).toFixed(1)}`,
    `Q ${(x + w / 2).toFixed(1)} ${(y + h + jitter()).toFixed(1)} ${(x + r).toFixed(1)} ${(y + h + jitter()).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${(y + h).toFixed(1)} ${(x + jitter()).toFixed(1)} ${(y + h - r).toFixed(1)}`,
    `Q ${(x + jitter()).toFixed(1)} ${(y + h / 2).toFixed(1)} ${(x + jitter()).toFixed(1)} ${(y + r).toFixed(1)}`,
    `Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x0 + r + 2).toFixed(1)} ${(y0 + 0.5).toFixed(1)}`,
  ].join(' ');

  const fillPath = `M ${(x + r).toFixed(1)} ${y.toFixed(1)} H ${(x + w - r).toFixed(1)} Q ${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)} V ${(y + h - r).toFixed(1)} Q ${(x + w).toFixed(1)} ${(y + h).toFixed(1)} ${(x + w - r).toFixed(1)} ${(y + h).toFixed(1)} H ${(x + r).toFixed(1)} Q ${x.toFixed(1)} ${(y + h).toFixed(1)} ${x.toFixed(1)} ${(y + h - r).toFixed(1)} V ${(y + r).toFixed(1)} Q ${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)} Z`;

  return {
    strokePath,
    fillPath,
    length: Math.max(40, Math.round(top.length + right.length + bottom.length + left.length + r * 6)),
  };
}

export function sketchCirclePath(
  cx: number,
  cy: number,
  radius: number,
  seed = 1
): SketchShapeResult {
  const r = Math.max(6, radius);
  const rand = seededRand(seed + cx * 5 + cy * 7 + r * 13);
  const segments = 16;
  const pts: Array<[number, number]> = [];

  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2 - Math.PI / 2;
    const wobble = 1 + (rand() - 0.5) * 0.045;
    const px = cx + Math.cos(theta) * r * wobble;
    const py = cy + Math.sin(theta) * r * wobble;
    pts.push([px, py]);
  }
  // Slight hand-drawn overlap past the closing point
  pts[pts.length - 1] = [pts[0][0] + 1.5, pts[0][1] + 0.8];

  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = ((prev[0] + curr[0]) / 2).toFixed(1);
    const my = ((prev[1] + curr[1]) / 2).toFixed(1);
    d += ` Q ${prev[0].toFixed(1)} ${prev[1].toFixed(1)} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;

  const fillPath = `M ${(cx - r).toFixed(1)} ${cy.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(cx + r).toFixed(1)} ${cy.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(cx - r).toFixed(1)} ${cy.toFixed(1)} Z`;

  return {
    strokePath: d,
    fillPath,
    length: Math.max(40, Math.round(2 * Math.PI * r * 1.06)),
  };
}
