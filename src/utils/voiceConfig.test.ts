import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_BASE_RATE,
  GEMINI_VOICES,
  PLAYBACK_SPEEDS,
  resolveFallbackRate,
  selectPreferredWebVoice,
} from './voiceConfig';

test('default voice list and speed controls match specification', () => {
  assert.deepEqual(
    GEMINI_VOICES.map((v) => v.name),
    ['Sulafat', 'Achird', 'Charon', 'Vindemiatrix']
  );
  assert.deepEqual([...PLAYBACK_SPEEDS], [0.75, 1, 1.25]);
  assert.equal(FALLBACK_BASE_RATE, 0.9);
});

test('resolveFallbackRate scales 0.9 base rate cleanly', () => {
  assert.equal(resolveFallbackRate(1), 0.9);
  assert.equal(resolveFallbackRate(0.75), 0.68);
  assert.equal(resolveFallbackRate(1.25), 1.13);
});

test('selectPreferredWebVoice prefers en-IN for English fallback', () => {
  const voices = [
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Rishi', lang: 'en-IN' },
    { name: 'Lekha', lang: 'hi-IN' },
    { name: 'Monica', lang: 'es-ES' },
  ];
  assert.equal(selectPreferredWebVoice(voices, 'English')?.name, 'Rishi');
  assert.equal(selectPreferredWebVoice(voices, 'Hindi')?.name, 'Lekha');
  assert.equal(selectPreferredWebVoice(voices, 'Spanish')?.name, 'Monica');
});
