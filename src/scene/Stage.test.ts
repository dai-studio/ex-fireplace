import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { createCamera, placeCamera } from './Stage';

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

test.each(sizes)(
  'the hearth opening is fully visible and undistorted at %dx%d',
  (width, height) => {
    const camera = createCamera();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    for (const angle of [-0.0262, 0, 0.0262]) {
      placeCamera(camera, angle);
      camera.updateMatrixWorld();
      for (const [x, y] of corners) {
        const p = new Vector3(x, y, 0.45).project(camera);
        expect(Math.abs(p.x)).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
      }
    }

    // A small square facing the camera covers as many pixels across as up.
    placeCamera(camera, 0);
    camera.updateMatrixWorld();
    const centre = new Vector3(0, 0.77, 0).project(camera);
    const right = new Vector3(0.01, 0.77, 0).project(camera);
    const up = new Vector3(0, 0.01, 0)
      .applyQuaternion(camera.quaternion)
      .add(new Vector3(0, 0.77, 0));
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
  placeCamera(camera, 0);
  camera.updateMatrixWorld();

  // Hearth stones at the bottom, mantel beam (2.92 m wide) at the top.
  const bottom = new Vector3(0, 0, 0.6).project(camera).y;
  const top = new Vector3(0, 1.56, 0.6).project(camera).y;
  const side = new Vector3(1.46, 1.5, 0.6).project(camera).x;
  expect(bottom).toBeGreaterThan(-1);
  expect(top).toBeLessThan(1);
  expect(side).toBeLessThan(1);
  expect((top - bottom) / 2).toBeGreaterThan(0.8);
});
