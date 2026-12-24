import { expect, test } from 'vitest';
import { createFireSimulation, type FireSimulation } from './FireSimulation';

const START = Date.UTC(2026, 11, 24, 20);
const STEP_MS = 50;
const MINUTE = 60_000;

/** Advances in small steps and returns the new time and the intensity range seen. */
function run(sim: FireSimulation, from: number, ms: number) {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  const end = from + ms;
  for (let now = from; now <= end; now += STEP_MS) {
    sim.update(now, STEP_MS / 1000);
    min = Math.min(min, sim.state.intensity);
    max = Math.max(max, sim.state.intensity);
  }
  return { now: end, min, max };
}

test.each([1, 2, 3])('burns between 0.6 and 1 for an hour, and varies (seed %d)', (seed) => {
  const { min, max } = run(createFireSimulation(seed), START, 60 * MINUTE);
  expect(min).toBeGreaterThanOrEqual(0.6);
  expect(max).toBeLessThanOrEqual(1);
  expect(max - min).toBeGreaterThan(0.15);
});

test('a 15 minute jump ends up where small steps do', () => {
  const stepped = createFireSimulation(5);
  const jumped = createFireSimulation(5);
  const before = run(stepped, START, MINUTE).now;
  run(jumped, START, MINUTE);

  run(stepped, before, 15 * MINUTE + 30_000);
  run(jumped, before + 15 * MINUTE, 30_000);
  expect(Math.abs(stepped.state.intensity - jumped.state.intensity)).toBeLessThan(0.001);
});

test('never changes abruptly, even across a jump', () => {
  const sim = createFireSimulation(5);
  const { now } = run(sim, START, MINUTE);
  const before = sim.state.intensity;
  sim.update(now + 60 * MINUTE, 0.1);
  expect(Math.abs(sim.state.intensity - before)).toBeLessThan(0.02);
});

test('dims over the last minute, then sleeps', () => {
  const sim = createFireSimulation(1);
  sim.setSleepAt(START + 15 * MINUTE);

  let { now, min } = run(sim, START, 14 * MINUTE - STEP_MS);
  expect(sim.state.phase).toBe('burning');
  expect(min).toBeGreaterThanOrEqual(0.6);

  ({ now } = run(sim, now, 30_000));
  expect(sim.state.phase).toBe('dimming');
  expect(sim.state.intensity).toBeLessThan(0.75);

  run(sim, now, 60_000 + STEP_MS);
  expect(sim.state.phase).toBe('asleep');
  expect(sim.state.intensity).toBeGreaterThanOrEqual(0.05);
  expect(sim.state.intensity).toBeLessThanOrEqual(0.07);
});

test.each([
  ['Off', null],
  ['a new duration', START + 60 * MINUTE],
])('choosing %s wakes a sleeping fire', (_, choice) => {
  const sim = createFireSimulation(1);
  sim.setSleepAt(START + MINUTE);
  const { now } = run(sim, START, 3 * MINUTE);
  expect(sim.state.phase).toBe('asleep');

  sim.setSleepAt(choice);
  run(sim, now, 30_000);
  expect(sim.state.phase).toBe('burning');
  expect(sim.state.intensity).toBeGreaterThanOrEqual(0.59);
});
