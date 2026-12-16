import { expect, test } from 'vitest';
import { lerpAngle } from '../src/interp';

test('interpola no sentido mais curto', () => {
  expect(lerpAngle(10, 13, 0.5)).toBeCloseTo(11.5);
  expect(lerpAngle(13, 10, 0.5)).toBeCloseTo(11.5);
});
test('atravessa 0°/360° sem dar a volta', () => {
  expect(lerpAngle(359, 1, 0.5)).toBeCloseTo(0);
  expect(lerpAngle(1, 359, 0.25)).toBeCloseTo(0.5);
});
test('alpha 0 e 1 devolvem os extremos normalizados', () => {
  expect(lerpAngle(350, 2, 0)).toBeCloseTo(350);
  expect(lerpAngle(350, 2, 1)).toBeCloseTo(2);
});
