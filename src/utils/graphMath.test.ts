import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGraphData,
  isSafeMathExpressionAst,
  normalizeMathExpression,
  validateMathExpression,
} from './graphMath';

test('normalizeMathExpression strips y= and unicode operators', () => {
  assert.equal(normalizeMathExpression('y = x² − 4'), 'x^2 - 4');
  assert.equal(normalizeMathExpression('f(x) = 2×x + 1'), '2*x + 1');
});

test('validateMathExpression accepts valid mathjs expressions and rejects invalid ones', () => {
  assert.equal(validateMathExpression('x^2'), true);
  assert.equal(validateMathExpression('sin(x) * 2'), true);
  assert.equal(validateMathExpression('1 / x'), true);
  assert.equal(validateMathExpression(''), false);
  assert.equal(validateMathExpression('2 + * 3'), false);
  assert.equal(validateMathExpression('not_a_real_var_xyz'), false);
});

test('isSafeMathExpressionAst blocks unsafe functions, matrix DoS, assignments, and prototype chains', () => {
  assert.equal(isSafeMathExpressionAst('x^2 + sin(pi * x)'), true);
  assert.equal(isSafeMathExpressionAst('ones(10000, 10000)'), false);
  assert.equal(isSafeMathExpressionAst('range(1, 10000000)'), false);
  assert.equal(isSafeMathExpressionAst('import({ evil: 1 })'), false);
  assert.equal(isSafeMathExpressionAst('evaluate("2+2")'), false);
  assert.equal(isSafeMathExpressionAst('x.constructor'), false);
  assert.equal(isSafeMathExpressionAst('a = 5; x + a'), false);
  assert.equal(isSafeMathExpressionAst('f(x) = x + 1'), false);
  assert.equal(validateMathExpression('ones(5000, 5000)'), false);
});

test('computeGraphData evaluates x^2 accurately within bounds', () => {
  const result = computeGraphData('x^2', [-5, 5], [-5, 25], {
    x: 100,
    y: 100,
    width: 400,
    height: 300,
  });

  assert.equal(result.curveSegments.length, 1);
  assert.ok(result.curveSegments[0].startsWith('M '));
  assert.ok(result.totalCurveLength > 300);
  // x=0 is halfway between -5 and 5 -> 100 + 200 = 300
  assert.equal(result.axisX, 300);
  // y=0 is 5/30 up from bottom -> 100 + (25/30)*300 = 350
  assert.equal(result.axisY, 350);
  assert.ok(result.xTicks.length >= 3);
  assert.ok(result.yTicks.length >= 3);
});

test('computeGraphData splits discontinuous curve 1/x into two segments', () => {
  const result = computeGraphData('1 / x', [-5, 5], [-5, 5], {
    x: 100,
    y: 100,
    width: 400,
    height: 300,
  });
  assert.equal(result.curveSegments.length, 2);
});

test('computeGraphData refuses unsafe expressions safely without throwing', () => {
  const result = computeGraphData('ones(5000, 5000)', [-5, 5], [-5, 5]);
  assert.equal(result.curveSegments.length, 0);
});
