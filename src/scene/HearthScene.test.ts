import { Mesh, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { createRandom } from '../core/random';
import {
  charMark,
  coalHeat,
  createHearthScene,
  scorchMark,
  smokeStain,
  stackLogs,
} from './HearthScene';

const meshes = (seed: number) => {
  const found: Mesh[] = [];
  createHearthScene(seed).root.traverse((part) => {
    if (part instanceof Mesh) found.push(part);
  });
  return found;
};
const corners = (mesh: Mesh) => mesh.geometry.getAttribute('position').array;

test('the same seed builds the same room', () => {
  expect(meshes(4).map(corners)).toEqual(meshes(4).map(corners));
  expect(meshes(4).map(corners)).not.toEqual(meshes(5).map(corners));
});

test('stays within 15,000 triangles and has no broken corners', () => {
  for (const seed of [0, 1, 65_535]) {
    const all = meshes(seed).map(corners);
    expect(all.reduce((sum, c) => sum + c.length / 9, 0)).toBeLessThanOrEqual(15_000);
    for (const c of all) expect(c.every(Number.isFinite)).toBe(true);
  }
});

test('smoke stains rise behind the fire and are thickest at the top and back', () => {
  for (const seed of [0, 1, 65_535]) {
    const stain = (x: number, y: number, z: number) => smokeStain(new Vector3(x, y, z), seed);
    expect(stain(0, 0.9, -0.55)).toBeGreaterThan(0.9);
    expect(stain(0.78, 0.2, -0.55)).toBeLessThan(0.1);
    for (const x of [-0.8, 0.8]) {
      expect(stain(x, 1.05, -0.45)).toBeGreaterThan(0.8);
      expect(stain(x, 0.1, 0.1)).toBeLessThan(0.1);
      expect(stain(x, 1.05, 0.4)).toBeLessThan(stain(x, 1.05, -0.45));
    }
  }
});

test('logs in the fire are charred in the middle and keep their bark at the ends', () => {
  for (const seed of [0, 1, 65_535]) {
    for (const z of [-0.1, 0.35]) {
      expect(charMark(new Vector3(0, 0.12, z), seed)).toBeGreaterThan(0.8);
      for (const x of [-0.72, 0.72]) expect(charMark(new Vector3(x, 0.12, z), seed)).toBe(0);
    }
  }
});

test('logs lie differently for every seed, on the grate and inside the hearth', () => {
  const tilts = new Set<string>();
  for (let seed = 0; seed < 200; seed++) {
    const logs = stackLogs(createRandom(seed));
    tilts.add(logs.map(({ from, to }) => (to.y - from.y).toFixed(3)).join());
    for (const { from, to, radius } of logs) {
      for (const end of [from, to]) {
        expect(end.y - radius).toBeGreaterThan(0.16);
        expect(Math.abs(end.x)).toBeLessThan(0.7);
        expect(end.z - radius).toBeGreaterThan(-0.55);
        // Room for the flames in front.
        expect(end.z + radius).toBeLessThan(0.36);
      }
    }
  }
  expect(tilts.size).toBe(200);
});

test('the hearth is black under the coals and scorched toward the front', () => {
  for (const seed of [0, 1, 65_535]) {
    const mark = (x: number, z: number) => scorchMark(new Vector3(x, 0.06, z), seed);
    for (const x of [-0.4, 0, 0.4]) expect(mark(x, 0.05)).toBeGreaterThan(0.9);
    const front = Array.from({ length: 21 }, (_, i) => mark(-0.5 + i * 0.05, 0.6));
    expect(Math.max(...front)).toBeGreaterThan(0.9);
    // It fades toward the front edge, and the outer tiles stay clean.
    for (const x of [-0.5, 0, 0.5]) expect(mark(x, 0.86)).toBeLessThan(0.5);
    for (const x of [-1.2, 1.2]) expect(mark(x, 0.5)).toBeLessThan(0.01);
  }
});

test('coals cool steadily with their distance from the fire', () => {
  const heat = (x: number, y: number, z: number) => coalHeat(new Vector3(x, y, z));
  expect(heat(0, 0.18, 0.02)).toBe(1);
  for (const step of [0.1, 0.2, 0.3, 0.4]) {
    expect(heat(step + 0.1, 0.15, 0.05)).toBeLessThan(heat(step, 0.15, 0.05));
    expect(heat(0, 0.1, step + 0.1)).toBeLessThan(heat(0, 0.1, step));
  }
  // Rolled out in front, or at the far ends.
  expect(heat(0.3, 0.06, 0.48)).toBeLessThan(0.1);
  expect(heat(0.6, 0.05, 0.05)).toBeLessThan(0.1);
});
