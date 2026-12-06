import type {
  LessonScript,
  LessonStep,
  QuizQuestion,
  TutorLanguage,
  TutorMode,
  UploadedAttachment,
} from '../types/lesson';
import {
  sanitizeFollowup,
  sanitizeLesson,
} from '../utils/lessonValidator';

export interface LessonRequestPayload {
  question: string;
  mode: TutorMode;
  language: TutorLanguage;
  attachments?: UploadedAttachment[];
}

export interface FollowupRequestPayload {
  lesson: LessonScript;
  currentStepIndex: number;
  followUp: string;
  mode: TutorMode;
  language: TutorLanguage;
  attachments?: UploadedAttachment[];
}

export class TutorApiError extends Error {
  invalidJson: boolean;
  status: number;

  constructor(message: string, status = 500, invalidJson = false) {
    super(message);
    this.name = 'TutorApiError';
    this.status = status;
    this.invalidJson = invalidJson;
  }
}

export async function fetchLesson(payload: LessonRequestPayload): Promise<LessonScript> {
  const res = await fetch('/api/lesson', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new TutorApiError('Server returned unreadable JSON. Please retry.', res.status, true);
  }

  if (!res.ok) {
    throw new TutorApiError(
      typeof body.error === 'string' ? body.error : 'Could not generate the lesson. Please retry.',
      res.status,
      Boolean(body.invalidJson)
    );
  }

  const sanitized = sanitizeLesson(body.lesson);
  if (!sanitized.ok) {
    throw new TutorApiError(
      `Lesson validation failed: ${sanitized.error}`,
      422,
      true
    );
  }

  return sanitized.lesson;
}

export async function fetchFollowup(payload: FollowupRequestPayload): Promise<{
  reply: string;
  steps: LessonStep[];
  quiz?: QuizQuestion[];
}> {
  const res = await fetch('/api/followup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new TutorApiError('Server returned unreadable follow-up JSON. Please retry.', res.status, true);
  }

  if (!res.ok) {
    throw new TutorApiError(
      typeof body.error === 'string' ? body.error : 'Could not answer your follow-up. Please retry.',
      res.status,
      Boolean(body.invalidJson)
    );
  }

  const sanitized = sanitizeFollowup(body);
  if (!sanitized.ok) {
    throw new TutorApiError(
      `Follow-up validation failed: ${sanitized.error}`,
      422,
      true
    );
  }

  return {
    reply: sanitized.reply,
    steps: sanitized.steps,
    quiz: sanitized.quiz,
  };
}

export async function fetchSpeechAudio(params: {
  text: string;
  voiceName: string;
  language: TutorLanguage;
  signal?: AbortSignal;
}): Promise<{ base64Audio: string; mimeType: string }> {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: params.text,
      voiceName: params.voiceName,
      language: params.language,
    }),
    signal: params.signal,
  });

  if (!res.ok) {
    throw new TutorApiError('Gemini TTS unavailable', res.status);
  }

  const body = (await res.json()) as { base64Audio?: string; mimeType?: string };
  if (!body.base64Audio) {
    throw new TutorApiError('Gemini TTS returned empty audio', 502);
  }

  return {
    base64Audio: body.base64Audio,
    mimeType: body.mimeType || 'audio/wav',
  };
}
