import { expect, test } from 'vitest';
import { createRandom } from '../core/random';
import { type Crackle, createCracklePlan } from './crackles';
import { CEILING, limiterCurve } from './fireSound';

const SECONDS = 4000;

function plan(intensity: number, seed = 1): Crackle[] {
  const next = createCracklePlan(createRandom(seed));
  const all: Crackle[] = [];
  for (let t = 0; t < SECONDS; t++) all.push(...next(t, t + 1, intensity));
  return all;
}

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

test.each([
  [1, 3],
  [0, 0.5],
])('at intensity %d there are about %d crackles per second', (intensity, rate) => {
  const perSecond = plan(intensity).length / SECONDS;
  expect(perSecond).toBeGreaterThan(rate * 0.9);
  expect(perSecond).toBeLessThan(rate * 1.1);
});

test('crackles are short, in order and irregular', () => {
  const all = plan(1);
  const gaps = all.slice(1).map((c, i) => c.time - (all[i]?.time ?? 0));
  expect(Math.min(...gaps)).toBeGreaterThan(0);
  const mean = average(gaps);
  expect(Math.sqrt(average(gaps.map((g) => (g - mean) ** 2)))).toBeGreaterThan(mean * 0.8);
  for (const { duration } of all) {
    expect(duration).toBeGreaterThanOrEqual(0.005);
    expect(duration).toBeLessThanOrEqual(0.04);
  }
});

test('about 1 in 25 is a deeper pop, at most 6 dB above the average', () => {
  const all = plan(1);
  const pops = all.filter((c) => c.pop);
  const others = all.filter((c) => !c.pop);
  expect(pops.length / all.length).toBeGreaterThan(0.03);
  expect(pops.length / all.length).toBeLessThan(0.05);
  const loudest = Math.max(...pops.map((c) => c.level));
  expect(loudest).toBeLessThanOrEqual(2 * average(others.map((c) => c.level)) * 1.03);
  expect(Math.max(...pops.map((c) => c.pitch))).toBeLessThan(
    Math.min(...others.map((c) => c.pitch)),
  );
});

test('does not make up for lost time after a gap', () => {
  const next = createCracklePlan(createRandom(1));
  next(0, 3, 1);
  const later = next(1000, 1003, 1);
  expect(later.length).toBeLessThan(30);
  expect(later.every((c) => c.time >= 1000)).toBe(true);
});

test('the limiter leaves quiet sound alone and never exceeds -3 dBFS', () => {
  const curve = limiterCurve();
  expect(CEILING).toBeLessThanOrEqual(10 ** (-3 / 20));
  expect(Math.max(...curve.map(Math.abs))).toBeLessThanOrEqual(CEILING + 1e-6);
  const input = (i: number) => (i / (curve.length - 1)) * 2 - 1;
  curve.forEach((y, i) => {
    if (Math.abs(input(i)) < 0.45) expect(y).toBeCloseTo(input(i), 5);
    if (i > 0) expect(y).toBeGreaterThanOrEqual(curve[i - 1] ?? 0);
  });
});
