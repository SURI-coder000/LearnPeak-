import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchSpeechAudio } from '../services/tutorApi';
import { LANGUAGE_BCP47, type TutorLanguage } from '../types/lesson';
import {
  resolveFallbackRate,
  selectPreferredWebVoice,
  type GeminiVoiceName,
  type PlaybackSpeed,
} from '../utils/voiceConfig';

export interface UseSpeechResult {
  voice: GeminiVoiceName;
  speed: PlaybackSpeed;
  muted: boolean;
  speaking: boolean;
  setVoice: (voice: GeminiVoiceName) => void;
  setSpeed: (speed: PlaybackSpeed) => void;
  toggleMute: () => void;
  speak: (text: string, language: TutorLanguage, onDone?: () => void) => void;
  stop: () => void;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const safeMime = /^audio\/[a-z0-9.+-]+$/i.test(mimeType) ? mimeType : 'audio/wav';
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: safeMime });
  return URL.createObjectURL(blob);
}

export function useSpeech(): UseSpeechResult {
  const webSpeechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [voice, setVoiceState] = useState<GeminiVoiceName>('Sulafat');
  const [speed, setSpeedState] = useState<PlaybackSpeed>(1);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const voiceRef = useRef<GeminiVoiceName>(voice);
  voiceRef.current = voice;
  const speedRef = useRef<PlaybackSpeed>(speed);
  speedRef.current = speed;
  const mutedRef = useRef<boolean>(muted);
  mutedRef.current = muted;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);
  const speakSessionRef = useRef(0);
  const audioCacheRef = useRef<Map<string, string>>(new Map());

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    speakSessionRef.current += 1;
    clearFallbackTimer();

    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onplay = null;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }

    if (webSpeechSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel error
      }
    }

    setSpeaking(false);
  }, [clearFallbackTimer, webSpeechSupported]);

  const setVoice = useCallback((nextVoice: GeminiVoiceName) => {
    voiceRef.current = nextVoice;
    setVoiceState(nextVoice);
  }, []);

  const setSpeed = useCallback((nextSpeed: PlaybackSpeed) => {
    speedRef.current = nextSpeed;
    setSpeedState(nextSpeed);
    // Apply speed immediately to active Gemini TTS audio playback
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next) {
        if (audioRef.current) {
          audioRef.current.muted = true;
        }
        if (webSpeechSupported) {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore
          }
        }
        setSpeaking(false);
      } else if (audioRef.current) {
        audioRef.current.muted = false;
        setSpeaking(!audioRef.current.paused);
      }
      return next;
    });
  }, [webSpeechSupported]);

  const speakWithWebFallback = useCallback(
    (
      text: string,
      language: TutorLanguage,
      sessionId: number,
      readMs: number,
      onDone?: () => void
    ) => {
      if (speakSessionRef.current !== sessionId) return;

      const scheduleTimer = (ms: number) => {
        clearFallbackTimer();
        fallbackTimerRef.current = window.setTimeout(() => {
          if (speakSessionRef.current === sessionId) {
            setSpeaking(false);
            onDone?.();
          }
        }, ms);
      };

      if (!webSpeechSupported || mutedRef.current || !text.trim()) {
        scheduleTimer(readMs);
        return;
      }

      try {
        const utterance = new SpeechSynthesisUtterance(text);
        const voices = window.speechSynthesis.getVoices();
        const preferred = selectPreferredWebVoice(voices, language);
        if (preferred) {
          utterance.voice = preferred;
          utterance.lang = preferred.lang;
        } else {
          utterance.lang = language === 'English' ? 'en-IN' : LANGUAGE_BCP47[language] || 'en-IN';
        }
        // Calm, slightly slower than normal base rate (0.9) scaled by user's speed choice
        utterance.rate = resolveFallbackRate(speedRef.current);
        utterance.pitch = 1.0;

        let settled = false;
        const finish = () => {
          if (settled || speakSessionRef.current !== sessionId) return;
          settled = true;
          clearFallbackTimer();
          setSpeaking(false);
          onDone?.();
        };

        utterance.onstart = () => {
          if (speakSessionRef.current === sessionId) {
            setSpeaking(true);
          }
        };
        utterance.onend = finish;
        utterance.onerror = finish;

        // Headless safety timer in case speechSynthesis onend never fires
        scheduleTimer(readMs + 2600);
        window.speechSynthesis.speak(utterance);
      } catch {
        scheduleTimer(readMs);
      }
    },
    [clearFallbackTimer, webSpeechSupported]
  );

  const speak = useCallback(
    (text: string, language: TutorLanguage, onDone?: () => void) => {
      stop();
      const sessionId = speakSessionRef.current;
      const trimmed = text.trim();

      const words = trimmed.split(/\s+/).filter(Boolean).length;
      const baseReadMs = Math.max(3400, Math.min(9500, words * 300 + 1600));
      const readMs = Math.round(baseReadMs / speedRef.current);

      if (!trimmed || mutedRef.current) {
        fallbackTimerRef.current = window.setTimeout(() => {
          if (speakSessionRef.current === sessionId) {
            setSpeaking(false);
            onDone?.();
          }
        }, readMs);
        return;
      }

      const activeVoice = voiceRef.current;
      const cacheKey = `${activeVoice}::${language}::${trimmed}`;

      const playWavUrl = async (url: string) => {
        if (speakSessionRef.current !== sessionId) return;
        const audio = new Audio(url);
        audio.playbackRate = speedRef.current;
        audio.muted = mutedRef.current;
        audioRef.current = audio;

        let settled = false;
        const finish = () => {
          if (settled || speakSessionRef.current !== sessionId) return;
          settled = true;
          clearFallbackTimer();
          setSpeaking(false);
          onDone?.();
        };

        audio.onplay = () => {
          if (speakSessionRef.current === sessionId && !mutedRef.current) {
            setSpeaking(true);
          }
        };
        audio.onended = finish;
        audio.onerror = () => {
          if (speakSessionRef.current !== sessionId) return;
          audioRef.current = null;
          speakWithWebFallback(trimmed, language, sessionId, readMs, onDone);
        };

        try {
          await audio.play();
        } catch {
          // Browser autoplay block or decode failure -> gracefully fall back to Web Speech API
          if (speakSessionRef.current === sessionId) {
            audioRef.current = null;
            speakWithWebFallback(trimmed, language, sessionId, readMs, onDone);
          }
        }
      };

      const cachedUrl = audioCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        void playWavUrl(cachedUrl);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      fetchSpeechAudio({
        text: trimmed,
        voiceName: activeVoice,
        language,
        signal: controller.signal,
      })
        .then(({ base64Audio, mimeType }) => {
          if (speakSessionRef.current !== sessionId) return;
          const url = base64ToBlobUrl(base64Audio, mimeType);
          audioCacheRef.current.set(cacheKey, url);
          void playWavUrl(url);
        })
        .catch((err) => {
          if (controller.signal.aborted || speakSessionRef.current !== sessionId) return;
          void err;
          // Automatic fallback to browser Web Speech API (prefers en-IN, rate 0.9)
          speakWithWebFallback(trimmed, language, sessionId, readMs, onDone);
        });
    },
    [clearFallbackTimer, speakWithWebFallback, stop]
  );

  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      stop();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, [stop]);

  return {
    voice,
    speed,
    muted,
    speaking,
    setVoice,
    setSpeed,
    toggleMute,
    speak,
    stop,
  };
}
