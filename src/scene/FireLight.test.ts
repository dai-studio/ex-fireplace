import { expect, test } from 'vitest';
import type { FireState } from '../types';
import { createFireLight, flicker } from './FireLight';

const RATE = 240;
const SECONDS = 120;

test.each([1, 2, 3])('flicker stays within 4%% and below 2.5 Hz (seed %d)', (seed) => {
  const values = Array.from({ length: RATE * SECONDS }, (_, i) => flicker(i / RATE, seed));
  expect(Math.min(...values)).toBeGreaterThanOrEqual(0.96);
  expect(Math.max(...values)).toBeLessThanOrEqual(1.04);

  // One cycle has two turning points, so 2.5 Hz allows at most 5 in any one second.
  const turns: number[] = [];
  for (let i = 2; i < values.length; i++) {
    const [a = 0, b = 0, c = 0] = values.slice(i - 2, i + 1);
    if ((b - a) * (c - b) < 0) turns.push(i);
  }
  expect(turns.length).toBeGreaterThan(SECONDS / 2);
  for (const [n, start] of turns.entries()) {
    expect(turns.filter((t, m) => m >= n && t < start + RATE).length).toBeLessThanOrEqual(5);
  }
});

test('brightness follows intensity, and is steady with reduced motion', () => {
  const light = createFireLight(1);
  const brightness = (intensity: number, time: number, reduced: boolean) => {
    const state: FireState = { phase: 'burning', intensity, sleepAt: null };
    light.update(state, time, reduced);
    return light.root.children.map((c) => ('intensity' in c ? Number(c.intensity) : 0));
  };
  const [asleep = 0] = brightness(0.05, 1, true);
  const [low = 0] = brightness(0.6, 1, true);
  const [high = 0] = brightness(1, 1, true);
  expect(asleep).toBeGreaterThan(0);
  expect(low).toBeGreaterThan(asleep * 3);
  expect(high).toBeGreaterThan(low * 1.4);
  expect(brightness(0.8, 1.3, true)).toEqual(brightness(0.8, 7.9, true));
  expect(brightness(0.8, 1.3, false)).not.toEqual(brightness(0.8, 7.9, false));
});
