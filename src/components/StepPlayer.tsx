import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { LessonStep, TutorMode } from '../types/lesson';
import {
  GEMINI_VOICES,
  PLAYBACK_SPEEDS,
  type GeminiVoiceName,
  type PlaybackSpeed,
} from '../utils/voiceConfig';

interface StepPlayerProps {
  steps: LessonStep[];
  currentStepIndex: number;
  isPlaying: boolean;
  isSpeaking: boolean;
  muted: boolean;
  voice: GeminiVoiceName;
  speed: PlaybackSpeed;
  mode: TutorMode;
  hasQuiz: boolean;
  onPlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelectStep: (index: number) => void;
  onReplayStep: () => void;
  onToggleMute: () => void;
  onVoiceChange: (voice: GeminiVoiceName) => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  onOpenQuiz: () => void;
  onRequestNextHint?: () => void;
}

export const StepPlayer: React.FC<StepPlayerProps> = ({
  steps,
  currentStepIndex,
  isPlaying,
  isSpeaking,
  muted,
  voice,
  speed,
  mode,
  hasQuiz,
  onPlayPause,
  onPrev,
  onNext,
  onSelectStep,
  onReplayStep,
  onToggleMute,
  onVoiceChange,
  onSpeedChange,
  onOpenQuiz,
  onRequestNextHint,
}) => {
  const currentStep = steps[currentStepIndex];
  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex === steps.length - 1;
  const progressPercent =
    steps.length > 0 ? Math.round(((currentStepIndex + 1) / steps.length) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Highlighted Current Step Narration + Controls Card */}
      <div className="rounded-2xl border border-[#E5E2D9] bg-white p-4 shadow-xs sm:p-5">
        {/* Progress Bar */}
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#5C6270]">
            <span className="font-mono tabular-nums">
              Step {currentStepIndex + 1} of {steps.length}
              {isSpeaking && !muted ? ' · Reading aloud' : isPlaying ? ' · Playing' : ' · Paused'}
            </span>
            <span className="font-mono tabular-nums">{progressPercent}%</span>
          </div>
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, steps.length)}, minmax(0, 1fr))` }}
            role="group"
            aria-label="Lesson progress steps"
          >
            {steps.map((_, idx) => {
              const isReached = idx <= currentStepIndex;
              const isCurrent = idx === currentStepIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectStep(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`h-2.5 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                    isCurrent
                      ? 'bg-[#1D4ED8]'
                      : isReached
                      ? 'bg-[#93C5FD] hover:bg-[#60A5FA]'
                      : 'bg-[#E5E2D9] hover:bg-[#D1CEC4]'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Active Step Narration Text */}
        <div
          aria-live="polite"
          className="rounded-xl border border-[#DBEAFE] bg-[#F8FAFF] p-4"
        >
          <p className="text-base leading-relaxed font-medium text-[#1C1F26] sm:text-[17px]">
            {currentStep?.narration}
          </p>

          {/* Homework Mode "Your Turn to Try" Checkpoint */}
          {mode === 'homework' && (currentStep?.awaitStudentTry || isLast) && (
            <div className="mt-3 flex flex-col gap-2 border-t border-[#DBEAFE] pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-[#1E40AF]">
                {currentStep?.hintPrompt ||
                  'Try this step in the Tutor Chat panel — or ask for the next hint when ready.'}
              </p>
              {onRequestNextHint && (
                <button
                  type="button"
                  onClick={onRequestNextHint}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[#BFDBFE] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1D4ED8] whitespace-nowrap shrink-0 hover:bg-[#EFF6FF]"
                >
                  Need next hint
                </button>
              )}
            </div>
          )}
        </div>

        {/* Playback Controls Row */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onPrev}
              disabled={isFirst}
              aria-label="Previous step"
              className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[#DCD8CD] bg-white px-2.5 py-2 text-sm font-medium text-[#1C1F26] whitespace-nowrap shrink-0 transition-colors hover:bg-[#FAF9F6] disabled:opacity-40 sm:gap-1.5 sm:px-3.5"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Prev</span>
            </button>

            <button
              type="button"
              onClick={onPlayPause}
              aria-label={isPlaying ? 'Pause lesson' : 'Play lesson'}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#1E40AF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] sm:gap-2 sm:px-5"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={isLast}
              aria-label="Next step"
              className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[#DCD8CD] bg-white px-2.5 py-2 text-sm font-medium text-[#1C1F26] whitespace-nowrap shrink-0 transition-colors hover:bg-[#FAF9F6] disabled:opacity-40 sm:gap-1.5 sm:px-3.5"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onReplayStep}
              aria-label="Replay current step"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCD8CD] bg-white px-2.5 py-2 text-sm font-medium text-[#525866] whitespace-nowrap shrink-0 transition-colors hover:bg-[#FAF9F6] hover:text-[#1C1F26] sm:px-3"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Replay</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasQuiz && (
              <button
                type="button"
                onClick={onOpenQuiz}
                className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isLast
                    ? 'bg-[#0F766E] text-white hover:bg-[#115E59]'
                    : 'border border-[#DCD8CD] bg-white text-[#1C1F26] hover:bg-[#FAF9F6]'
                }`}
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                <span>Take Quiz</span>
              </button>
            )}
          </div>
        </div>

        {/* Voice & Speed Controls Row */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE4] pt-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute voice narration' : 'Mute voice narration'}
              aria-pressed={muted}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                muted
                  ? 'border-[#DCD8CD] bg-[#F4F2EC] text-[#525866]'
                  : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
              }`}
            >
              {muted ? (
                <>
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  <span>Voice On</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="tutor-voice-select"
                className="text-xs font-medium text-[#5C6270] whitespace-nowrap"
              >
                Voice
              </label>
              <select
                id="tutor-voice-select"
                aria-label="Tutor voice"
                value={voice}
                onChange={(e) => onVoiceChange(e.target.value as GeminiVoiceName)}
                className="min-h-[38px] rounded-xl border border-[#DCD8CD] bg-[#FAF9F6] px-2.5 py-1 text-xs font-semibold text-[#1C1F26] transition-colors hover:border-[#B8B3A6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
              >
                {GEMINI_VOICES.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} — {v.note}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Playback Speed Segmented Control */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-[#5C6270]">Speed</span>
            <div
              className="inline-flex rounded-xl bg-[#F4F2EC] p-0.5"
              role="group"
              aria-label="Narration speed"
            >
              {PLAYBACK_SPEEDS.map((spd) => {
                const active = speed === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onSpeedChange(spd)}
                    aria-pressed={active}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                      active
                        ? 'bg-white text-[#1D4ED8] shadow-xs'
                        : 'text-[#525866] hover:text-[#1C1F26]'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Step-by-Step Outline (Highlights Active Step) */}
      <div className="rounded-2xl border border-[#E5E2D9] bg-white p-4 sm:p-5">
        <h3 className="mb-3 font-display text-sm font-semibold text-[#525866]">
          Lesson Walkthrough
        </h3>
        <ol className="space-y-2">
          {steps.map((step, idx) => {
            const active = idx === currentStepIndex;
            return (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => onSelectStep(idx)}
                  aria-current={active ? 'step' : undefined}
                  className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#1C1F26]'
                      : 'border-transparent bg-transparent text-[#525866] hover:bg-[#FAF9F6] hover:text-[#1C1F26]'
                  }`}
                >
                  <span
                    className={`mt-0.5 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      active ? 'text-[#1D4ED8]' : 'text-[#888E9B]'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span className={`text-sm leading-relaxed ${active ? 'font-medium' : ''}`}>
                    {step.narration}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};
