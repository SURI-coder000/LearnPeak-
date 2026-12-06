import { LANGUAGE_BCP47, type TutorLanguage } from '../types/lesson';

export type GeminiVoiceName = 'Sulafat' | 'Achird' | 'Charon' | 'Vindemiatrix';

export const GEMINI_VOICES: ReadonlyArray<{
  name: GeminiVoiceName;
  note: string;
}> = [
  { name: 'Sulafat', note: 'Warm & friendly' },
  { name: 'Achird', note: 'Clear & steady' },
  { name: 'Charon', note: 'Calm & deep' },
  { name: 'Vindemiatrix', note: 'Gentle & bright' },
] as const;

export const VALID_GEMINI_VOICE_NAMES = new Set<GeminiVoiceName>(
  GEMINI_VOICES.map((v) => v.name)
);

export type PlaybackSpeed = 0.75 | 1 | 1.25;

export const PLAYBACK_SPEEDS: readonly PlaybackSpeed[] = [0.75, 1, 1.25] as const;

export const FALLBACK_BASE_RATE = 0.9;
export const STEP_PAUSE_MS = 1050;

export interface VoiceLike {
  name: string;
  lang: string;
}

/**
 * Computes Web Speech fallback utterance rate using calm 0.9 base rate scaled by speed selector.
 */
export function resolveFallbackRate(speed: PlaybackSpeed): number {
  const scaled = FALLBACK_BASE_RATE * speed;
  return Math.round(Math.max(0.5, Math.min(1.8, scaled)) * 100) / 100;
}

/**
 * Selects the best available browser SpeechSynthesis voice for fallback.
 * For English, explicitly prefers an en-IN voice per LearnPeak specification.
 */
export function selectPreferredWebVoice<T extends VoiceLike>(
  voices: readonly T[],
  language: TutorLanguage
): T | undefined {
  if (voices.length === 0) return undefined;

  if (language === 'English') {
    const enIn = voices.find((v) => v.lang.toLowerCase() === 'en-in');
    if (enIn) return enIn;
    const enInLoose = voices.find((v) =>
      v.lang.toLowerCase().replace('_', '-').startsWith('en-in')
    );
    if (enInLoose) return enInLoose;
    const enAny = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    return enAny;
  }

  const target = (LANGUAGE_BCP47[language] || 'en-IN').toLowerCase();
  const exact = voices.find((v) => v.lang.toLowerCase().replace('_', '-') === target);
  if (exact) return exact;

  const prefix = target.slice(0, 2);
  const byPrefix = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (byPrefix) return byPrefix;

  // Ultimate fallback: en-IN if available
  return voices.find((v) => v.lang.toLowerCase().replace('_', '-') === 'en-in');
}
