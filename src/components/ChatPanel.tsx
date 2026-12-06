import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Loader2,
  Paperclip,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  TutorMode,
  UploadedAttachment,
} from '../types/lesson';

import {
  ACCEPTED_FILE_EXTENSIONS,
  formatFileSize,
  parseUploadedFile,
} from '../utils/fileParser';

interface ChatPanelProps {
  messages: ChatMessage[];
  mode: TutorMode;
  loading: boolean;
  error: string | null;
  canRetry: boolean;
  onSendMessage: (message: string, attachments?: UploadedAttachment[]) => void;
  onRetry: () => void;
  onJumpToStep: (stepIndex: number) => void;
}

const TOPIC_QUICK_PROMPTS = [
  'Explain that differently',
  'Why does this work?',
  'Show another example',
];

const HOMEWORK_QUICK_PROMPTS = [
  'Need the next hint',
  'Check my work so far',
  'Explain that differently',
];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  mode,
  loading,
  error,
  canRetry,
  onSendMessage,
  onRetry,
  onJumpToStep,
}) => {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const quickPrompts =
    mode === 'homework' ? HOMEWORK_QUICK_PROMPTS : TOPIC_QUICK_PROMPTS;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const added: UploadedAttachment[] = [];
    const errors: string[] = [];
    for (const file of files) {
      const res = await parseUploadedFile(file);
      if (res.ok) added.push(res.attachment);
      else errors.push(res.error);
    }
    if (added.length > 0) setAttachments((prev) => [...prev, ...added]);
    setValidationError(errors.length > 0 ? errors.join(' ') : null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) {
      setValidationError('Type a question or attach a file first.');
      return;
    }
    setValidationError(null);
    onSendMessage(
      trimmed || 'Please review my attached file and explain the next step.',
      attachments.length > 0 ? attachments : undefined
    );
    setInput('');
    setAttachments([]);
  };

  return (
    <aside
      aria-label="Tutor follow-up chat"
      className="flex h-full flex-col rounded-2xl border border-[#E5E2D9] bg-white shadow-xs"
    >
      {/* Header */}
      <div className="border-b border-[#EFECE4] px-4 py-3.5 sm:px-5">
        <h3 className="font-display text-base font-semibold text-[#1C1F26]">
          Ask Your Tutor
        </h3>
        <p className="mt-0.5 text-xs leading-relaxed text-[#5C6270]">
          {mode === 'homework'
            ? 'Type your attempt or ask for the next hint — new steps draw right on this board.'
            : 'Interrupt anytime with a follow-up — new diagrams play right on this board.'}
        </p>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5" style={{ minHeight: '220px', maxHeight: '440px' }}>
        {messages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DFDCD2] bg-[#FAF9F6] p-4 text-sm leading-relaxed text-[#5C6270]">
            {mode === 'homework'
              ? 'Ready when you are. Share your first step here and I will check it before we move on.'
              : 'Pause and ask "why?", "explain that differently", or any specific question about the current sketch.'}
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'student' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'student'
                    ? 'bg-[#1D4ED8] text-white'
                    : 'border border-[#E5E2D9] bg-[#FAF9F6] text-[#1C1F26]'
                }`}
              >
                <p>{msg.text}</p>
                {msg.addedStepRange && (
                  <button
                    type="button"
                    onClick={() => onJumpToStep(msg.addedStepRange![0])}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    <span>
                      Jump to Step {msg.addedStepRange[0] + 1}
                      {msg.addedStepRange[1] > msg.addedStepRange[0]
                        ? `–${msg.addedStepRange[1] + 1}`
                        : ''}
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-2 rounded-xl border border-[#DBEAFE] bg-[#F8FAFF] px-3.5 py-2.5 text-xs font-medium text-[#1E40AF]">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            <span>Drawing your follow-up on the whiteboard...</span>
          </div>
        )}
      </div>

      {/* Quick Prompts + Composer */}
      <div className="border-t border-[#EFECE4] p-4 sm:px-5">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={loading}
              onClick={() => onSendMessage(prompt)}
              className="rounded-lg border border-[#E2DFD7] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-[#374151] whitespace-nowrap transition-colors hover:border-[#93C5FD] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        {attachments.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#E2DFD7] bg-[#FAF9F6] px-2.5 py-1 text-xs"
              >
                <span className="max-w-[160px] truncate font-medium text-[#1C1F26]">
                  {att.name}
                </span>
                <span className="shrink-0 text-[11px] text-[#6B7280]">
                  {formatFileSize(att.size)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                  }
                  aria-label={`Remove ${att.name}`}
                  className="rounded p-0.5 text-[#5C6270] hover:bg-[#E5E2D9] hover:text-[#1C1F26]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {(validationError || error) && (
          <div
            role="alert"
            className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
          >
            <div className="flex items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#DC2626]" aria-hidden="true" />
              <span>{validationError || error}</span>
            </div>
            {error && canRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1 rounded border border-[#FCA5A5] bg-white px-2 py-1 font-semibold text-[#991B1B] whitespace-nowrap shrink-0 hover:bg-[#FEE2E2]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2" noValidate>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_FILE_EXTENSIONS}
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            aria-label="Attach files"
            title="Attach PDF, image, DOCX, PPTX, XLSX, or text file"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCD8CD] bg-white text-[#525866] transition-colors hover:bg-[#FAF9F6] hover:text-[#1C1F26] disabled:opacity-50"
          >
            <Paperclip className="h-4 w-4" aria-hidden="true" />
          </button>

          <label htmlFor="chat-followup-input" className="sr-only">
            Ask a follow-up question
          </label>
          <input
            id="chat-followup-input"
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (validationError) setValidationError(null);
            }}
            disabled={loading}
            placeholder={
              mode === 'homework'
                ? 'Type your step or answer...'
                : 'Ask "why?" or "explain differently"...'
            }
            className="min-h-[44px] flex-1 rounded-xl border border-[#DCD8CD] bg-[#FFFEFA] px-3.5 text-sm text-[#1C1F26] placeholder:text-[#888E9B] focus:border-[#1D4ED8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/15 disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={loading}
            aria-label="Send follow-up question"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8] text-white transition-colors hover:bg-[#1E40AF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </aside>
  );
};
