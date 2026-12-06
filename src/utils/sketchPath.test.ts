import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sketchArrowPaths,
  sketchCirclePath,
  sketchLinePath,
  sketchRectPath,
} from './sketchPath';

test('sketchLinePath is deterministic for identical inputs', () => {
  const a = sketchLinePath(10, 20, 210, 20, 42);
  const b = sketchLinePath(10, 20, 210, 20, 42);
  assert.equal(a.path, b.path);
  assert.equal(a.length, b.length);
  assert.ok(a.length >= 200);
  assert.ok(a.path.includes(' Q '));
});

test('sketchArrowPaths returns valid shaft, head, and midpoint', () => {
  const arrow = sketchArrowPaths(100, 100, 300, 100, 7);
  assert.equal(arrow.midX, 200);
  assert.equal(arrow.midY, 100);
  assert.ok(arrow.shaftLength >= 200);
  assert.ok(arrow.headPath.startsWith('M '));
  assert.ok(arrow.headLength > 10);
});

test('sketchRectPath and sketchCirclePath return closed fill paths and stroke lengths', () => {
  const rect = sketchRectPath(50, 50, 200, 100, 3);
  assert.ok(rect.fillPath.endsWith('Z'));
  assert.ok(rect.length >= 550);

  const circle = sketchCirclePath(400, 300, 50, 9);
  assert.ok(circle.fillPath.endsWith('Z'));
  assert.ok(circle.length >= 300);
});
