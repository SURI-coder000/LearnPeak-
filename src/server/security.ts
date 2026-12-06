import type { NextFunction, Request, Response } from 'express';
import type { LessonScript, UploadedAttachment } from '../types/lesson';

export const MAX_ATTACHMENTS_PER_REQUEST = 5;
export const MAX_BINARY_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_TEXT_ATTACHMENT_CHARS = 500_000;
export const MAX_QUESTION_CHARS = 25_000;
export const MAX_TTS_CHARS = 1_500;
export const MAX_LESSON_CONTEXT_STEPS = 40;

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
]);

const ALLOWED_PDF_MIMES = new Set(['application/pdf']);

const BASE64_PATTERN = /^[A-Za-z0-9+/=\r\n]+$/;

export function sanitizeAttachmentName(raw: unknown, fallback = 'uploaded-file'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\\/\0\r\n<>:"|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
  return cleaned || fallback;
}

export function estimateBase64ByteLength(base64: string): number {
  const compact = base64.replace(/\s+/g, '');
  if (!compact) return 0;
  let padding = 0;
  if (compact.endsWith('==')) padding = 2;
  else if (compact.endsWith('=')) padding = 1;
  return Math.floor((compact.length * 3) / 4) - padding;
}

export type AttachmentValidationResult =
  | { ok: true; attachments: UploadedAttachment[] }
  | { ok: false; error: string };

/**
 * Strictly validates and sanitizes uploaded attachments on the server boundary.
 * Enforces count limits, MIME allowlists, base64 integrity, and 15 MB decoded size caps.
 */
export function validateServerAttachments(
  rawAttachments: unknown,
  rawSingleAttachment?: unknown
): AttachmentValidationResult {
  const candidates: unknown[] = Array.isArray(rawAttachments)
    ? rawAttachments
    : rawSingleAttachment !== undefined && rawSingleAttachment !== null
    ? [rawSingleAttachment]
    : [];

  if (candidates.length > MAX_ATTACHMENTS_PER_REQUEST) {
    return {
      ok: false,
      error: `Too many attachments. Please attach at most ${MAX_ATTACHMENTS_PER_REQUEST} files at once.`,
    };
  }

  const sanitized: UploadedAttachment[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `Attachment #${i + 1} has an invalid format.` };
    }

    const rec = item as Record<string, unknown>;
    const kind = rec.kind;
    const data = typeof rec.data === 'string' ? rec.data : '';
    const name = sanitizeAttachmentName(rec.name, `attachment-${i + 1}`);
    const rawMime = typeof rec.mimeType === 'string' ? rec.mimeType.trim().toLowerCase() : '';

    if (!data) {
      return { ok: false, error: `Attachment "${name}" is empty.` };
    }

    if (kind === 'image') {
      if (!ALLOWED_IMAGE_MIMES.has(rawMime)) {
        return {
          ok: false,
          error: `Image "${name}" uses an unsupported image format.`,
        };
      }
      if (!BASE64_PATTERN.test(data)) {
        return {
          ok: false,
          error: `Image "${name}" contains invalid encoded data.`,
        };
      }
      const byteSize = estimateBase64ByteLength(data);
      if (byteSize <= 0 || byteSize > MAX_BINARY_ATTACHMENT_BYTES) {
        return {
          ok: false,
          error: `Image "${name}" exceeds the 15 MB per-file limit.`,
        };
      }
      sanitized.push({
        id: `srv-att-${i + 1}`,
        name,
        size: byteSize,
        kind: 'image',
        mimeType: rawMime,
        data: data.replace(/\s+/g, ''),
      });
    } else if (kind === 'pdf') {
      if (!ALLOWED_PDF_MIMES.has(rawMime)) {
        return {
          ok: false,
          error: `Document "${name}" must have application/pdf MIME type.`,
        };
      }
      if (!BASE64_PATTERN.test(data)) {
        return {
          ok: false,
          error: `Document "${name}" contains invalid encoded data.`,
        };
      }
      const byteSize = estimateBase64ByteLength(data);
      if (byteSize <= 0 || byteSize > MAX_BINARY_ATTACHMENT_BYTES) {
        return {
          ok: false,
          error: `Document "${name}" exceeds the 15 MB per-file limit.`,
        };
      }
      sanitized.push({
        id: `srv-att-${i + 1}`,
        name,
        size: byteSize,
        kind: 'pdf',
        mimeType: 'application/pdf',
        data: data.replace(/\s+/g, ''),
      });
    } else if (kind === 'text') {
      if (data.length > MAX_TEXT_ATTACHMENT_CHARS) {
        return {
          ok: false,
          error: `Text content from "${name}" exceeds the maximum allowed size.`,
        };
      }
      sanitized.push({
        id: `srv-att-${i + 1}`,
        name,
        size: Buffer.byteLength(data, 'utf8'),
        kind: 'text',
        mimeType: rawMime === 'text/csv' ? 'text/csv' : 'text/plain',
        data,
      });
    } else {
      return {
        ok: false,
        error: `Attachment "${name}" has an unsupported attachment kind.`,
      };
    }
  }

  return { ok: true, attachments: sanitized };
}

/**
 * Validates and bounds lesson context passed back to /api/followup.
 */
export function sanitizeLessonContext(raw: unknown): LessonScript | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (!Array.isArray(rec.steps) || rec.steps.length === 0) return null;

  const title =
    typeof rec.title === 'string' && rec.title.trim()
      ? rec.title.trim().slice(0, 200)
      : 'Visual Lesson';

  const steps = rec.steps
    .slice(0, MAX_LESSON_CONTEXT_STEPS)
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && !Array.isArray(s)))
    .map((s) => ({
      narration:
        typeof s.narration === 'string' ? s.narration.trim().slice(0, 2000) : '',
      draw: [],
    }))
    .filter((s) => s.narration.length > 0);

  if (steps.length === 0) return null;

  return {
    title,
    steps,
    quiz: [],
  };
}

/**
 * Sets baseline browser security headers compatible with iframe previews.
 */
export function securityHeadersMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory fixed-window per-IP rate limiter for API routes.
 */
export function createApiRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  maxTrackedKeys?: number;
}) {
  const buckets = new Map<string, RateBucket>();
  const maxTracked = options.maxTrackedKeys ?? 2000;

  const check = (key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } => {
    // Periodic eviction of expired entries to keep memory bounded
    if (buckets.size > maxTracked) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
      if (buckets.size > maxTracked) {
        buckets.clear();
      }
    }

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return { allowed: true, retryAfterSec: 0 };
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      return { allowed: false, retryAfterSec };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSec: 0 };
  };

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const result = check(ip);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    next();
  };

  return { check, middleware };
}
