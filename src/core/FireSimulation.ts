import type { FireState } from '../types';
import { smoothNoise } from './noise';

const BURN_MIDDLE = 0.8;
const BURN_SWING = 0.2;
/** Time between random intensity targets while burning. */
const DRIFT_MS = 150_000;
const ASLEEP_INTENSITY = 0.05;
const DIMMING_MS = 60_000;
const EASE_SECONDS = 4;

export interface FireSimulation {
  readonly state: Readonly<FireState>;
  /** nowMs: wall clock; dt: seconds, already clamped */
  update(nowMs: number, dt: number): void;
  /** null or a new time also wakes a dimming or sleeping fire */
  setSleepAt(ms: number | null): void;
}

export function createFireSimulation(seed: number): FireSimulation {
  const state: FireState = { phase: 'burning', intensity: BURN_MIDDLE, sleepAt: null };

  return {
    state,

    update(nowMs, dt) {
      // Depends only on the wall clock, so time spent hidden needs no catching up.
      let target = BURN_MIDDLE + BURN_SWING * smoothNoise(nowMs / DRIFT_MS, seed);
      const remaining = state.sleepAt === null ? Number.POSITIVE_INFINITY : state.sleepAt - nowMs;

      if (remaining <= 0) {
        state.phase = 'asleep';
        target = ASLEEP_INTENSITY;
      } else if (remaining < DIMMING_MS) {
        state.phase = 'dimming';
        const f = remaining / DIMMING_MS;
        target = ASLEEP_INTENSITY + (target - ASLEEP_INTENSITY) * f * f * (3 - 2 * f);
      } else {
        state.phase = 'burning';
      }

      state.intensity += (target - state.intensity) * (1 - Math.exp(-dt / EASE_SECONDS));
    },

    setSleepAt(ms) {
      state.sleepAt = ms;
    },
  };
}
