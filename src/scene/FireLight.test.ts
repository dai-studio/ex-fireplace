import { HemisphereLight, MathUtils, PointLight, SpotLight, Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { FireState } from '../types';
import { createFireLight, flicker, heartColor, luminance } from './FireLight';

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

test('the light inside the flames changes colour, but not brightness', () => {
  const colors = Array.from({ length: 600 }, (_, i) => heartColor(i / 10, 1));
  for (const color of colors) expect(luminance(color)).toBeCloseTo(0.5, 6);
  const greens = colors.map((color) => color.g / color.r);
  expect(Math.max(...greens)).toBeGreaterThan(Math.min(...greens) * 1.2);
  // Neighbouring frames are nearly the same colour.
  for (let i = 0; i < 600; i++) {
    const step = heartColor(i / 60, 1).r - heartColor((i + 1) / 60, 1).r;
    expect(Math.abs(step)).toBeLessThan(0.03);
  }
});

/** Brightness of the light that arrives at a surface, by the formulas three.js uses. */
function arriving(light: ReturnType<typeof createFireLight>, place: Vector3, normal: Vector3) {
  let total = 0;
  for (const source of light.root.children) {
    if (source instanceof HemisphereLight) {
      const sky = 0.5 + 0.5 * normal.y;
      total +=
        source.intensity *
        MathUtils.lerp(luminance(source.groundColor), luminance(source.color), sky);
    }
    if (!(source instanceof PointLight || source instanceof SpotLight)) continue;
    const ray = source.position.clone().sub(place);
    const distance = ray.length();
    ray.normalize();
    let strength = Math.max(0, ray.dot(normal)) * distance ** -source.decay;
    if (source.distance > 0) {
      strength *= MathUtils.clamp(1 - (distance / source.distance) ** 4, 0, 1) ** 2;
    }
    if (source instanceof SpotLight) {
      const axis = source.position.clone().sub(source.target.position).normalize();
      strength *= MathUtils.smoothstep(
        ray.dot(axis),
        Math.cos(source.angle),
        Math.cos(source.angle * (1 - source.penumbra)),
      );
    }
    total += source.intensity * strength * luminance(source.color);
  }
  return total;
}

test.each([
  ['inner wall', [0.8, 0.6, -0.2], [-1, 0, 0]],
  ['back wall', [-0.4, 0.9, -0.5], [0, 0, 1]],
  ['inside of a pillar', [-0.8, 0.5, 0.25], [1, 0, 0]],
  ['underside of the arch', [0.2, 1.1, 0.2], [0, -1, 0]],
  ['grate', [0.45, 0.2, 0.2], [0, 1, 0]],
  ['hearth stone', [0.2, 0.065, 0.65], [0, 1, 0]],
  ['wooden floor', [0.3, 0, 1.3], [0, 1, 0]],
  ['front of a pillar', [1, 0.6, 0.43], [0, 0, 1]],
  ['stove doors', [0.7, 0.5, 0.61], [0, 0, 1]],
  ['side of the stove', [0.88, 0.5, 0.2], [-1, 0, 0]],
  ['slab under the stove', [0.3, -0.29, 0.9], [0, 1, 0]],
  ['wall behind the stove', [1.1, 0.8, -1.1], [0, 0, 1]],
] as const)('all light together adds up to within 4%% on the %s', (_name, place, normal) => {
  const state: FireState = { phase: 'burning', intensity: 0.8, sleepAt: null };
  for (const seed of [1, 2, 3]) {
    const light = createFireLight(seed);
    const levels = Array.from({ length: 60 * 60 }, (_, i) => {
      light.update(state, i / 60, false);
      return arriving(light, new Vector3(...place), new Vector3(...normal));
    });
    const low = Math.min(...levels);
    const high = Math.max(...levels);
    expect((high - low) / (high + low)).toBeLessThanOrEqual(0.04);
  }
});
