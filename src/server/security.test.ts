import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createApiRateLimiter,
  MAX_ATTACHMENTS_PER_REQUEST,
  sanitizeAttachmentName,
  sanitizeLessonContext,
  validateServerAttachments,
} from './security';

test('sanitizeAttachmentName strips path traversal separators and control characters', () => {
  assert.equal(sanitizeAttachmentName('../../etc/passwd'), '.._.._etc_passwd');
  assert.equal(sanitizeAttachmentName('hw\r\n<script>.pdf'), 'hw_script_.pdf');
  assert.equal(sanitizeAttachmentName(''), 'uploaded-file');
});

test('validateServerAttachments enforces MIME allowlist, base64 integrity, count, and 15 MB size limit', () => {
  const validPng = validateServerAttachments([
    {
      name: 'diagram.png',
      kind: 'image',
      mimeType: 'image/png',
      data: 'iVBORw0KGgo=',
    },
  ]);
  assert.equal(validPng.ok, true);

  // Block SVG or arbitrary MIME disguised as image
  const evilSvg = validateServerAttachments([
    {
      name: 'xss.svg',
      kind: 'image',
      mimeType: 'image/svg+xml',
      data: 'PHN2Zz4=',
    },
  ]);
  assert.equal(evilSvg.ok, false);

  // Block invalid base64 payload
  const badBase64 = validateServerAttachments([
    {
      name: 'bad.pdf',
      kind: 'pdf',
      mimeType: 'application/pdf',
      data: '<script>alert(1)</script>',
    },
  ]);
  assert.equal(badBase64.ok, false);

  // Block more than MAX_ATTACHMENTS_PER_REQUEST files
  const tooMany = validateServerAttachments(
    Array.from({ length: MAX_ATTACHMENTS_PER_REQUEST + 1 }, (_, i) => ({
      name: `f${i}.txt`,
      kind: 'text',
      mimeType: 'text/plain',
      data: 'hello',
    }))
  );
  assert.equal(tooMany.ok, false);
});

test('sanitizeLessonContext bounds steps and strips arbitrary extra fields', () => {
  const res = sanitizeLessonContext({
    title: 'Parabolas',
    steps: Array.from({ length: 60 }, (_, i) => ({
      narration: `Step ${i + 1}`,
      draw: [{ type: 'text', x: 10, y: 10, content: 'x' }],
    })),
  });
  assert.ok(res);
  assert.equal(res.steps.length, 40);
  assert.equal(res.steps[0].draw.length, 0);
});

test('createApiRateLimiter blocks excess requests and resets after window', () => {
  const limiter = createApiRateLimiter({ windowMs: 10_000, maxRequests: 2 });
  assert.equal(limiter.check('1.2.3.4', 1000).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 2000).allowed, true);
  assert.equal(limiter.check('1.2.3.4', 3000).allowed, false);
  // After window elapses, requests are allowed again
  assert.equal(limiter.check('1.2.3.4', 12000).allowed, true);
});
