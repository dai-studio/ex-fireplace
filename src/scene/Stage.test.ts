import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { createCamera, fits, placeCamera } from './Stage';

const sizes = [
  [320, 480],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1440, 900],
  [3440, 1440],
  [3840, 2160],
] as const;

// The hearth opening is 1.6 m wide and 1.1 m high, standing on the floor.
const corners = [
  [-0.8, 0],
  [0.8, 0],
  [-0.8, 1.1],
  [0.8, 1.1],
] as const;

/** Places all along the camera's oval. */
const around = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2);

test.each(sizes)(
  'the hearth opening is fully visible and undistorted at %dx%d',
  (width, height) => {
    const camera = createCamera();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    for (const phase of [undefined, ...around]) {
      placeCamera(camera, phase);
      camera.updateMatrixWorld();
      for (const [x, y] of corners) {
        const p = new Vector3(x, y, 0.45).project(camera);
        expect(Math.abs(p.x)).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
      }
    }

    // A small square facing the camera covers as many pixels across as up.
    placeCamera(camera);
    camera.updateMatrixWorld();
    const centre = new Vector3(0, 0.57, 0).project(camera);
    const right = new Vector3(0.01, 0.57, 0).project(camera);
    const up = new Vector3(0, 0.01, 0)
      .applyQuaternion(camera.quaternion)
      .add(new Vector3(0, 0.57, 0));
    up.project(camera);
    const across = (right.x - centre.x) * width;
    const upward = (up.y - centre.y) * height;
    expect(across / upward).toBeCloseTo(1, 2);
  },
);

test.each([
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [3440, 1440],
])('the fireplace nearly fills a %dx%d window without being cut off', (width, height) => {
  const camera = createCamera();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  for (const phase of [undefined, ...around]) {
    placeCamera(camera, phase);
    camera.updateMatrixWorld();
    // Hearth stones at the bottom, mantel beam (2.92 m wide) at the top.
    const bottom = new Vector3(0, 0, 0.6).project(camera).y;
    const top = new Vector3(0, 1.56, 0.6).project(camera).y;
    expect(bottom).toBeGreaterThan(-1);
    expect(top).toBeLessThan(1);
    for (const x of [-1.46, 1.46]) {
      expect(Math.abs(new Vector3(x, 1.5, 0.6).project(camera).x)).toBeLessThan(1);
    }
    expect((top - bottom) / 2).toBeGreaterThan(0.7);
  }
});

test('the fire stays in the middle of the window while the camera moves in an oval', () => {
  const camera = createCamera();
  camera.aspect = 1.6;
  camera.updateProjectionMatrix();
  const xs: number[] = [];
  const ys: number[] = [];
  for (const phase of around) {
    placeCamera(camera, phase);
    camera.updateMatrixWorld();
    const fire = new Vector3(0, 0.57, 0).project(camera);
    expect(fire.x).toBeCloseTo(0, 6);
    expect(fire.y).toBeCloseTo(0, 6);
    xs.push(camera.position.x);
    ys.push(camera.position.y);
  }
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  expect(width).toBeGreaterThan(height * 2);
  expect(height).toBeGreaterThan(0.2);
});

test.each(sizes)('the whole stove is visible at %dx%d', (width, height) => {
  const camera = createCamera();
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  for (const phase of [undefined, ...around]) {
    placeCamera(camera, phase, fits.stove);
    camera.updateMatrixWorld();
    // The feet and the corners of the top plate.
    for (const [x, y] of [
      [-0.95, -0.36],
      [0.95, -0.36],
      [-1.03, 1.27],
      [1.03, 1.27],
    ] as const) {
      const p = new Vector3(x, y, 0.66).project(camera);
      expect(Math.abs(p.x)).toBeLessThan(1);
      expect(Math.abs(p.y)).toBeLessThan(1);
    }
  }
});
