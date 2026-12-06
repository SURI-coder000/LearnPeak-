import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  MessageSquare,
  Plus,
} from 'lucide-react';
import { ChatPanel } from './components/ChatPanel';
import { LandingInput } from './components/LandingInput';
import { Quiz } from './components/Quiz';
import { StepPlayer } from './components/StepPlayer';
import { Whiteboard } from './components/Whiteboard';
import { SAMPLE_LESSON, type ExamplePrompt } from './data/examples';
import { useSpeech } from './hooks/useSpeech';
import {
  fetchFollowup,
  fetchLesson,
  TutorApiError,
  type LessonRequestPayload,
} from './services/tutorApi';
import type {
  ChatMessage,
  LessonScript,
  TutorLanguage,
  TutorMode,
  UploadedAttachment,
} from './types/lesson';
import type { AnnotationStroke } from './utils/annotations';
import { STEP_PAUSE_MS } from './utils/voiceConfig';

type ActiveView = 'landing' | 'lesson' | 'quiz';

export default function App() {
  const [view, setView] = useState<ActiveView>('landing');
  const [mode, setMode] = useState<TutorMode>('topic');
  const [language, setLanguage] = useState<TutorLanguage>('English');

  // Active lesson state (kept in memory)
  const [lesson, setLesson] = useState<LessonScript | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);

  // Persisted manual whiteboard annotations (survive AI animations, step jumps & quiz toggle)
  const [annotations, setAnnotations] = useState<AnnotationStroke[]>([]);

  // Follow-up chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [mobilePanel, setMobilePanel] = useState<'board' | 'chat'>('board');

  // Loading & error states (with retry payload memory)
  const [lessonLoading, setLessonLoading] = useState(false);
  const [lessonError, setLessonError] = useState<string | null>(null);
  const lastLessonReqRef = useRef<LessonRequestPayload | null>(null);

  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const lastChatReqRef = useRef<{ message: string; attachments?: UploadedAttachment[] } | null>(null);

  const speech = useSpeech();
  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  // Launch a lesson on the whiteboard
  const activateLesson = useCallback(
    (nextLesson: LessonScript, nextMode: TutorMode, autoPlay = true) => {
      speech.stop();
      setLesson(nextLesson);
      setCurrentStepIndex(0);
      setReplayNonce((n) => n + 1);
      setAnnotations([]);
      setChatMessages([]);
      setChatError(null);
      setLessonError(null);
      setMobilePanel('board');
      setView('lesson');
      setIsPlaying(autoPlay);
      modeRef.current = nextMode;
    },
    [speech]
  );

  // Support ?autostart=1 to jump directly into the interactive sample whiteboard
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      activateLesson(SAMPLE_LESSON, 'topic', false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Playback + Web Speech synchronization loop
  useEffect(() => {
    if (view !== 'lesson' || !lesson || !isPlaying) {
      speech.stop();
      return;
    }

    const step = lesson.steps[currentStepIndex];
    if (!step) {
      setIsPlaying(false);
      return;
    }

    // Calculate how long this step's draw animations take so we don't skip before strokes finish
    const drawFinishMs = Math.max(1200, step.draw.length * 360 + 800);
    const startedAt = Date.now();
    let advanceTimer: number | null = null;
    let cancelled = false;

    speech.speak(step.narration, language, () => {
      if (cancelled) return;
      const elapsed = Date.now() - startedAt;
      // Pause briefly between steps (at least STEP_PAUSE_MS after narration finishes)
      const remaining = Math.max(STEP_PAUSE_MS, drawFinishMs - elapsed + 500);

      advanceTimer = window.setTimeout(() => {
        if (cancelled) return;
        const activeLesson = lessonRef.current;
        if (!activeLesson) return;

        // Pause automatically on homework checkpoints awaiting student attempt
        const currStep = activeLesson.steps[currentStepIndex];
        if (modeRef.current === 'homework' && currStep?.awaitStudentTry) {
          setIsPlaying(false);
          return;
        }

        if (currentStepIndex + 1 < activeLesson.steps.length) {
          setCurrentStepIndex((idx) => idx + 1);
        } else {
          setIsPlaying(false);
        }
      }, remaining);
    });

    return () => {
      cancelled = true;
      if (advanceTimer !== null) {
        window.clearTimeout(advanceTimer);
      }
      speech.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, lesson, currentStepIndex, isPlaying, language, replayNonce, speech.voice]);

  const runLessonRequest = useCallback(
    async (payload: LessonRequestPayload) => {
      lastLessonReqRef.current = payload;
      setLessonLoading(true);
      setLessonError(null);
      try {
        const generated = await fetchLesson(payload);
        activateLesson(generated, payload.mode, true);
      } catch (err) {
        const msg =
          err instanceof TutorApiError
            ? err.message
            : 'Unable to reach the tutor service. Please retry.';
        setLessonError(msg);
      } finally {
        setLessonLoading(false);
      }
    },
    [activateLesson]
  );

  const handleSubmitLesson = (question: string, attachments?: UploadedAttachment[]) => {
    void runLessonRequest({ question, mode, language, attachments });
  };

  const handleSelectExample = (example: ExamplePrompt) => {
    void runLessonRequest({
      question: example.prompt,
      mode,
      language,
    });
  };

  const handleRetryLesson = () => {
    if (lastLessonReqRef.current) {
      void runLessonRequest(lastLessonReqRef.current);
    }
  };

  const handleStartSample = () => {
    setMode('topic');
    setLanguage('English');
    activateLesson(SAMPLE_LESSON, 'topic', true);
  };

  const handleSendFollowup = useCallback(
    async (message: string, attachments?: UploadedAttachment[]) => {
      if (!lesson) return;
      lastChatReqRef.current = { message, attachments };
      setChatError(null);
      setChatLoading(true);
      setIsPlaying(false);
      speech.stop();

      const studentMsg: ChatMessage = {
        id: `student-${Date.now()}`,
        role: 'student',
        text: message,
      };
      setChatMessages((prev) => [...prev, studentMsg]);

      try {
        const result = await fetchFollowup({
          lesson,
          currentStepIndex,
          followUp: message,
          mode,
          language,
          attachments,
        });

        const startIdx = lesson.steps.length;
        const endIdx = startIdx + result.steps.length - 1;
        const mergedLesson: LessonScript = {
          ...lesson,
          steps: [...lesson.steps, ...result.steps],
          quiz: result.quiz && result.quiz.length > 0 ? result.quiz : lesson.quiz,
        };

        setLesson(mergedLesson);
        setChatMessages((prev) => [
          ...prev,
          {
            id: `tutor-${Date.now()}`,
            role: 'tutor',
            text: result.reply,
            addedStepRange: [startIdx, endIdx],
          },
        ]);
        // Auto-jump to the new steps and play them on the same board
        setCurrentStepIndex(startIdx);
        setReplayNonce((n) => n + 1);
        setMobilePanel('board');
        setIsPlaying(true);
      } catch (err) {
        const msg =
          err instanceof TutorApiError
            ? err.message
            : 'Could not load a follow-up explanation. Please retry.';
        setChatError(msg);
      } finally {
        setChatLoading(false);
      }
    },
    [lesson, currentStepIndex, mode, language, speech]
  );

  const handleRetryChat = () => {
    if (lastChatReqRef.current) {
      void handleSendFollowup(
        lastChatReqRef.current.message,
        lastChatReqRef.current.attachments
      );
    }
  };

  const handlePlayPause = () => {
    if (!lesson) return;
    if (isPlaying) {
      setIsPlaying(false);
      speech.stop();
    } else {
      // If paused on final step, replay the final step when hitting Play
      if (currentStepIndex === lesson.steps.length - 1) {
        setReplayNonce((n) => n + 1);
      }
      setIsPlaying(true);
    }
  };

  const handleSelectStep = (idx: number) => {
    if (!lesson) return;
    const bounded = Math.max(0, Math.min(lesson.steps.length - 1, idx));
    speech.stop();
    setCurrentStepIndex(bounded);
    setReplayNonce((n) => n + 1);
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      handleSelectStep(currentStepIndex - 1);
    }
  };

  const handleNext = () => {
    if (lesson && currentStepIndex + 1 < lesson.steps.length) {
      handleSelectStep(currentStepIndex + 1);
    }
  };

  const handleReplayStep = () => {
    speech.stop();
    setReplayNonce((n) => n + 1);
    setIsPlaying(true);
  };

  const handleReturnHome = () => {
    speech.stop();
    setIsPlaying(false);
    setView('landing');
  };

  const handleAddAnnotation = useCallback((stroke: AnnotationStroke) => {
    setAnnotations((prev) => [...prev, stroke]);
  }, []);

  const handleClearAnnotations = useCallback(() => {
    setAnnotations([]);
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1C1F26]">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5E2D9] bg-[#FAF9F6]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={handleReturnHome}
            className="font-display text-xl font-bold tracking-tight text-[#1C1F26] whitespace-nowrap shrink-0 transition-colors hover:text-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1D4ED8]"
          >
            LearnPeak
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-sm font-medium text-[#525866] md:flex"
          >
            {view === 'landing' ? (
              <>
                <a
                  href="#how-it-works"
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1C1F26]"
                >
                  How it works
                </a>
                <a
                  href="#examples"
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1C1F26]"
                >
                  Examples
                </a>
                <button
                  type="button"
                  onClick={handleStartSample}
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1C1F26]"
                >
                  Sample board
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setView('lesson')}
                  className={`whitespace-nowrap shrink-0 transition-colors ${
                    view === 'lesson'
                      ? 'font-semibold text-[#1D4ED8]'
                      : 'hover:text-[#1C1F26]'
                  }`}
                >
                  Whiteboard
                </button>
                {lesson && lesson.quiz.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      speech.stop();
                      setView('quiz');
                    }}
                    className={`whitespace-nowrap shrink-0 transition-colors ${
                      view === 'quiz'
                        ? 'font-semibold text-[#1D4ED8]'
                        : 'hover:text-[#1C1F26]'
                    }`}
                  >
                    Quiz & Notes
                  </button>
                )}
              </>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {view === 'landing' ? (
              <button
                type="button"
                onClick={handleStartSample}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#1E40AF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
              >
                <span>Try Sample</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReturnHome}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DCD8CD] bg-white px-4 py-2 text-sm font-semibold text-[#1C1F26] whitespace-nowrap shrink-0 transition-colors hover:bg-[#F4F2EC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New Lesson</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main>
        {view === 'landing' && (
          <LandingInput
            mode={mode}
            language={language}
            loading={lessonLoading}
            error={lessonError}
            canRetry={Boolean(lastLessonReqRef.current)}
            onModeChange={setMode}
            onLanguageChange={setLanguage}
            onSubmitLesson={handleSubmitLesson}
            onSelectExample={handleSelectExample}
            onRetry={handleRetryLesson}
            onStartSample={handleStartSample}
          />
        )}

        {view === 'lesson' && lesson && (
          <div className="mx-auto w-full max-w-[1380px] px-4 py-5 sm:px-6 lg:px-8">
            {/* Compact Mobile Switcher (Board / Chat / Quiz) */}
            <div className="mb-4 flex items-center justify-between gap-2 lg:hidden">
              <div className="inline-flex rounded-xl bg-[#EFECE4] p-1">
                <button
                  type="button"
                  onClick={() => setMobilePanel('board')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    mobilePanel === 'board'
                      ? 'bg-white text-[#1D4ED8] shadow-xs'
                      : 'text-[#525866]'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Whiteboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePanel('chat')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    mobilePanel === 'chat'
                      ? 'bg-white text-[#1D4ED8] shadow-xs'
                      : 'text-[#525866]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tutor Chat</span>
                </button>
              </div>

              {lesson.quiz.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    speech.stop();
                    setView('quiz');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCD8CD] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1F26] whitespace-nowrap"
                >
                  <ClipboardCheck className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                  <span>Quiz</span>
                </button>
              )}
            </div>

            {/* Clean Metadata Breadcrumb */}
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-medium text-[#5C6270]">
              <span className="capitalize">
                {mode === 'exam' ? 'Exam Prep' : mode === 'homework' ? 'Homework Coach' : 'Topic Lesson'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{language}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{lesson.steps.length} steps</span>
            </div>

            {/* Two-Zone Educational Sandbox Layout */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Primary Visual Stage + Playback Deck */}
              <div
                className={`space-y-4 lg:col-span-8 ${
                  mobilePanel === 'chat' ? 'hidden lg:block' : 'block'
                }`}
              >
                <Whiteboard
                  title={lesson.title}
                  steps={lesson.steps}
                  currentStepIndex={currentStepIndex}
                  replayNonce={replayNonce}
                  annotations={annotations}
                  onAddAnnotation={handleAddAnnotation}
                  onClearAnnotations={handleClearAnnotations}
                />

                <StepPlayer
                  steps={lesson.steps}
                  currentStepIndex={currentStepIndex}
                  isPlaying={isPlaying}
                  isSpeaking={speech.speaking}
                  muted={speech.muted}
                  voice={speech.voice}
                  speed={speech.speed}
                  mode={mode}
                  hasQuiz={lesson.quiz.length > 0}
                  onPlayPause={handlePlayPause}
                  onPrev={handlePrev}
                  onNext={handleNext}
                  onSelectStep={handleSelectStep}
                  onReplayStep={handleReplayStep}
                  onToggleMute={speech.toggleMute}
                  onVoiceChange={speech.setVoice}
                  onSpeedChange={speech.setSpeed}
                  onOpenQuiz={() => {
                    setIsPlaying(false);
                    speech.stop();
                    setView('quiz');
                  }}
                  onRequestNextHint={
                    mode === 'homework'
                      ? () => void handleSendFollowup('Please give me the next hint.')
                      : undefined
                  }
                />
              </div>

              {/* Follow-Up Chat Sidebar */}
              <div
                className={`lg:col-span-4 ${
                  mobilePanel === 'board' ? 'hidden lg:block' : 'block'
                }`}
              >
                <div className="lg:sticky lg:top-20">
                  <ChatPanel
                    messages={chatMessages}
                    mode={mode}
                    loading={chatLoading}
                    error={chatError}
                    canRetry={Boolean(lastChatReqRef.current)}
                    onSendMessage={handleSendFollowup}
                    onRetry={handleRetryChat}
                    onJumpToStep={(idx) => {
                      handleSelectStep(idx);
                      setMobilePanel('board');
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {view === 'quiz' && lesson && (
          <Quiz
            lesson={lesson}
            onBackToBoard={() => setView('lesson')}
            onNewLesson={handleReturnHome}
          />
        )}
      </main>
    </div>
  );
}
