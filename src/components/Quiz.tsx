import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { LessonScript } from '../types/lesson';
import { buildCopyableNotes } from '../utils/lessonValidator';

interface QuizProps {
  lesson: LessonScript;
  onBackToBoard: () => void;
  onNewLesson: () => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export const Quiz: React.FC<QuizProps> = ({
  lesson,
  onBackToBoard,
  onNewLesson,
}) => {
  const questions = lesson.quiz;
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [completed, setCompleted] = useState(questions.length === 0);
  const [copied, setCopied] = useState(false);

  const summaryBullets = useMemo(() => {
    if (lesson.summaryNotes && lesson.summaryNotes.length > 0) {
      return lesson.summaryNotes;
    }
    return lesson.steps.map((s) => s.narration);
  }, [lesson]);

  const copyableText = useMemo(() => buildCopyableNotes(lesson), [lesson]);

  const activeQuestion = questions[currentIdx];
  const selectedForCurrent = selectedAnswers[currentIdx];
  const hasAnsweredCurrent = typeof selectedForCurrent === 'number';
  const isCurrentCorrect =
    hasAnsweredCurrent && activeQuestion && selectedForCurrent === activeQuestion.answerIndex;

  const totalScore = useMemo(() => {
    return questions.reduce((acc, q, idx) => {
      return acc + (selectedAnswers[idx] === q.answerIndex ? 1 : 0);
    }, 0);
  }, [questions, selectedAnswers]);

  const handleSelectOption = (optionIndex: number) => {
    if (hasAnsweredCurrent) return;
    setSelectedAnswers((prev) => ({ ...prev, [currentIdx]: optionIndex }));
  };

  const handleNext = () => {
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((prev) => prev + 1);
    } else {
      setCompleted(true);
    }
  };

  const handleRetake = () => {
    setSelectedAnswers({});
    setCurrentIdx(0);
    setCompleted(false);
  };

  const handleCopyNotes = async () => {
    try {
      await navigator.clipboard.writeText(copyableText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback copy via temporary textarea
      const area = document.createElement('textarea');
      area.value = copyableText;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2400);
      } finally {
        document.body.removeChild(area);
      }
    }
  };

  return (
    <div className="mx-auto w-full max-w-[820px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToBoard}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCD8CD] bg-white px-4 py-2 text-sm font-medium text-[#1C1F26] whitespace-nowrap transition-colors hover:bg-[#FAF9F6]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Whiteboard</span>
        </button>

        <p className="text-sm font-medium text-[#5C6270] truncate max-w-md">
          {lesson.title}
        </p>
      </div>

      {!completed && activeQuestion ? (
        <section className="rounded-2xl border border-[#E5E2D9] bg-white p-6 shadow-xs sm:p-8">
          <div className="mb-5 flex items-center justify-between text-xs font-medium text-[#5C6270]">
            <span className="font-mono tabular-nums">
              Question {currentIdx + 1} of {questions.length}
            </span>
            <span className="font-mono tabular-nums">
              Score so far: {totalScore} / {Object.keys(selectedAnswers).length}
            </span>
          </div>

          <h2 className="font-display text-xl font-bold leading-snug text-[#1C1F26] sm:text-2xl">
            {activeQuestion.question}
          </h2>

          <div className="mt-6 space-y-3" role="radiogroup" aria-label="Quiz options">
            {activeQuestion.options.map((option, optIdx) => {
              const isSelected = selectedForCurrent === optIdx;
              const isRightOption = optIdx === activeQuestion.answerIndex;

              let buttonStyle =
                'border-[#E2DFD7] bg-[#FFFEFA] text-[#1C1F26] hover:border-[#93C5FD] hover:bg-[#F8FAFF]';
              if (hasAnsweredCurrent) {
                if (isRightOption) {
                  buttonStyle = 'border-[#0F766E] bg-[#F0FDFA] text-[#115E59]';
                } else if (isSelected) {
                  buttonStyle = 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]';
                } else {
                  buttonStyle = 'border-[#ECE9E0] bg-white text-[#888E9B]';
                }
              }

              return (
                <button
                  key={optIdx}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={hasAnsweredCurrent}
                  onClick={() => handleSelectOption(optIdx)}
                  className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${buttonStyle}`}
                >
                  <span className="flex items-center gap-3">
                    <span className="font-mono text-xs font-semibold opacity-75">
                      {OPTION_LETTERS[optIdx] || optIdx + 1}.
                    </span>
                    <span>{option}</span>
                  </span>
                  {hasAnsweredCurrent && isRightOption && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] shrink-0">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Correct</span>
                    </span>
                  )}
                  {hasAnsweredCurrent && isSelected && !isRightOption && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DC2626] shrink-0">
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Your pick</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {hasAnsweredCurrent && (
            <div
              className={`mt-6 rounded-xl border p-4 ${
                isCurrentCorrect
                  ? 'border-[#99F6E4] bg-[#F0FDFA] text-[#134E4A]'
                  : 'border-[#FECACA] bg-[#FEF2F2] text-[#7F1D1D]'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {isCurrentCorrect ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
                    <span>Spot on!</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 text-[#DC2626]" aria-hidden="true" />
                    <span>Not quite — here is why:</span>
                  </>
                )}
              </div>
              <p className="mt-2 text-sm leading-relaxed">{activeQuestion.explanation}</p>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#1E40AF]"
                >
                  <span>
                    {currentIdx + 1 < questions.length
                      ? 'Next Question'
                      : 'View Results & Study Notes'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {/* Quiz Score Summary */}
          {questions.length > 0 && (
            <section className="rounded-2xl border border-[#E5E2D9] bg-white p-6 shadow-xs sm:p-8">
              <p className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                Quiz Complete
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-[#1C1F26] sm:text-3xl">
                You scored {totalScore} out of {questions.length}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#525866]">
                {totalScore === questions.length
                  ? 'Great mastery — every concept clicked. Copy the summary notes below to keep for revision.'
                  : 'Good progress! Revisit any whiteboard step or retake the quiz to lock in the ideas.'}
              </p>

              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DCD8CD] bg-white px-4 py-2 text-sm font-medium text-[#1C1F26] whitespace-nowrap hover:bg-[#FAF9F6]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Retake Quiz</span>
                </button>
                <button
                  type="button"
                  onClick={onNewLesson}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1E40AF]"
                >
                  <span>Start Another Lesson</span>
                </button>
              </div>
            </section>
          )}

          {/* Copyable Study Notes Summary */}
          <section className="rounded-2xl border border-[#E5E2D9] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE4] pb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-[#1C1F26]">
                  Study Notes Summary
                </h3>
                <p className="mt-0.5 text-sm text-[#5C6270]">
                  Clean revision bullets ready to paste into your notebook.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyNotes}
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  copied
                    ? 'bg-[#0F766E] text-white'
                    : 'border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>Copy Notes</span>
                  </>
                )}
              </button>
            </div>

            <ul className="mt-5 space-y-3">
              {summaryBullets.map((note, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 text-base leading-relaxed text-[#1C1F26]"
                >
                  <span className="mt-1 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
};
