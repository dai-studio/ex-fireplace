import { type Mesh, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { createHearthScene, smokeStain } from './HearthScene';

const meshes = (seed: number) => createHearthScene(seed).root.children as Mesh[];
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
