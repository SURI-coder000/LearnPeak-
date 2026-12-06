export type AnnotationTool = 'none' | 'pen' | 'highlighter';

export interface StrokePoint {
  x: number;
  y: number;
}

export interface AnnotationStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  strokeWidth: number;
  opacity: number;
  points: StrokePoint[];
}

export const BOARD_VIEWBOX_WIDTH = 1000;
export const BOARD_VIEWBOX_HEIGHT = 600;

/**
 * Converts client pointer coordinates to fixed 1000x600 SVG whiteboard coordinates.
 */
export function clientToSvgCoords(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): StrokePoint {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  const rawX = ((clientX - rect.left) / rect.width) * BOARD_VIEWBOX_WIDTH;
  const rawY = ((clientY - rect.top) / rect.height) * BOARD_VIEWBOX_HEIGHT;
  return {
    x: Math.round(Math.max(0, Math.min(BOARD_VIEWBOX_WIDTH, rawX)) * 10) / 10,
    y: Math.round(Math.max(0, Math.min(BOARD_VIEWBOX_HEIGHT, rawY)) * 10) / 10,
  };
}

/**
 * Converts a sequence of sampled points into a smooth quadratic SVG path.
 */
export function pointsToSmoothSvgPath(points: StrokePoint[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${(p.x + 0.5).toFixed(1)} ${p.y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `${d} L ${points[1].x} ${points[1].y}`;
  }

  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const midX = ((curr.x + next.x) / 2).toFixed(1);
    const midY = ((curr.y + next.y) / 2).toFixed(1);
    d += ` Q ${curr.x} ${curr.y} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/**
 * Filters noisy micro-movements so strokes stay lightweight and smooth.
 */
export function shouldAppendPoint(
  prev: StrokePoint | undefined,
  next: StrokePoint,
  minDistance = 2.5
): boolean {
  if (!prev) return true;
  return Math.hypot(next.x - prev.x, next.y - prev.y) >= minDistance;
}
