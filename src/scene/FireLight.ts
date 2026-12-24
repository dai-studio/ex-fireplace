import { Group, HemisphereLight, PointLight, SpotLight } from 'three';
import { smoothNoise } from '../core/noise';
import { palette } from '../palette';
import type { FireState } from '../types';

/** Safety limit from the Calm motion rule: no more than 4% either side of the current level. */
const FLICKER = 0.04;
/** New random targets per second. A full swing takes two, so flicker stays below 2.5 Hz. */
const FLICKER_RATE = 4;
const SWAY = 0.03;
const SWAY_RATE = 1.6;

const THROW_INTENSITY = 15;
const GLOW_INTENSITY = 9;
/** Share of the light that comes from the coals and remains when the flames are gone. */
const COAL_SHARE = 0.12;
const AMBIENT_INTENSITY = 5;

export interface FireLight {
  readonly root: Group;
  setShadow(size: 0 | 512 | 1024): void;
  update(state: Readonly<FireState>, time: number, reducedMotion: boolean): void;
  dispose(): void;
}

/** Brightness multiplier, always within 1 ± FLICKER. */
export function flicker(time: number, seed: number): number {
  return 1 + FLICKER * smoothNoise(time * FLICKER_RATE, seed);
}

export function createFireLight(seed: number): FireLight {
  // Shines out of the firebox and casts the only shadows.
  const outward = new SpotLight(palette.firelight, 0, 0, 1.35, 0.6, 1.6);
  outward.target.position.set(0, -0.1, 3);
  outward.shadow.camera.near = 0.08;
  outward.shadow.camera.far = 9;
  outward.shadow.bias = -0.004;
  outward.shadow.radius = 4;

  // The glow on the surround and inside the hearth, without shadows.
  const glow = new PointLight(palette.firelight, 0, 0, 1.4);
  glow.position.set(0, 0.75, 1.5);

  const ambient = new HemisphereLight(palette.ambient, palette.background, AMBIENT_INTENSITY);

  const root = new Group();
  root.add(outward, outward.target, glow, ambient);

  return {
    root,

    setShadow(size) {
      outward.castShadow = size > 0;
      if (size > 0 && outward.shadow.mapSize.x !== size) {
        outward.shadow.mapSize.set(size, size);
        // three.js creates a map of the new size on the next render.
        outward.shadow.map?.dispose();
        outward.shadow.map = null;
      }
    },

    update(state, time, reducedMotion) {
      const steady = COAL_SHARE + (1 - COAL_SHARE) * state.intensity;
      const level = steady * (reducedMotion ? 1 : flicker(time, seed));
      outward.intensity = THROW_INTENSITY * level;
      glow.intensity = GLOW_INTENSITY * level;

      const sway = reducedMotion ? 0 : SWAY;
      outward.position.set(
        sway * smoothNoise(time * SWAY_RATE, seed + 1),
        0.5 + sway * smoothNoise(time * SWAY_RATE, seed + 2),
        0.02,
      );
    },

    dispose() {
      outward.dispose();
      glow.dispose();
      ambient.dispose();
    },
  };
}
