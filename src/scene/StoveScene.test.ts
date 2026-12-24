import { Mesh, Raycaster, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { createHearthScene } from './HearthScene';
import { createStoveScene } from './StoveScene';

const meshes = (seed: number) =>
  createStoveScene(seed).root.children.filter((part) => part instanceof Mesh);
const corners = (mesh: Mesh) => mesh.geometry.getAttribute('position').array;

test('the same seed builds the same stove', () => {
  expect(meshes(4).map(corners)).toEqual(meshes(4).map(corners));
});

test('needs no more triangles than the fireplace it replaces and has no broken corners', () => {
  const count = (all: Mesh[]) => all.reduce((sum, mesh) => sum + corners(mesh).length / 9, 0);
  for (const seed of [0, 1, 65_535]) {
    const fireplace = createHearthScene(seed).surround.children as Mesh[];
    expect(count(meshes(seed))).toBeLessThanOrEqual(count(fireplace));
    for (const mesh of meshes(seed)) expect(corners(mesh).every(Number.isFinite)).toBe(true);
  }
});

test('the glass doors leave the fire in view and iron closes the rest', () => {
  const { root } = createStoveScene(1);
  root.updateMatrixWorld(true);
  /** How far back one can see from in front of the stove. */
  const depthAt = (x: number, y: number) => {
    // Without the reflections on the glass, which come last.
    const opaque = root.children.slice(0, 2);
    const ray = new Raycaster(new Vector3(x, y, 3), new Vector3(0, 0, -1));
    return ray.intersectObjects(opaque)[0]?.point.z ?? Number.NEGATIVE_INFINITY;
  };
  for (const side of [-1, 1]) {
    for (const [x, y] of [
      [0.1, 0.9],
      [0.35, 0.5],
      [0.6, 0.15],
      [0.6, 0.6],
    ] as const) {
      expect(depthAt(side * x, y)).toBeLessThan(-0.5);
    }
    for (const [x, y] of [
      [0.35, 1.09],
      [0.35, 0.02],
      [0.71, 0.5],
      [0.85, 0.5],
    ] as const) {
      expect(depthAt(side * x, y)).toBeGreaterThan(0.5);
    }
  }
  // No slit where the doors meet.
  expect(depthAt(0, 0.8)).toBeGreaterThan(0.5);
});
