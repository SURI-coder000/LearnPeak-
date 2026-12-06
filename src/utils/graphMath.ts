import {
  compile,
  parse,
  type FunctionNode,
  type MathNode,
  type OperatorNode,
  type SymbolNode,
} from 'mathjs';

export interface GraphBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GraphTick {
  value: number;
  label: string;
  pos: number; // pixel coordinate along axis
}

export interface ComputedGraph {
  bounds: GraphBounds;
  xRange: [number, number];
  yRange: [number, number];
  axisX: number; // svg x for vertical y-axis
  axisY: number; // svg y for horizontal x-axis
  xTicks: GraphTick[];
  yTicks: GraphTick[];
  curveSegments: string[];
  totalCurveLength: number;
}

const DEFAULT_BOUNDS: GraphBounds = {
  x: 110,
  y: 120,
  width: 780,
  height: 390,
};

const MAX_EXPRESSION_LENGTH = 160;
const MAX_AST_NODES = 80;

const SAFE_MATH_CONSTANTS = new Set([
  'x',
  'pi',
  'e',
  'tau',
  'phi',
  'LN2',
  'LN10',
  'SQRT2',
]);

const SAFE_MATH_FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'sqrt',
  'cbrt',
  'abs',
  'exp',
  'log',
  'log10',
  'log2',
  'floor',
  'ceil',
  'round',
  'sign',
  'pow',
  'min',
  'max',
]);

const SAFE_OPERATOR_FNS = new Set([
  'add',
  'subtract',
  'multiply',
  'divide',
  'pow',
  'unaryMinus',
  'unaryPlus',
]);

/**
 * Normalizes common math expressions written by AI or students so mathjs parses them cleanly.
 */
export function normalizeMathExpression(raw: string): string {
  let expr = raw.trim();
  // Strip leading "y =" or "f(x) =" if present
  expr = expr.replace(/^(?:y|f\s*\(\s*x\s*\))\s*=\s*/i, '');
  // Replace unicode minus / superscripts if any slipped in
  expr = expr
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
  return expr;
}

/**
 * Strictly validates that an expression AST contains ONLY safe scalar math operations
 * over variable `x`, blocking arbitrary function calls, matrix allocation DoS, assignments,
 * and property/prototype access before compilation.
 */
export function isSafeMathExpressionAst(expr: string): boolean {
  if (!expr || expr.length > MAX_EXPRESSION_LENGTH) return false;
  if (/(?:constructor|__proto__|prototype|import|evaluate|createUnit)/i.test(expr)) {
    return false;
  }

  let root: MathNode;
  try {
    root = parse(expr);
  } catch {
    return false;
  }

  let safe = true;
  let nodeCount = 0;

  root.traverse((node: MathNode, path: string, parent: MathNode | null) => {
    if (!safe) return;
    nodeCount += 1;
    if (nodeCount > MAX_AST_NODES) {
      safe = false;
      return;
    }

    switch (node.type) {
      case 'ConstantNode': {
        const val = (node as unknown as { value: unknown }).value;
        if (typeof val !== 'number' && typeof val !== 'string') {
          safe = false;
        }
        return;
      }

      case 'ParenthesisNode':
        return;

      case 'OperatorNode': {
        const opNode = node as OperatorNode;
        if (!SAFE_OPERATOR_FNS.has(opNode.fn)) {
          safe = false;
        }
        return;
      }

      case 'FunctionNode': {
        const fnNode = node as FunctionNode;
        if (
          fnNode.fn.type !== 'SymbolNode' ||
          !SAFE_MATH_FUNCTIONS.has((fnNode.fn as SymbolNode).name) ||
          fnNode.args.length < 1 ||
          fnNode.args.length > 3
        ) {
          safe = false;
        }
        return;
      }

      case 'SymbolNode': {
        const sym = node as SymbolNode;
        // Function name symbols inside a validated FunctionNode are allowed
        if (parent && parent.type === 'FunctionNode' && path === 'fn') {
          if (!SAFE_MATH_FUNCTIONS.has(sym.name)) {
            safe = false;
          }
          return;
        }
        if (!SAFE_MATH_CONSTANTS.has(sym.name)) {
          safe = false;
        }
        return;
      }

      default:
        // Block AccessorNode, AssignmentNode, BlockNode, FunctionAssignmentNode,
        // IndexNode, ArrayNode, ObjectNode, RangeNode, ConditionalNode, etc.
        safe = false;
    }
  });

  return safe;
}

/**
 * Checks whether an expression passes AST safety validation and evaluates cleanly with mathjs.
 */
export function validateMathExpression(raw: string): boolean {
  const expr = normalizeMathExpression(raw);
  if (!isSafeMathExpressionAst(expr)) return false;

  try {
    const compiled = compile(expr);
    // Test a few points so functions with restricted domains (like sqrt(x) or log(x)) still pass
    const probes = [1, 2, 0.5, -1, 0];
    let anyFinite = false;
    for (const x of probes) {
      try {
        const result = compiled.evaluate({ x });
        if (typeof result === 'number' && Number.isFinite(result)) {
          anyFinite = true;
          break;
        }
      } catch {
        // Ignore single-point domain error
      }
    }
    return anyFinite;
  } catch {
    return false;
  }
}

function niceStep(span: number, targetTicks: number): number {
  if (span <= 0 || !Number.isFinite(span)) return 1;
  const rough = span / Math.max(2, targetTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const residual = rough / mag;
  if (residual >= 5) return 5 * mag;
  if (residual >= 2) return 2 * mag;
  return mag;
}

function formatTickValue(val: number): string {
  const rounded = Math.abs(val) < 1e-9 ? 0 : Math.round(val * 1000) / 1000;
  return String(rounded);
}

/**
 * Evaluates a validated mathjs expression over xRange and yRange and maps it to SVG coordinates
 * inside the 1000x600 whiteboard coordinate system.
 */
export function computeGraphData(
  expression: string,
  xRange: [number, number],
  yRange: [number, number],
  customBounds?: Partial<GraphBounds>,
  samples = 220
): ComputedGraph {
  const bounds: GraphBounds = {
    x: customBounds?.x ?? DEFAULT_BOUNDS.x,
    y: customBounds?.y ?? DEFAULT_BOUNDS.y,
    width: Math.max(180, customBounds?.width ?? DEFAULT_BOUNDS.width),
    height: Math.max(140, customBounds?.height ?? DEFAULT_BOUNDS.height),
  };

  let [xMin, xMax] = xRange;
  let [yMin, yMax] = yRange;
  if (xMin >= xMax) {
    xMin = -5;
    xMax = 5;
  }
  if (yMin >= yMax) {
    yMin = -5;
    yMax = 5;
  }

  const xSpan = xMax - xMin;
  const ySpan = yMax - yMin;

  const mapX = (vx: number) => bounds.x + ((vx - xMin) / xSpan) * bounds.width;
  const mapY = (vy: number) => bounds.y + ((yMax - vy) / ySpan) * bounds.height;

  // Axes sit at 0 if 0 is within range, otherwise along the boundary
  const axisX = xMin <= 0 && xMax >= 0 ? mapX(0) : bounds.x;
  const axisY = yMin <= 0 && yMax >= 0 ? mapY(0) : bounds.y + bounds.height;

  // Compute readable ticks
  const xStep = niceStep(xSpan, 6);
  const yStep = niceStep(ySpan, 5);

  const xTicks: GraphTick[] = [];
  const startX = Math.ceil(xMin / xStep) * xStep;
  for (let v = startX; v <= xMax + xStep * 0.001; v += xStep) {
    const clean = Math.abs(v) < 1e-9 ? 0 : v;
    xTicks.push({
      value: clean,
      label: formatTickValue(clean),
      pos: mapX(clean),
    });
  }

  const yTicks: GraphTick[] = [];
  const startY = Math.ceil(yMin / yStep) * yStep;
  for (let v = startY; v <= yMax + yStep * 0.001; v += yStep) {
    const clean = Math.abs(v) < 1e-9 ? 0 : v;
    yTicks.push({
      value: clean,
      label: formatTickValue(clean),
      pos: mapY(clean),
    });
  }

  const expr = normalizeMathExpression(expression);
  if (!isSafeMathExpressionAst(expr)) {
    return {
      bounds,
      xRange: [xMin, xMax],
      yRange: [yMin, yMax],
      axisX,
      axisY,
      xTicks,
      yTicks,
      curveSegments: [],
      totalCurveLength: 120,
    };
  }

  const compiled = compile(expr);

  const curveSegments: string[] = [];
  let currentPoints: Array<[number, number]> = [];
  let prevY: number | null = null;
  let totalCurveLength = 0;

  const flushSegment = () => {
    if (currentPoints.length >= 2) {
      let d = `M ${currentPoints[0][0].toFixed(2)} ${currentPoints[0][1].toFixed(2)}`;
      for (let i = 1; i < currentPoints.length; i++) {
        const [px, py] = currentPoints[i];
        const [lx, ly] = currentPoints[i - 1];
        totalCurveLength += Math.hypot(px - lx, py - ly);
        d += ` L ${px.toFixed(2)} ${py.toFixed(2)}`;
      }
      curveSegments.push(d);
    }
    currentPoints = [];
  };

  const safeSamples = Math.max(40, Math.min(400, Math.floor(samples)));
  const yPad = ySpan * 0.04;
  for (let i = 0; i <= safeSamples; i++) {
    const vx = xMin + (i / safeSamples) * xSpan;
    let vy: number;
    try {
      const evaluated = compiled.evaluate({ x: vx });
      vy = typeof evaluated === 'number' ? evaluated : Number.NaN;
    } catch {
      vy = Number.NaN;
    }

    const inRange =
      Number.isFinite(vy) && vy >= yMin - yPad && vy <= yMax + yPad;

    // Detect asymptotic vertical jumps (e.g. 1/x or tan(x))
    const jumped =
      prevY !== null && Number.isFinite(vy) && Math.abs(vy - prevY) > ySpan * 1.1;

    if (!inRange || jumped) {
      flushSegment();
      prevY = inRange ? vy : null;
      if (inRange) {
        const clampedY = Math.max(yMin, Math.min(yMax, vy));
        currentPoints.push([mapX(vx), mapY(clampedY)]);
      }
      continue;
    }

    const clampedY = Math.max(yMin, Math.min(yMax, vy));
    currentPoints.push([mapX(vx), mapY(clampedY)]);
    prevY = vy;
  }
  flushSegment();

  return {
    bounds,
    xRange: [xMin, xMax],
    yRange: [yMin, yMax],
    axisX,
    axisY,
    xTicks,
    yTicks,
    curveSegments,
    totalCurveLength: Math.max(120, Math.round(totalCurveLength)),
  };
}
