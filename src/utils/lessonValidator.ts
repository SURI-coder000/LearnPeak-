import type {
  DrawCommand,
  LessonScript,
  LessonStep,
  QuizQuestion,
} from '../types/lesson';
import { validateMathExpression } from './graphMath';

export type LessonValidationResult =
  | { ok: true; lesson: LessonScript }
  | { ok: false; error: string };

export type FollowupValidationResult =
  | { ok: true; steps: LessonStep[]; reply: string; quiz?: QuizQuestion[] }
  | { ok: false; error: string };

const BOARD_WIDTH = 1000;
const BOARD_HEIGHT = 600;

interface AutoLayoutCursor {
  x: number;
  y: number;
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Converts finite numbers or numeric strings (e.g. "120", " -4.5 ") into numbers.
 */
export function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function sanitizeColor(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed) || /^[a-zA-Z]{3,20}$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function advanceCursor(cursor: AutoLayoutCursor, deltaY: number): void {
  cursor.y += deltaY;
  if (cursor.y > 500) {
    cursor.x = cursor.x < 480 ? 520 : 72;
    cursor.y = 88;
  }
}

/**
 * Forgivingly sanitizes a single draw command:
 * - Converts numeric strings to numbers
 * - Auto-places missing x/y coordinates below the previous element
 * - Clamps all coordinates into the 1000x600 whiteboard canvas
 * - Returns null (dropping the command cleanly) if a text command has empty content
 *   or if a graph expression cannot be evaluated by mathjs
 */
export function sanitizeDrawCommand(
  raw: unknown,
  cursor: AutoLayoutCursor
): DrawCommand | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }

  const cmdType = raw.type.trim().toLowerCase();
  const color = sanitizeColor(raw.color);
  const fill = sanitizeColor(raw.fill);
  const label =
    typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : undefined;

  switch (cmdType) {
    case 'text': {
      // Accept content, or fallback to label/text if the model misnamed the field
      const rawContent =
        typeof raw.content === 'string'
          ? raw.content
          : typeof raw.text === 'string'
          ? raw.text
          : typeof raw.label === 'string'
          ? raw.label
          : '';
      const content = rawContent.trim();
      if (!content) {
        // Drop empty text commands instead of failing the lesson
        return null;
      }

      const rawX = toFiniteNumber(raw.x);
      const rawY = toFiniteNumber(raw.y);
      const rawSize = toFiniteNumber(raw.size);
      const size = rawSize !== null ? clamp(rawSize, 14, 48) : 22;

      const x = clamp(rawX ?? cursor.x, 24, BOARD_WIDTH - 40);
      const y = clamp(rawY ?? cursor.y, 28, BOARD_HEIGHT - 20);

      cursor.y = Math.max(cursor.y, y);
      advanceCursor(cursor, Math.round(size * 1.9));

      return {
        type: 'text',
        x,
        y,
        content,
        size,
        color,
      };
    }

    case 'arrow':
    case 'line': {
      const x1Raw = toFiniteNumber(raw.x1 ?? raw.x);
      const y1Raw = toFiniteNumber(raw.y1 ?? raw.y);
      const x1 = clamp(x1Raw ?? cursor.x, 12, BOARD_WIDTH - 12);
      const y1 = clamp(y1Raw ?? cursor.y, 12, BOARD_HEIGHT - 12);

      const x2Raw = toFiniteNumber(raw.x2);
      const y2Raw = toFiniteNumber(raw.y2);
      const x2 = clamp(x2Raw ?? Math.min(BOARD_WIDTH - 40, x1 + 220), 12, BOARD_WIDTH - 12);
      const y2 = clamp(y2Raw ?? y1, 12, BOARD_HEIGHT - 12);

      cursor.y = Math.max(cursor.y, Math.max(y1, y2));
      advanceCursor(cursor, 52);

      return {
        type: cmdType as 'arrow' | 'line',
        x1,
        y1,
        x2,
        y2,
        label,
        color,
      };
    }

    case 'rect': {
      const widthRaw = toFiniteNumber(raw.width ?? raw.w);
      const heightRaw = toFiniteNumber(raw.height ?? raw.h);
      const width = clamp(widthRaw !== null && widthRaw > 0 ? widthRaw : 220, 24, BOARD_WIDTH - 40);
      const height = clamp(
        heightRaw !== null && heightRaw > 0 ? heightRaw : 84,
        24,
        BOARD_HEIGHT - 40
      );

      const xRaw = toFiniteNumber(raw.x);
      const yRaw = toFiniteNumber(raw.y);
      const x = clamp(xRaw ?? cursor.x, 12, BOARD_WIDTH - width - 12);
      const y = clamp(yRaw ?? cursor.y, 12, BOARD_HEIGHT - height - 12);

      const rectLabel =
        label ??
        (typeof raw.content === 'string' && raw.content.trim()
          ? raw.content.trim()
          : undefined);

      cursor.y = Math.max(cursor.y, y + height);
      advanceCursor(cursor, 34);

      return {
        type: 'rect',
        x,
        y,
        width,
        height,
        label: rectLabel,
        color,
        fill,
      };
    }

    case 'circle': {
      const rRaw = toFiniteNumber(raw.r ?? raw.radius);
      const r = clamp(rRaw !== null && rRaw > 0 ? rRaw : 52, 10, 240);

      const cxRaw = toFiniteNumber(raw.cx ?? raw.x);
      const cyRaw = toFiniteNumber(raw.cy ?? raw.y);
      const cx = clamp(cxRaw ?? cursor.x + r, r + 12, BOARD_WIDTH - r - 12);
      const cy = clamp(cyRaw ?? cursor.y + r, r + 12, BOARD_HEIGHT - r - 12);

      const circleLabel =
        label ??
        (typeof raw.content === 'string' && raw.content.trim()
          ? raw.content.trim()
          : undefined);

      cursor.y = Math.max(cursor.y, cy + r);
      advanceCursor(cursor, 34);

      return {
        type: 'circle',
        cx,
        cy,
        r,
        label: circleLabel,
        color,
        fill,
      };
    }

    case 'graph': {
      const expression = typeof raw.expression === 'string' ? raw.expression.trim() : '';
      if (!expression || !validateMathExpression(expression)) {
        // Drop invalid graph expressions cleanly instead of breaking the whole lesson
        return null;
      }

      const xRangeRaw = Array.isArray(raw.xRange) ? raw.xRange : [-5, 5];
      const yRangeRaw = Array.isArray(raw.yRange) ? raw.yRange : [-5, 25];

      let x0 = toFiniteNumber(xRangeRaw[0]) ?? -5;
      let x1 = toFiniteNumber(xRangeRaw[1]) ?? 5;
      if (x0 > x1) [x0, x1] = [x1, x0];
      if (x0 === x1) {
        x0 = -5;
        x1 = 5;
      }

      let y0 = toFiniteNumber(yRangeRaw[0]) ?? -5;
      let y1 = toFiniteNumber(yRangeRaw[1]) ?? 25;
      if (y0 > y1) [y0, y1] = [y1, y0];
      if (y0 === y1) {
        y0 = -5;
        y1 = 25;
      }

      const gw = toFiniteNumber(raw.width);
      const gh = toFiniteNumber(raw.height);
      const width = gw !== null && gw > 0 ? clamp(gw, 220, 820) : 530;
      const height = gh !== null && gh > 0 ? clamp(gh, 180, 400) : 365;

      const gx = toFiniteNumber(raw.x);
      const gy = toFiniteNumber(raw.y);
      const x = clamp(gx ?? 88, 36, BOARD_WIDTH - width - 24);
      const y = clamp(gy ?? Math.min(cursor.y, 100), 48, BOARD_HEIGHT - height - 56);

      cursor.x = x + width + 44 < 760 ? x + width + 44 : 72;
      cursor.y = Math.min(y + 20, 120);

      return {
        type: 'graph',
        expression,
        xRange: [x0, x1],
        yRange: [y0, y1],
        x,
        y,
        width,
        height,
        label,
        color,
      };
    }

    default:
      return null;
  }
}

export function sanitizeStep(raw: unknown): LessonStep | null {
  if (!isRecord(raw)) {
    return null;
  }

  const cursor: AutoLayoutCursor = { x: 64, y: 76 };
  const rawDraw = Array.isArray(raw.draw) ? raw.draw : [];
  const draw: DrawCommand[] = [];

  for (const item of rawDraw) {
    const sanitized = sanitizeDrawCommand(item, cursor);
    if (sanitized) {
      draw.push(sanitized);
    }
  }

  let narration = typeof raw.narration === 'string' ? raw.narration.trim() : '';
  if (!narration) {
    if (draw.length === 0) {
      return null;
    }
    // Synthesize a gentle fallback narration from the first visible text/label
    const firstText = draw.find((d) => d.type === 'text');
    narration =
      firstText && firstText.type === 'text'
        ? firstText.content
        : 'Take a look at this next step on the whiteboard.';
  }

  return {
    narration,
    draw,
    clearBoard: Boolean(raw.clearBoard),
    awaitStudentTry: Boolean(raw.awaitStudentTry),
    hintPrompt:
      typeof raw.hintPrompt === 'string' && raw.hintPrompt.trim()
        ? raw.hintPrompt.trim()
        : undefined,
  };
}

export function sanitizeQuizQuestion(raw: unknown): QuizQuestion | null {
  if (!isRecord(raw)) return null;

  const question = typeof raw.question === 'string' ? raw.question.trim() : '';
  const explanation = typeof raw.explanation === 'string' ? raw.explanation.trim() : '';
  const options = Array.isArray(raw.options)
    ? raw.options
        .map((o) => (typeof o === 'string' ? o.trim() : String(o ?? '').trim()))
        .filter((o) => o.length > 0)
    : [];
  const rawIndex = toFiniteNumber(raw.answerIndex);

  if (!question || options.length < 2) return null;
  const answerIndex =
    rawIndex !== null && Number.isInteger(rawIndex) && rawIndex >= 0 && rawIndex < options.length
      ? rawIndex
      : 0;

  return {
    question,
    options,
    answerIndex,
    explanation: explanation || 'Review the whiteboard steps to verify this concept.',
  };
}

function unwrapJsonInput(raw: unknown): { ok: true; data: unknown } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: true, data: raw };
  }
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    return { ok: true, data: JSON.parse(cleaned) };
  } catch {
    return { ok: false, error: 'The lesson response was not valid JSON.' };
  }
}

/**
 * Forgiving lesson sanitizer that runs before rendering.
 * Repairs missing coordinates with auto-layout, converts numeric strings,
 * clamps coordinates to 1000x600, drops empty text commands, and only errors
 * when the lesson contains no usable steps at all.
 */
export function sanitizeLesson(raw: unknown): LessonValidationResult {
  const parsed = unwrapJsonInput(raw);
  if (!parsed.ok) return parsed;

  if (!isRecord(parsed.data)) {
    return { ok: false, error: 'Lesson JSON root must be an object.' };
  }

  const rawSteps = Array.isArray(parsed.data.steps) ? parsed.data.steps : [];
  const steps: LessonStep[] = [];
  for (const item of rawSteps) {
    const cleanStep = sanitizeStep(item);
    if (cleanStep) {
      steps.push(cleanStep);
    }
  }

  if (steps.length === 0) {
    return { ok: false, error: 'Lesson JSON contains no usable whiteboard steps.' };
  }

  const firstTextCmd = steps[0].draw.find((d) => d.type === 'text');
  const rawTitle = typeof parsed.data.title === 'string' ? parsed.data.title.trim() : '';
  const title =
    rawTitle ||
    (firstTextCmd && firstTextCmd.type === 'text' ? firstTextCmd.content.slice(0, 64) : 'Visual Lesson');

  const quiz: QuizQuestion[] = [];
  if (Array.isArray(parsed.data.quiz)) {
    for (const q of parsed.data.quiz) {
      const cleanQ = sanitizeQuizQuestion(q);
      if (cleanQ) quiz.push(cleanQ);
    }
  }

  const summaryNotes = Array.isArray(parsed.data.summaryNotes)
    ? parsed.data.summaryNotes
        .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
        .map((n) => n.trim())
    : undefined;

  return {
    ok: true,
    lesson: {
      title,
      steps,
      quiz,
      summaryNotes: summaryNotes && summaryNotes.length > 0 ? summaryNotes : undefined,
    },
  };
}

export function sanitizeFollowup(raw: unknown): FollowupValidationResult {
  const parsed = unwrapJsonInput(raw);
  if (!parsed.ok) return parsed;

  if (!isRecord(parsed.data)) {
    return { ok: false, error: 'Follow-up response must be a JSON object.' };
  }

  const rawSteps = Array.isArray(parsed.data.steps) ? parsed.data.steps : [];
  const steps: LessonStep[] = [];
  for (const item of rawSteps) {
    const cleanStep = sanitizeStep(item);
    if (cleanStep) {
      steps.push(cleanStep);
    }
  }

  if (steps.length === 0) {
    return { ok: false, error: 'Follow-up response contains no usable whiteboard steps.' };
  }

  const reply =
    typeof parsed.data.reply === 'string' && parsed.data.reply.trim()
      ? parsed.data.reply.trim()
      : steps[0].narration;

  const quiz: QuizQuestion[] = [];
  if (Array.isArray(parsed.data.quiz)) {
    for (const q of parsed.data.quiz) {
      const cleanQ = sanitizeQuizQuestion(q);
      if (cleanQ) quiz.push(cleanQ);
    }
  }

  return {
    ok: true,
    steps,
    reply,
    quiz: quiz.length > 0 ? quiz : undefined,
  };
}

// Backwards-compatible aliases
export const parseAndValidateLesson = sanitizeLesson;
export const parseAndValidateFollowup = sanitizeFollowup;

/**
 * Generates clean plain-text study notes from a lesson for copying to clipboard.
 */
export function buildCopyableNotes(lesson: LessonScript): string {
  const bullets =
    lesson.summaryNotes && lesson.summaryNotes.length > 0
      ? lesson.summaryNotes
      : lesson.steps.map((s) => s.narration);

  const lines = [
    `${lesson.title}`,
    '='.repeat(Math.min(60, Math.max(12, lesson.title.length))),
    '',
    'Key Takeaways:',
    ...bullets.map((b, idx) => `${idx + 1}. ${b}`),
  ];

  if (lesson.quiz.length > 0) {
    lines.push('', 'Quick Self-Check Answers:');
    lesson.quiz.forEach((q, idx) => {
      lines.push(`Q${idx + 1}: ${q.question}`);
      lines.push(`Answer: ${q.options[q.answerIndex]} — ${q.explanation}`);
    });
  }

  return lines.join('\n');
}
