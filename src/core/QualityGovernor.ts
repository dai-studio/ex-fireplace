import type { Settings } from '../types';

export type Tier = 'low' | 'medium' | 'high';

const WARM_UP_MS = 2000;
const WINDOW_MS = 3000;
/** A longer gap is a pause, such as a hidden tab, unless it keeps happening. */
const PAUSE_MS = 250;
const PAUSES_IN_A_ROW = 2;
const SLOW_MS = 22;
const SLOW_SHARE = 0.05;

export interface QualityGovernor {
  readonly tier: Tier;
  /** 'auto' starts at the device's tier and may step down; other choices are fixed */
  setQuality(quality: Settings['quality']): void;
  /** frameMs: time between animation callbacks, before the frame cap */
  sample(frameMs: number): void;
  onChange(fn: (tier: Tier) => void): void;
}

export function createQualityGovernor(startTier: Tier): QualityGovernor {
  let tier = startTier;
  let automatic = true;
  let warmUp = WARM_UP_MS;
  let elapsed = 0;
  let frames = 0;
  let slow = 0;
  let pauses = 0;
  let listener: ((tier: Tier) => void) | undefined;

  const change = (next: Tier) => {
    elapsed = frames = slow = 0;
    if (next === tier) return;
    tier = next;
    listener?.(tier);
  };

  return {
    get tier() {
      return tier;
    },

    setQuality(quality) {
      const wasAutomatic = automatic;
      automatic = quality === 'auto';
      if (quality !== 'auto') change(quality);
      else if (!wasAutomatic) change(startTier);
    },

    sample(intervalMs) {
      if (!automatic || tier === 'low') return;
      // A third long gap in a row means the device really is that slow.
      pauses = intervalMs > PAUSE_MS ? pauses + 1 : 0;
      if (pauses > 0 && pauses <= PAUSES_IN_A_ROW) return;
      const frameMs = Math.min(intervalMs, PAUSE_MS);
      if (warmUp > 0) {
        warmUp -= frameMs;
        return;
      }
      elapsed += frameMs;
      frames++;
      if (frameMs > SLOW_MS) slow++;
      if (elapsed < WINDOW_MS) return;
      // More than 5% slow frames means the 95th percentile is slow.
      if (slow > frames * SLOW_SHARE) change(tier === 'high' ? 'medium' : 'low');
      else change(tier);
    },

    onChange(fn) {
      listener = fn;
    },
  };
}
