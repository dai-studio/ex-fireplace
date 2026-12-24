import { expect, test } from 'vitest';
import { createRandom } from './random';

const take = (seed: number, count: number) => {
  const next = createRandom(seed);
  return Array.from({ length: count }, next);
};

test('the same seed gives the same sequence', () => {
  expect(take(7, 100)).toEqual(take(7, 100));
});

test('different seeds give different sequences', () => {
  expect(take(7, 10)).not.toEqual(take(8, 10));
});

test('values are in [0, 1) and evenly spread', () => {
  const values = take(1, 10_000);
  expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...values)).toBeLessThan(1);
  expect(values.reduce((sum, v) => sum + v, 0) / values.length).toBeCloseTo(0.5, 1);
});
