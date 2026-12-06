import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { EXAMPLE_PROMPTS, type ExamplePrompt } from '../data/examples';
import {
  TUTOR_LANGUAGES,
  type TutorLanguage,
  type TutorMode,
  type UploadedAttachment,
} from '../types/lesson';
import {
  ACCEPTED_FILE_EXTENSIONS,
  formatFileSize,
  getExtension,
  isSafeImagePreviewUrl,
  parseUploadedFile,
} from '../utils/fileParser';

interface LandingInputProps {
  mode: TutorMode;
  language: TutorLanguage;
  loading: boolean;
  error: string | null;
  canRetry: boolean;
  onModeChange: (mode: TutorMode) => void;
  onLanguageChange: (lang: TutorLanguage) => void;
  onSubmitLesson: (question: string, attachments?: UploadedAttachment[]) => void;
  onSelectExample: (example: ExamplePrompt) => void;
  onRetry: () => void;
  onStartSample: () => void;
}

const MODE_OPTIONS: Array<{
  id: TutorMode;
  label: string;
  description: string;
  placeholder: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'topic',
    label: 'Topic',
    description: 'Visual explanation built step by step from the basics up.',
    placeholder:
      'Ask anything you want to see explained — e.g., "How do parabolas work?" or "Explain photosynthesis step by step"',
    icon: BookOpen,
  },
  {
    id: 'homework',
    label: 'Homework',
    description: 'Guided coaching — one hint at a time using your question or uploaded files.',
    placeholder:
      'Type your homework problem or drop a photo, PDF, DOCX, or code file — I will guide you one hint at a time.',
    icon: HelpCircle,
  },
  {
    id: 'exam',
    label: 'Exam Prep',
    description: 'Turns your notes or uploaded study files into key points, common traps, and a 3-question quiz.',
    placeholder:
      'Paste study notes or drop PDFs, slides (PPTX), DOCX, spreadsheets, or text files — I will turn them into a visual revision.',
    icon: GraduationCap,
  },
];

const HERO_IMAGE_SRC = '/src/assets/images/chalkline_hero_sketch_1796592299912.jpg';

function AttachmentIcon({ attachment }: { attachment: UploadedAttachment }) {
  if (attachment.kind === 'image' && isSafeImagePreviewUrl(attachment.previewUrl)) {
    return (
      <img
        src={attachment.previewUrl}
        alt=""
        className="h-6 w-6 rounded object-cover shrink-0 border border-[#DCD8CD]"
      />
    );
  }
  const ext = getExtension(attachment.name);
  if (attachment.kind === 'image') {
    return <ImageIcon className="h-4 w-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />;
  }
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    return <FileSpreadsheet className="h-4 w-4 text-[#0F766E] shrink-0" aria-hidden="true" />;
  }
  if (['py', 'js', 'jsx', 'ts', 'tsx', 'java', 'c', 'cpp', 'h', 'hpp', 'json', 'html', 'xml'].includes(ext)) {
    return <FileCode2 className="h-4 w-4 text-[#B45309] shrink-0" aria-hidden="true" />;
  }
  return <FileText className="h-4 w-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />;
}

export const LandingInput: React.FC<LandingInputProps> = ({
  mode,
  language,
  loading,
  error,
  canRetry,
  onModeChange,
  onLanguageChange,
  onSubmitLesson,
  onSelectExample,
  onRetry,
  onStartSample,
}) => {
  const [question, setQuestion] = useState('');
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [parsingFiles, setParsingFiles] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [imageBroken, setImageBroken] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];

  const ingestFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setParsingFiles(true);
    setValidationError(null);

    const parsedAttachments: UploadedAttachment[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const result = await parseUploadedFile(file);
      if (result.ok) {
        parsedAttachments.push(result.attachment);
      } else {
        errors.push(result.error);
      }
    }

    if (parsedAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...parsedAttachments]);
    }
    if (errors.length > 0) {
      setValidationError(errors.join(' '));
    }

    setParsingFiles(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void ingestFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void ingestFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed && attachments.length === 0) {
      setValidationError('Enter a question, paste study notes, or upload a file to begin.');
      return;
    }
    setValidationError(null);
    onSubmitLesson(trimmed, attachments.length > 0 ? attachments : undefined);
  };

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Main Hero & Composer Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        {/* Left: Headline + Interactive Lesson Composer */}
        <div className="flex flex-col justify-between gap-6 lg:col-span-7">
          <div className="space-y-3">
            <h1
              className="font-display text-3xl font-bold tracking-tight text-[#1C1F26] sm:text-4xl lg:text-[42px] lg:leading-[1.12]"
              style={{ textWrap: 'balance' }}
            >
              Watch every idea drawn out, step by step.
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-[#525866] sm:text-lg">
              Ask a question, upload homework, or paste exam notes. LearnPeak talks you through
              each step while sketching diagrams and live graphs on a paper whiteboard.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            data-testid="lesson-composer"
            data-dragging={isDragging ? 'true' : 'false'}
            className={`relative rounded-2xl border bg-white p-5 shadow-xs transition-colors sm:p-6 ${
              isDragging
                ? 'border-[#1D4ED8] bg-[#F8FAFF] ring-2 ring-[#1D4ED8]/20'
                : 'border-[#E5E2D9]'
            }`}
            noValidate
          >
            {/* Drag-and-Drop Overlay Prompt */}
            {isDragging && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-2xl bg-[#EFF6FF]/92 text-center">
                <Upload className="h-8 w-8 text-[#1D4ED8]" aria-hidden="true" />
                <p className="font-display text-base font-semibold text-[#1E3A8A]">
                  Drop files here to attach
                </p>
                <p className="text-xs text-[#3B82F6]">
                  PDF, images, DOCX, PPTX, XLSX, or text & code files (up to 15 MB each)
                </p>
              </div>
            )}

            {/* Controls Row: Mode Selector + Language Selector */}
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                className="inline-flex rounded-xl bg-[#F4F2EC] p-1"
                role="tablist"
                aria-label="Learning mode"
              >
                {MODE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onModeChange(opt.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                        active
                          ? 'bg-white text-[#1D4ED8] shadow-xs'
                          : 'text-[#525866] hover:text-[#1C1F26]'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="lesson-language"
                  className="text-sm font-medium text-[#525866] whitespace-nowrap"
                >
                  Language
                </label>
                <select
                  id="lesson-language"
                  value={language}
                  onChange={(e) => onLanguageChange(e.target.value as TutorLanguage)}
                  className="min-h-[40px] rounded-lg border border-[#DCD8CD] bg-[#FAF9F6] px-3 py-1.5 text-sm font-medium text-[#1C1F26] transition-colors hover:border-[#B8B3A6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
                >
                  {TUTOR_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="mb-3 text-sm text-[#5C6270]">{activeModeMeta.description}</p>

            {/* Primary Prompt Input */}
            <label htmlFor="lesson-prompt-input" className="sr-only">
              Your question or study notes
            </label>
            <textarea
              id="lesson-prompt-input"
              rows={4}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder={activeModeMeta.placeholder}
              disabled={loading}
              className="w-full resize-y rounded-xl border border-[#DCD8CD] bg-[#FFFEFA] p-4 text-base leading-relaxed text-[#1C1F26] placeholder:text-[#888E9B] transition-colors focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 disabled:opacity-60"
            />

            {/* Removable Uploaded File Chips */}
            {(attachments.length > 0 || parsingFiles) && (
              <div
                className="mt-3 flex flex-wrap items-center gap-2"
                data-testid="uploaded-file-list"
              >
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex max-w-full items-center gap-2 rounded-xl border border-[#DCD8CD] bg-[#FAF9F6] py-1.5 pr-1.5 pl-2.5 text-xs"
                  >
                    <AttachmentIcon attachment={att} />
                    <span className="max-w-[180px] truncate font-medium text-[#1C1F26]">
                      {att.name}
                    </span>
                    <span className="font-mono text-[11px] text-[#6B7280] tabular-nums whitespace-nowrap shrink-0">
                      {formatFileSize(att.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(att.id)}
                      aria-label={`Remove ${att.name}`}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[#5C6270] transition-colors hover:bg-[#E5E2D9] hover:text-[#1C1F26]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {parsingFiles && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Reading files...</span>
                  </span>
                )}
              </div>
            )}

            {/* Inline Validation or API Error Banner */}
            {(validationError || error) && (
              <div
                role="alert"
                className="mt-4 flex flex-col gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
                  <span>{validationError || error}</span>
                </div>
                {error && canRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-3.5 py-2 text-xs font-semibold text-[#991B1B] whitespace-nowrap shrink-0 hover:bg-[#FEE2E2]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}

            {/* Action Bar */}
            <div className="mt-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={ACCEPTED_FILE_EXTENSIONS}
                    onChange={handleFileChange}
                    className="hidden"
                    id="homework-file-upload"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={loading || parsingFiles}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DCD8CD] bg-white px-4 py-2 text-sm font-medium text-[#1C1F26] whitespace-nowrap shrink-0 transition-colors hover:bg-[#FAF9F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-60"
                  >
                    <Paperclip className="h-4 w-4 text-[#5C6270]" aria-hidden="true" />
                    <span>Upload or drop files</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading || parsingFiles}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-6 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#1E40AF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Sketching lesson...</span>
                    </>
                  ) : (
                    <>
                      <span>Start Lesson</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </div>

              <p className="text-xs leading-relaxed text-[#6B7280]">
                Supports PDF, images (PNG, JPG, WEBP, HEIC), DOCX, PPTX, XLSX/XLS, and text or code files (TXT, MD, CSV, JSON, HTML, XML, RTF, PY, JS, JAVA, C, CPP) — up to 15 MB per file.
              </p>
            </div>
          </form>
        </div>

        {/* Right: Studio Visual Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E5E2D9] bg-white p-5 lg:col-span-5">
          <div className="overflow-hidden rounded-xl border border-[#EDEAE2] bg-[#FAF9F6] aspect-[4/3] w-full">
            {!imageBroken ? (
              <img
                src={HERO_IMAGE_SRC}
                alt="Hand-sketched notebook whiteboard showing a cobalt parabola graph y = x squared, a right triangle, and planetary orbits drawn with a fountain pen"
                referrerPolicy="no-referrer"
                onError={() => setImageBroken(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center text-[#5C6270]">
                <ImageIcon className="h-10 w-10 text-[#1D4ED8]" aria-hidden="true" />
                <p className="font-display text-lg font-semibold text-[#1C1F26]">
                  Visual Whiteboard Studio
                </p>
                <p className="text-sm">Animated hand-drawn diagrams, math graphs, and voice playback.</p>
              </div>
            )}
          </div>

          <div id="how-it-works" className="mt-5 space-y-3 border-t border-[#EFECE4] pt-4">
            <div className="grid grid-cols-1 gap-2.5 text-sm text-[#4B5563]">
              <p>
                <strong className="font-semibold text-[#1C1F26]">01. Drawn step by step</strong> —
                Every line, arrow, and formula animates in sync with spoken narration.
              </p>
              <p>
                <strong className="font-semibold text-[#1C1F26]">02. Computed math graphs</strong> —
                Curves are plotted accurately from expressions, never guessed.
              </p>
              <p>
                <strong className="font-semibold text-[#1C1F26]">03. Interrupt anytime</strong> —
                Ask follow-ups in the sidebar and watch new sketches appear on the same board.
              </p>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={onStartSample}
                disabled={loading}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2 text-sm font-semibold text-[#1D4ED8] transition-colors hover:bg-[#DBEAFE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
              >
                <span>Open Interactive Sample Whiteboard</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5 Clickable Example Questions */}
      <section id="examples" className="mt-10 border-t border-[#E6E3DA] pt-8">
        <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <h2 className="font-display text-xl font-semibold text-[#1C1F26] sm:text-2xl">
            Try an example question
          </h2>
          <p className="text-sm text-[#5C6270]">
            Click any topic to generate a visual lesson in {language}.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {EXAMPLE_PROMPTS.map((example) => (
            <button
              key={example.id}
              type="button"
              disabled={loading}
              onClick={() => onSelectExample(example)}
              className="group flex flex-col justify-between rounded-2xl border border-[#E5E2D9] bg-white p-4 text-left transition-all hover:border-[#93C5FD] hover:shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-60"
            >
              <div>
                <p className="text-xs font-medium text-[#5C6270]">
                  <span className="font-semibold text-[#1D4ED8]">{example.subject}</span>
                  <span className="mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span>{example.topicArea}</span>
                </p>
                <p className="mt-2.5 text-[15px] font-semibold leading-snug text-[#1C1F26] group-hover:text-[#1D4ED8]">
                  {example.title}
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#5C6270] group-hover:text-[#1D4ED8]">
                <span>Watch lesson</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
