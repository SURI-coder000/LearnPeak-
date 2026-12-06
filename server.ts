import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  generateFollowupRawJson,
  generateLessonRawJson,
  synthesizeSpeechWav,
} from './src/server/geminiTutor.ts';
import {
  VALID_GEMINI_VOICE_NAMES,
  type GeminiVoiceName,
} from './src/utils/voiceConfig.ts';
import {
  sanitizeFollowup,
  sanitizeLesson,
} from './src/utils/lessonValidator.ts';
import {
  createApiRateLimiter,
  MAX_QUESTION_CHARS,
  MAX_TTS_CHARS,
  sanitizeLessonContext,
  securityHeadersMiddleware,
  validateServerAttachments,
} from './src/server/security.ts';
import type {
  TutorLanguage,
  TutorMode,
} from './src/types/lesson.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_MODES = new Set<TutorMode>(['topic', 'homework', 'exam']);
const VALID_LANGUAGES = new Set<TutorLanguage>([
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
]);

function formatUpstreamError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : 'Unexpected server error.';
  console.error('[LearnPeak upstream error]', rawMessage);

  if (rawMessage.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      message: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
    };
  }
  if (
    rawMessage.includes('403') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: 403,
      message: 'Gemini API key error. Please check your API key in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit reached on Gemini API. Please wait a moment and try again.',
    };
  }
  return {
    status: 502,
    message: 'Could not reach the tutor service right now. Please try again in a moment.',
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const PORT = Number(process.env.PORT) || 3000;

  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '45mb' }));

  const lessonLimiter = createApiRateLimiter({ windowMs: 60_000, maxRequests: 30 });
  const ttsLimiter = createApiRateLimiter({ windowMs: 60_000, maxRequests: 90 });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/lesson', lessonLimiter.middleware, async (req, res) => {
    try {
      const { question, mode, language, attachment, attachments } = (req.body ?? {}) as {
        question?: unknown;
        mode?: unknown;
        language?: unknown;
        attachment?: unknown;
        attachments?: unknown;
      };

      const attachmentCheck = validateServerAttachments(attachments, attachment);
      if (!attachmentCheck.ok) {
        return res.status(400).json({ error: attachmentCheck.error });
      }
      const normalizedAttachments = attachmentCheck.attachments;

      const safeQuestion = typeof question === 'string' ? question.trim() : '';
      if (safeQuestion.length > MAX_QUESTION_CHARS) {
        return res.status(400).json({
          error: `Question or notes exceed the ${MAX_QUESTION_CHARS.toLocaleString()}-character limit.`,
        });
      }

      const hasAttachment = normalizedAttachments.length > 0;
      if (!safeQuestion && !hasAttachment) {
        return res.status(400).json({
          error: 'Please enter a question, paste notes, or attach a file before starting.',
        });
      }

      const safeMode: TutorMode =
        typeof mode === 'string' && VALID_MODES.has(mode as TutorMode)
          ? (mode as TutorMode)
          : 'topic';
      const safeLanguage: TutorLanguage =
        typeof language === 'string' && VALID_LANGUAGES.has(language as TutorLanguage)
          ? (language as TutorLanguage)
          : 'English';

      const MAX_RETRIES = 2;
      let correctionFeedback: string | undefined;
      let lastError = 'The lesson response could not be parsed.';

      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const rawJson = await generateLessonRawJson({
          question: safeQuestion,
          mode: safeMode,
          language: safeLanguage,
          attachments: normalizedAttachments,
          correctionFeedback,
        });

        const sanitized = sanitizeLesson(rawJson);
        if (sanitized.ok) {
          return res.json({ lesson: sanitized.lesson });
        }

        lastError = sanitized.error;
        correctionFeedback = sanitized.error;
        console.warn(
          `[LearnPeak /api/lesson] Attempt ${attempt + 1}/${MAX_RETRIES + 1} invalid: ${lastError}`
        );
      }

      return res.status(422).json({
        error: `Could not build a valid whiteboard lesson after ${MAX_RETRIES + 1} attempts: ${lastError}`,
        invalidJson: true,
      });
    } catch (err) {
      const { status, message } = formatUpstreamError(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/followup', lessonLimiter.middleware, async (req, res) => {
    try {
      const { lesson, currentStepIndex, followUp, mode, language, attachment, attachments } =
        (req.body ?? {}) as {
          lesson?: unknown;
          currentStepIndex?: unknown;
          followUp?: unknown;
          mode?: unknown;
          language?: unknown;
          attachment?: unknown;
          attachments?: unknown;
        };

      const safeLesson = sanitizeLessonContext(lesson);
      if (!safeLesson) {
        return res.status(400).json({ error: 'Active lesson context is required.' });
      }

      const attachmentCheck = validateServerAttachments(attachments, attachment);
      if (!attachmentCheck.ok) {
        return res.status(400).json({ error: attachmentCheck.error });
      }
      const normalizedAttachments = attachmentCheck.attachments;

      const safeFollowUp = typeof followUp === 'string' ? followUp.trim() : '';
      if (safeFollowUp.length > MAX_QUESTION_CHARS) {
        return res.status(400).json({
          error: `Follow-up exceeds the ${MAX_QUESTION_CHARS.toLocaleString()}-character limit.`,
        });
      }

      if (!safeFollowUp && normalizedAttachments.length === 0) {
        return res.status(400).json({ error: 'Please type a follow-up question or attach a file.' });
      }

      const safeMode: TutorMode =
        typeof mode === 'string' && VALID_MODES.has(mode as TutorMode)
          ? (mode as TutorMode)
          : 'topic';
      const safeLanguage: TutorLanguage =
        typeof language === 'string' && VALID_LANGUAGES.has(language as TutorLanguage)
          ? (language as TutorLanguage)
          : 'English';
      const safeStepIndex =
        typeof currentStepIndex === 'number' && Number.isFinite(currentStepIndex)
          ? Math.max(0, Math.min(safeLesson.steps.length - 1, Math.floor(currentStepIndex)))
          : safeLesson.steps.length - 1;

      const MAX_RETRIES = 2;
      let correctionFeedback: string | undefined;
      let lastError = 'The follow-up response could not be parsed.';

      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        const rawJson = await generateFollowupRawJson({
          lesson: safeLesson,
          currentStepIndex: safeStepIndex,
          followUp: safeFollowUp || 'Please review my attached work and continue.',
          mode: safeMode,
          language: safeLanguage,
          attachments: normalizedAttachments,
          correctionFeedback,
        });

        const sanitized = sanitizeFollowup(rawJson);
        if (sanitized.ok) {
          return res.json({
            reply: sanitized.reply,
            steps: sanitized.steps,
            quiz: sanitized.quiz,
          });
        }

        lastError = sanitized.error;
        correctionFeedback = sanitized.error;
        console.warn(
          `[LearnPeak /api/followup] Attempt ${attempt + 1}/${MAX_RETRIES + 1} invalid: ${lastError}`
        );
      }

      return res.status(422).json({
        error: `Could not build a valid follow-up step after ${MAX_RETRIES + 1} attempts: ${lastError}`,
        invalidJson: true,
      });
    } catch (err) {
      const { status, message } = formatUpstreamError(err);
      return res.status(status).json({ error: message });
    }
  });

  app.post('/api/tts', ttsLimiter.middleware, async (req, res) => {
    try {
      const { text, voiceName, language } = (req.body ?? {}) as {
        text?: unknown;
        voiceName?: unknown;
        language?: unknown;
      };

      const safeText = typeof text === 'string' ? text.trim() : '';
      if (!safeText) {
        return res.status(400).json({ error: 'Narration text is required for TTS.' });
      }
      if (safeText.length > MAX_TTS_CHARS) {
        return res.status(400).json({
          error: `Narration text exceeds the ${MAX_TTS_CHARS}-character limit.`,
        });
      }

      const safeVoice: GeminiVoiceName =
        typeof voiceName === 'string' && VALID_GEMINI_VOICE_NAMES.has(voiceName as GeminiVoiceName)
          ? (voiceName as GeminiVoiceName)
          : 'Sulafat';
      const safeLanguage: TutorLanguage =
        typeof language === 'string' && VALID_LANGUAGES.has(language as TutorLanguage)
          ? (language as TutorLanguage)
          : 'English';

      const audio = await synthesizeSpeechWav({
        text: safeText,
        voiceName: safeVoice,
        language: safeLanguage,
      });

      return res.json(audio);
    } catch (err) {
      const { status, message } = formatUpstreamError(err);
      return res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    // Vite 8 injects /@vite/client even when hmr/ws are disabled; serve a lightweight
    // no-WebSocket client shim that preserves CSS injection and module hot hooks.
    const NO_WS_VITE_CLIENT = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`;

    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(NO_WS_VITE_CLIENT);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LearnPeak server listening on http://localhost:${PORT}`);
  });
}

startServer();
