import { expect, test } from 'vitest';
import { smoothNoise } from './noise';

const sample = (start: number, seed: number) =>
  Array.from({ length: 20_000 }, (_, i) => smoothNoise(start + i * 0.01, seed));

test('repeats for the same seed and differs between seeds', () => {
  expect(sample(0, 3)).toEqual(sample(0, 3));
  expect(sample(0, 3)).not.toEqual(sample(0, 4));
});

// Zero, a negative range, and a position as large as epoch time in milliseconds.
test.each([0, -100, 1.8e12])('stays in range, varies and has no jumps from %d', (start) => {
  const values = sample(start, 3);
  expect(Math.min(...values)).toBeGreaterThanOrEqual(-1);
  expect(Math.max(...values)).toBeLessThanOrEqual(1);
  expect(Math.min(...values)).toBeLessThan(-0.8);
  expect(Math.max(...values)).toBeGreaterThan(0.8);
  // Steepest possible smoothstep slope is 1.5 across a range of 2, so 0.03 per 0.01 step.
  for (let i = 1; i < values.length; i++) {
    expect(Math.abs((values[i] ?? 0) - (values[i - 1] ?? 0))).toBeLessThan(0.032);
  }
});
