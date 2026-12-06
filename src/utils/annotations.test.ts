import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clientToSvgCoords,
  pointsToSmoothSvgPath,
  shouldAppendPoint,
} from './annotations';

test('clientToSvgCoords maps viewport pointer coordinates into 1000x600 bounds', () => {
  const rect = { left: 100, top: 50, width: 500, height: 300 };
  assert.deepEqual(clientToSvgCoords(350, 200, rect), { x: 500, y: 300 });
  assert.deepEqual(clientToSvgCoords(0, 0, rect), { x: 0, y: 0 });
  assert.deepEqual(clientToSvgCoords(900, 900, rect), { x: 1000, y: 600 });
});

test('pointsToSmoothSvgPath builds valid SVG path strings for 0, 1, 2, and many points', () => {
  assert.equal(pointsToSmoothSvgPath([]), '');
  assert.ok(pointsToSmoothSvgPath([{ x: 10, y: 20 }]).startsWith('M 10 20 L '));
  assert.equal(
    pointsToSmoothSvgPath([
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ]),
    'M 10 20 L 30 40'
  );
  const smooth = pointsToSmoothSvgPath([
    { x: 10, y: 20 },
    { x: 30, y: 40 },
    { x: 60, y: 30 },
  ]);
  assert.ok(smooth.includes(' Q '));
  assert.ok(smooth.endsWith('L 60 30'));
});

test('shouldAppendPoint filters micro-jitter below threshold', () => {
  assert.equal(shouldAppendPoint(undefined, { x: 10, y: 10 }), true);
  assert.equal(shouldAppendPoint({ x: 10, y: 10 }, { x: 11, y: 11 }), false);
  assert.equal(shouldAppendPoint({ x: 10, y: 10 }, { x: 15, y: 10 }), true);
});
