import { expect, test } from 'vitest';
import { createFrameLimiter } from './frameLimiter';

function drawn(displayHz: number, cap: number, seconds = 10) {
  const shouldDraw = createFrameLimiter(cap);
  let count = 0;
  for (let i = 0; i < displayHz * seconds; i++) {
    const jitter = (i % 3) * 0.2;
    if (shouldDraw(1000 + (i * 1000) / displayHz + jitter)) count++;
  }
  return count / seconds;
}

test.each([
  [60, 60, 60],
  [120, 60, 60],
  [144, 60, 60],
  [240, 60, 60],
  [60, 30, 30],
  [50, 60, 50],
])('a %d Hz display capped at %d fps draws %d fps', (hz, cap, expected) => {
  expect(drawn(hz, cap)).toBeLessThanOrEqual(expected + 0.2);
  expect(drawn(hz, cap)).toBeGreaterThan(expected * 0.95);
});

test('does not rush to catch up after a pause', () => {
  const shouldDraw = createFrameLimiter(60);
  shouldDraw(0);
  expect(shouldDraw(5000)).toBe(true);
  expect(shouldDraw(5008)).toBe(false);
});
