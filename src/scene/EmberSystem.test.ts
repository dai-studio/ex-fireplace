import { Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import type { FireState } from '../types';
import { createEmberSystem, EMBER_POOL } from './EmberSystem';

const full: FireState = { phase: 'burning', intensity: 1, sleepAt: null };

function visible(system: ReturnType<typeof createEmberSystem>) {
  const matrix = new Matrix4();
  const scale = new Vector3();
  let count = 0;
  for (let i = 0; i < EMBER_POOL; i++) {
    system.root.getMatrixAt(i, matrix);
    if (scale.setFromMatrixScale(matrix).x > 1e-6) count++;
  }
  return count;
}

test('settles at a steady number of embers, within the limit', () => {
  const embers = createEmberSystem(1);
  for (let i = 0; i < 1200; i++) embers.update(full, 1 / 60);
  // 6 per second, each living 2.5 s on average.
  expect(visible(embers)).toBeGreaterThan(8);
  expect(visible(embers)).toBeLessThan(24);

  embers.setMax(5);
  for (let i = 0; i < 600; i++) {
    embers.update(full, 1 / 60);
    expect(visible(embers)).toBeLessThanOrEqual(5);
  }
});

test('a limit of 0 shows none', () => {
  const embers = createEmberSystem(1);
  for (let i = 0; i < 300; i++) embers.update(full, 1 / 60);
  embers.setMax(0);
  for (let i = 0; i < 300; i++) embers.update(full, 1 / 60);
  expect(visible(embers)).toBe(0);
});

test('no ember rises past the top of the hearth opening', () => {
  const matrix = new Matrix4();
  const place = new Vector3();
  const scale = new Vector3();
  for (const seed of [1, 2, 3]) {
    const embers = createEmberSystem(seed);
    let highest = 0;
    for (let i = 0; i < 3600; i++) {
      embers.update(full, 1 / 60);
      for (let n = 0; n < EMBER_POOL; n++) {
        embers.root.getMatrixAt(n, matrix);
        if (scale.setFromMatrixScale(matrix).x <= 1e-6) continue;
        highest = Math.max(highest, place.setFromMatrixPosition(matrix).y);
      }
    }
    expect(highest).toBeGreaterThan(0.8);
    expect(highest).toBeLessThanOrEqual(1);
  }
});
