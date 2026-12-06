export type TutorMode = 'topic' | 'homework' | 'exam';

export type TutorLanguage = 'English' | 'Hindi' | 'Spanish' | 'French' | 'German';

export const TUTOR_LANGUAGES: readonly TutorLanguage[] = [
  'English',
  'Hindi',
  'Spanish',
  'French',
  'German',
] as const;

export const LANGUAGE_BCP47: Record<TutorLanguage, string> = {
  English: 'en-US',
  Hindi: 'hi-IN',
  Spanish: 'es-ES',
  French: 'fr-FR',
  German: 'de-DE',
};

export interface TextDrawCommand {
  type: 'text';
  x: number;
  y: number;
  content: string;
  size?: number;
  color?: string;
}

export interface ArrowDrawCommand {
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  color?: string;
}

export interface LineDrawCommand {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label?: string;
  color?: string;
}

export interface RectDrawCommand {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  color?: string;
  fill?: string;
}

export interface CircleDrawCommand {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
  label?: string;
  color?: string;
  fill?: string;
}

export interface GraphDrawCommand {
  type: 'graph';
  expression: string;
  xRange: [number, number];
  yRange: [number, number];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  label?: string;
  color?: string;
}

export type DrawCommand =
  | TextDrawCommand
  | ArrowDrawCommand
  | LineDrawCommand
  | RectDrawCommand
  | CircleDrawCommand
  | GraphDrawCommand;

export interface LessonStep {
  narration: string;
  draw: DrawCommand[];
  clearBoard?: boolean;
  awaitStudentTry?: boolean;
  hintPrompt?: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

export interface LessonScript {
  title: string;
  steps: LessonStep[];
  quiz: QuizQuestion[];
  summaryNotes?: string[];
}

export interface UploadedAttachment {
  id: string;
  name: string;
  size: number;
  kind: 'image' | 'pdf' | 'text';
  mimeType: string;
  data: string; // base64 (without data: prefix) for image/pdf, or extracted UTF-8 text for documents/text
  previewUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'student' | 'tutor';
  text: string;
  addedStepRange?: [number, number];
}
