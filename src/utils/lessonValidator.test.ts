import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCopyableNotes,
  sanitizeFollowup,
  sanitizeLesson,
} from './lessonValidator';
import { SAMPLE_LESSON } from '../data/examples';

test('sanitizeLesson accepts the built-in SAMPLE_LESSON', () => {
  const result = sanitizeLesson(JSON.stringify(SAMPLE_LESSON));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.lesson.title, SAMPLE_LESSON.title);
    assert.equal(result.lesson.steps.length, SAMPLE_LESSON.steps.length);
    assert.equal(result.lesson.quiz.length, 3);
  }
});

test('sanitizeLesson repairs missing coordinates, converts numeric strings, clamps bounds, and drops empty text', () => {
  const messyLesson = {
    title: 'Messy Gemini Output',
    steps: [
      {
        narration: 'Here is a messy step.',
        draw: [
          // Empty content -> dropped instead of throwing
          { type: 'text', x: 50, y: 50, content: '   ' },
          // Missing x and y -> auto-laid out cleanly
          { type: 'text', content: 'First visible heading', size: '28' },
          // Numeric strings + out-of-bounds coordinates -> coerced and clamped
          { type: 'text', x: '1500', y: '-50', content: 'Clamped note', size: '18' },
          // Missing x2/y2 on arrow -> repaired cleanly
          { type: 'arrow', x1: '100', y1: '200', label: 'flows right' },
          // Invalid graph expression -> dropped without crashing lesson
          { type: 'graph', expression: 'x +++ /', xRange: [-5, 5], yRange: [-5, 5] },
          // Valid graph with numeric string ranges -> preserved
          { type: 'graph', expression: 'x^2', xRange: ['-4', '4'], yRange: ['0', '16'] },
        ],
      },
    ],
    quiz: [
      {
        question: '2 + 2?',
        options: ['3', '4'],
        answerIndex: '1',
        explanation: 'Basic addition.',
      },
    ],
  };

  const res = sanitizeLesson(messyLesson);
  assert.equal(res.ok, true);
  if (res.ok) {
    const draw = res.lesson.steps[0].draw;
    // 6 raw commands - 1 empty text - 1 invalid graph = 4 clean commands
    assert.equal(draw.length, 4);

    assert.equal(draw[0].type, 'text');
    if (draw[0].type === 'text') {
      assert.equal(draw[0].content, 'First visible heading');
      assert.equal(draw[0].size, 28);
      assert.ok(draw[0].x >= 24 && draw[0].x <= 960);
      assert.ok(draw[0].y >= 28 && draw[0].y <= 580);
    }

    assert.equal(draw[1].type, 'text');
    if (draw[1].type === 'text') {
      assert.equal(draw[1].x, 960);
      assert.equal(draw[1].y, 28);
    }

    assert.equal(draw[2].type, 'arrow');
    if (draw[2].type === 'arrow') {
      assert.equal(draw[2].x1, 100);
      assert.equal(draw[2].y1, 200);
      assert.ok(draw[2].x2 > 100);
    }

    assert.equal(draw[3].type, 'graph');
    if (draw[3].type === 'graph') {
      assert.deepEqual(draw[3].xRange, [-4, 4]);
      assert.deepEqual(draw[3].yRange, [0, 16]);
    }

    assert.equal(res.lesson.quiz[0].answerIndex, 1);
  }
});

test('sanitizeLesson only fails when JSON is invalid or there are zero usable steps', () => {
  assert.equal(sanitizeLesson('{not valid json').ok, false);
  assert.equal(sanitizeLesson({ title: 'Empty', steps: [], quiz: [] }).ok, false);
  assert.equal(
    sanitizeLesson({ title: 'Unusable', steps: [{ narration: '', draw: [] }], quiz: [] }).ok,
    false
  );
});

test('sanitizeFollowup parses and repairs valid follow-up steps', () => {
  const res = sanitizeFollowup({
    reply: 'Here is another way to view it.',
    steps: [
      {
        narration: 'Think of the slope as rise over run.',
        draw: [{ type: 'text', content: 'Slope = rise / run', size: '24' }],
      },
    ],
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.steps.length, 1);
    assert.equal(res.reply, 'Here is another way to view it.');
  }
});

test('buildCopyableNotes outputs readable title, takeaways, and quiz answers', () => {
  const notes = buildCopyableNotes(SAMPLE_LESSON);
  assert.ok(notes.includes(SAMPLE_LESSON.title));
  assert.ok(notes.includes('Key Takeaways:'));
  assert.ok(notes.includes('Quick Self-Check Answers:'));
});
