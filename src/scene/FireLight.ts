import { Color, Group, HemisphereLight, PointLight, SpotLight } from 'three';
import { smoothNoise } from '../core/noise';
import { palette } from '../palette';
import type { FireState } from '../types';

/**
 * The Calm motion rule is a safety limit: all light together stays within 4% of the current level on
 * any surface. A test adds the lights up, because each has only a share of that.
 */
const FLICKER = 0.026;
/** New random targets per second. A full swing takes two, so flicker stays below 2.5 Hz. */
const FLICKER_RATE = 4;
const SWAY = 0.012;
const SWAY_RATE = 1.6;

/** The light inside the flames flickers more, as it is only a part of what falls on the stone. */
const HEART_FLICKER = 0.04;
const HEART_INTENSITY = 4.5;
/** It reaches the hearth and the stones around it, not the room. */
const HEART_REACH = 2.4;
/** Colour changes per second, slower than the flicker. */
const HUE_RATE = 1.7;

const THROW_INTENSITY = 9;
const GLOW_INTENSITY = 3;
/** Share of the light that comes from the coals and remains when the flames are gone. */
const COAL_SHARE = 0.12;
const AMBIENT_INTENSITY = 1.6;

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

/** The colour at the heart of the fire. It wanders between amber and orange at equal brightness. */
export function heartColor(time: number, seed: number, target = new Color()): Color {
  const mix = 0.5 + 0.5 * smoothNoise(time * HUE_RATE, seed + 4);
  return target.lerpColors(amber, orange, mix);
}

export function luminance({ r, g, b }: Color): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ofEqualBrightness(hex: string): Color {
  const color = new Color(hex);
  return color.multiplyScalar(0.5 / luminance(color));
}
const orange = ofEqualBrightness(palette.flameMiddle);
// Pure flame yellow would turn the brown stones olive.
const amber = ofEqualBrightness(palette.flameInner).lerp(orange, 0.3);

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

  // Inside the flames: warms the inner walls, the grate, the logs and the floor from within.
  const heart = new PointLight(palette.flameInner, 0, HEART_REACH, 1);
  heart.position.set(0, 0.5, 0.16);

  const ambient = new HemisphereLight(palette.ambient, palette.background, AMBIENT_INTENSITY);

  const root = new Group();
  root.add(outward, outward.target, glow, ambient, heart);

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

      const waver = reducedMotion ? 0 : HEART_FLICKER * smoothNoise(time * FLICKER_RATE, seed + 3);
      heart.intensity = HEART_INTENSITY * steady * (1 + waver);
      if (reducedMotion) heart.color.lerpColors(amber, orange, 0.5);
      else heartColor(time, seed, heart.color);

      const sway = reducedMotion ? 0 : SWAY;
      outward.position.set(
        sway * smoothNoise(time * SWAY_RATE, seed + 1),
        0.62 + sway * smoothNoise(time * SWAY_RATE, seed + 2),
        // In front of the logs, which would otherwise shade the whole room.
        0.3,
      );
    },

    dispose() {
      outward.dispose();
      glow.dispose();
      heart.dispose();
      ambient.dispose();
    },
  };
}
