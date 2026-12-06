import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  LessonScript,
  TutorLanguage,
  TutorMode,
  UploadedAttachment,
} from '../types/lesson';

import {
  VALID_GEMINI_VOICE_NAMES,
  type GeminiVoiceName,
} from '../utils/voiceConfig';

/**
 * Single model constants so Gemini models can be swapped in one place.
 */
export const GEMINI_MODEL = 'gemini-4-hydrogen';
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-lite-tts';

let cachedClient: GoogleGenAI | null = null;
let cachedTtsClient: GoogleGenAI | null = null;

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.'
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

/**
 * Dedicated module-scope v1beta client required for speechMetadata and speechConfig.
 */
function getTtsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured for Gemini TTS.');
  }
  if (!cachedTtsClient) {
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

const DRAW_COMMAND_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    type: {
      type: Type.STRING,
      enum: ['text', 'arrow', 'line', 'rect', 'circle', 'graph'],
      description: 'Drawing primitive type.',
    },
    x: { type: Type.NUMBER, description: 'X coordinate (0-1000) for text, rect, or graph box.' },
    y: { type: Type.NUMBER, description: 'Y coordinate (0-600) for text, rect, or graph box.' },
    content: { type: Type.STRING, description: 'Text string for type="text".' },
    size: { type: Type.NUMBER, description: 'Font size (16-34) for type="text".' },
    x1: { type: Type.NUMBER, description: 'Start X (0-1000) for arrow or line.' },
    y1: { type: Type.NUMBER, description: 'Start Y (0-600) for arrow or line.' },
    x2: { type: Type.NUMBER, description: 'End X (0-1000) for arrow or line.' },
    y2: { type: Type.NUMBER, description: 'End Y (0-600) for arrow or line.' },
    width: { type: Type.NUMBER, description: 'Width for rect or graph.' },
    height: { type: Type.NUMBER, description: 'Height for rect or graph.' },
    cx: { type: Type.NUMBER, description: 'Center X (0-1000) for circle.' },
    cy: { type: Type.NUMBER, description: 'Center Y (0-600) for circle.' },
    r: { type: Type.NUMBER, description: 'Radius for circle.' },
    label: { type: Type.STRING, description: 'Short label for arrow, line, rect, circle, or graph.' },
    color: { type: Type.STRING, description: 'Hex ink stroke color (e.g. #1C1F26, #1D4ED8, #0F766E, #B45309, #DC2626).' },
    fill: { type: Type.STRING, description: 'Soft hex fill color for rect or circle (e.g. #EFF6FF, #F0FDFA, #FEF3C7, #FEF2F2).' },
    expression: { type: Type.STRING, description: 'Valid mathjs expression in x for type="graph" (e.g. "x^2 - 4", "sin(x)").' },
    xRange: {
      type: Type.ARRAY,
      items: { type: Type.NUMBER },
      description: 'Two numbers [xMin, xMax] for type="graph".',
    },
    yRange: {
      type: Type.ARRAY,
      items: { type: Type.NUMBER },
      description: 'Two numbers [yMin, yMax] for type="graph".',
    },
  },
  required: ['type'],
};

const STEP_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    narration: {
      type: Type.STRING,
      description: 'Friendly spoken tutor narration for this step (1-3 clear sentences).',
    },
    clearBoard: {
      type: Type.BOOLEAN,
      description: 'Set true to start a clean whiteboard sheet before drawing this step so elements never overlap.',
    },
    awaitStudentTry: {
      type: Type.BOOLEAN,
      description: 'Set true in Homework mode when pausing to ask the student to try this step.',
    },
    hintPrompt: {
      type: Type.STRING,
      description: 'Short prompt asking the student what they get for this step (Homework mode).',
    },
    draw: {
      type: Type.ARRAY,
      items: DRAW_COMMAND_SCHEMA,
      description: 'Ordered drawing commands to animate on the 1000x600 whiteboard during this step.',
    },
  },
  required: ['narration', 'draw'],
};

const QUIZ_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      question: { type: Type.STRING },
      options: { type: Type.ARRAY, items: { type: Type.STRING } },
      answerIndex: { type: Type.INTEGER },
      explanation: { type: Type.STRING },
    },
    required: ['question', 'options', 'answerIndex', 'explanation'],
  },
};

const LESSON_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Short, clear lesson title.' },
    steps: {
      type: Type.ARRAY,
      items: STEP_SCHEMA,
      description: 'Ordered whiteboard lesson steps.',
    },
    quiz: QUIZ_SCHEMA,
    summaryNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 5 concise study bullet points the student can copy after the lesson.',
    },
  },
  required: ['title', 'steps', 'quiz', 'summaryNotes'],
};

const FOLLOWUP_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Brief conversational reply to display in the chat sidebar.',
    },
    steps: {
      type: Type.ARRAY,
      items: STEP_SCHEMA,
      description: '1 to 3 new whiteboard steps to append and play on the same board.',
    },
    quiz: QUIZ_SCHEMA,
  },
  required: ['reply', 'steps'],
};

function buildBaseSystemInstruction(mode: TutorMode, language: TutorLanguage): string {
  const modeGuidance: Record<TutorMode, string> = {
    topic: `MODE: TOPIC EXPLANATION.
- Teach the concept visually from the basics up in 4 to 6 progressive steps.
- Start with intuition and core components, then build relationships, formulas, or a plotted graph.
- Provide exactly 3 multiple-choice quiz questions testing real understanding (4 options each) and 3-5 crisp summaryNotes.`,

    homework: `MODE: HOMEWORK TUTOR (SOCRATIC — ONE HINT AT A TIME).
- CRITICAL RULE: NEVER give away the final answer straight away!
- On the initial lesson, produce ONLY 2 steps:
  Step 1: Restate/diagram the given information cleanly on the whiteboard so the student sees what we know.
  Step 2: Give ONLY Hint #1 (the very first small sub-step), set "awaitStudentTry": true, and set "hintPrompt" to a specific question asking the student to compute or explain that first piece.
- Keep "quiz" to 1-3 practice check questions (or empty until solved) and keep "summaryNotes" focused on the method, not spoiling the answer.
- On follow-ups, evaluate the student's attempt warmly: if they made a slip, gently show why on the board and let them retry; if they got it right or ask for the next hint, reveal ONLY the next single step until they solve the problem.`,

    exam: `MODE: EXAM PREP REVIEW.
- Distill the student's pasted/uploaded notes (or topic) into 4 to 6 high-yield visual revision steps.
- Step 1-3: Map out the core principles, equations, or processes visually with crisp diagrams/graphs.
- Dedicated step: Explicitly flag 2-3 COMMON EXAM MISTAKES / TRAPS using vermilion red callout boxes (color: "#DC2626", fill: "#FEF2F2") vs correct framing (color: "#0F766E", fill: "#F0FDFA").
- End with a strong 3-question exam-style multiple-choice quiz (4 options each) and 4-5 concise summaryNotes.`,
  };

  return `You are LearnPeak, a warm, crystal-clear visual whiteboard tutor.
You NEVER draw pixels directly — you write a structured JSON lesson script that animates step by step on a 1000x600 SVG whiteboard.

LANGUAGE REQUIREMENT:
- Write ALL titles, narration, whiteboard text/labels, hintPrompt, quiz questions/options/explanations, and summaryNotes in ${language}.
- Keep any "graph.expression" strictly in standard mathjs syntax using variable "x" (for example: "x^2 - 4", "sin(x)", "2*x + 1", "exp(-0.5*x)").

WHITEBOARD 1000x600 LAYOUT RULES (CRITICAL FOR LEGIBILITY):
1. Coordinates run from x = 0..1000 (left to right) and y = 0..600 (top to bottom). Keep all content safely inside x: 60..940, y: 55..545.
2. Every text command MUST include numeric x, y and non-empty content. Every arrow MUST include x1, y1, x2, y2. Every line MUST include x1, y1, x2, y2. Every rect MUST include x, y, width, height. Every circle MUST include cx, cy, r.
3. NEVER stack new elements on top of earlier elements!
   - Either place Step 1 in the top/left zone, Step 2 in the middle/right zone, etc., OR set "clearBoard": true whenever introducing a new diagram, a graph, or when the board already has ~8+ elements.
4. Keep text lines short (under 52 characters per text command) and well spaced vertically (at least 36px between lines). Use size 26-30 for titles, 18-21 for labels/equations.
5. For rects and circles, always give generous dimensions so labels fit cleanly inside (e.g. rect width 180-280, height 68-100; circle radius 48-75).
6. Use our warm studio ink palette:
   - Primary charcoal ink: "#1C1F26"
   - Cobalt accent: "#1D4ED8" (soft fill "#EFF6FF")
   - Forest teal: "#0F766E" (soft fill "#F0FDFA")
   - Warm amber: "#B45309" (soft fill "#FEF3C7")
   - Mistake/alert vermilion: "#DC2626" (soft fill "#FEF2F2")
7. Whenever the topic involves a mathematical function, physics curve, or relationship y = f(x), include a "graph" command with a valid mathjs "expression", sensible "xRange" and "yRange", and bounding box (e.g. x: 85, y: 105, width: 520, height: 370) so the front end computes the exact curve with mathjs.
8. Each step should contain 2 to 6 focused draw commands paired with natural, conversational spoken narration (1-3 sentences, no markdown symbols like ** or # in narration since it is read aloud).

${modeGuidance[mode]}

Return ONLY valid JSON matching the provided schema.`;
}

type ContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

/**
 * Single centralized Gemini API call function.
 */
export async function callGeminiTutor(params: {
  parts: ContentPart[];
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
}): Promise<string> {
  const ai = getGenAIClient();
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: { parts: params.parts },
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: params.responseSchema,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    },
  });

  const text = response.text;
  console.log('[LearnPeak Gemini raw output]', text ?? '<empty>');
  if (!text || !text.trim()) {
    throw new Error('Gemini returned an empty response. Please retry.');
  }
  return text.trim();
}

function appendAttachmentsToParts(
  parts: ContentPart[],
  attachments: UploadedAttachment[] | undefined
): string {
  if (!attachments || attachments.length === 0) return '';

  const textBlocks: string[] = [];
  for (const att of attachments) {
    if ((att.kind === 'image' || att.kind === 'pdf') && att.data) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType || (att.kind === 'pdf' ? 'application/pdf' : 'image/png'),
          data: att.data,
        },
      });
    } else if (att.kind === 'text' && att.data.trim()) {
      // Keep each extracted document reasonably bounded while preserving full study context
      textBlocks.push(`--- Uploaded File: ${att.name} ---\n${att.data.slice(0, 24000)}`);
    }
  }

  return textBlocks.length > 0 ? `\n\n${textBlocks.join('\n\n')}` : '';
}

export async function generateLessonRawJson(params: {
  question: string;
  mode: TutorMode;
  language: TutorLanguage;
  attachments?: UploadedAttachment[];
  correctionFeedback?: string;
}): Promise<string> {
  const parts: ContentPart[] = [];
  const extractedTextSection = appendAttachmentsToParts(parts, params.attachments);
  const hasAttachments = Boolean(params.attachments && params.attachments.length > 0);

  let promptText = `Student request (${params.mode} mode, language: ${params.language}):\n`;
  if (params.question.trim()) {
    promptText += params.question.trim();
  } else if (hasAttachments) {
    promptText +=
      params.mode === 'homework'
        ? 'Read the uploaded homework files carefully and guide me step by step, one hint at a time.'
        : params.mode === 'exam'
        ? 'Use the uploaded study files as source material to create a focused exam revision walkthrough, flag common mistakes, and end with a 3-question quiz.'
        : 'Read the uploaded files carefully and explain the core concepts visually on the whiteboard.';
  }

  if (hasAttachments && (params.mode === 'homework' || params.mode === 'exam')) {
    promptText += `\n\nIMPORTANT: Base this ${
      params.mode === 'homework' ? 'Homework' : 'Exam Prep'
    } lesson directly on the uploaded source material (${params.attachments!
      .map((a) => a.name)
      .join(', ')}).`;
  }

  promptText += extractedTextSection;

  if (params.correctionFeedback) {
    promptText += `\n\nYour last output was invalid because: ${params.correctionFeedback}. Return the corrected JSON only.`;
  }

  parts.push({ text: promptText });

  return callGeminiTutor({
    parts,
    systemInstruction: buildBaseSystemInstruction(params.mode, params.language),
    responseSchema: LESSON_RESPONSE_SCHEMA,
  });
}

export async function generateFollowupRawJson(params: {
  lesson: LessonScript;
  currentStepIndex: number;
  followUp: string;
  mode: TutorMode;
  language: TutorLanguage;
  attachments?: UploadedAttachment[];
  correctionFeedback?: string;
}): Promise<string> {
  const parts: ContentPart[] = [];
  const extractedTextSection = appendAttachmentsToParts(parts, params.attachments);

  const coveredSteps = params.lesson.steps
    .slice(0, params.currentStepIndex + 1)
    .map((s, idx) => `Step ${idx + 1}: ${s.narration}`)
    .join('\n');

  let promptText = `Lesson title: "${params.lesson.title}"
Current step shown on board: Step ${params.currentStepIndex + 1} of ${params.lesson.steps.length}

Steps taught so far:
${coveredSteps}

Student's follow-up / attempt:
${params.followUp.trim()}${extractedTextSection}

Respond in ${params.language}. Return 1 to 3 new whiteboard steps that directly address the student's question or attempt on the same whiteboard (use "clearBoard": true if drawing a fresh diagram so nothing overlaps existing strokes).`;

  if (params.correctionFeedback) {
    promptText += `\n\nYour last output was invalid because: ${params.correctionFeedback}. Return the corrected JSON only.`;
  }

  parts.push({ text: promptText });

  return callGeminiTutor({
    parts,
    systemInstruction: buildBaseSystemInstruction(params.mode, params.language),
    responseSchema: FOLLOWUP_RESPONSE_SCHEMA,
  });
}

/**
 * Generates calm, encouraging, slightly-slower-than-normal WAV audio via Gemini TTS.
 */
export async function synthesizeSpeechWav(params: {
  text: string;
  voiceName?: GeminiVoiceName;
  language?: TutorLanguage;
}): Promise<{ base64Audio: string; mimeType: string }> {
  const ttsAi = getTtsClient();
  const safeVoice: GeminiVoiceName =
    params.voiceName && VALID_GEMINI_VOICE_NAMES.has(params.voiceName)
      ? params.voiceName
      : 'Sulafat';
  const langLabel = params.language || 'English';

  const response = await ttsAi.models.generateContent({
    model: GEMINI_TTS_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: params.text.trim().slice(0, 1200),
            speechMetadata: {
              style: `Warm, friendly, calm, encouraging ${langLabel} tutor speaking slightly slower than normal with gentle clarity`,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: safeVoice },
        },
      },
    },
  });

  const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  const base64Audio = inline?.data;
  if (!base64Audio) {
    throw new Error('Gemini TTS did not return audio data.');
  }

  return {
    base64Audio,
    mimeType: inline?.mimeType || 'audio/wav',
  };
}
