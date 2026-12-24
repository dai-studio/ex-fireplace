import type { Settings } from '../types';

export type Tier = 'low' | 'medium' | 'high';

const WARM_UP_MS = 2000;
const WINDOW_MS = 3000;
/** A longer gap is a pause, such as a hidden tab, unless it keeps happening. */
const PAUSE_MS = 250;
const PAUSES_IN_A_ROW = 2;
const SLOW_MS = 22;
const SLOW_SHARE = 0.05;
/** Lower quality has to make frames at least this much shorter to be worth it. */
const WORTHWHILE = 0.9;
/** Slower than this is never a screen's own rate. Screens of 30 Hz exist; 24 Hz is the slowest. */
const SLOWEST_SCREEN_MS = 45;

export interface QualityGovernor {
  readonly tier: Tier;
  /**
   * 'auto' starts at the device's tier and may step down; other choices are fixed. When even the
   * lowest tier is no faster, the screen or the browser sets the pace, and the start tier returns.
   */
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
  let slowMs = SLOW_MS;
  /** average frame time at the start tier, once that was too slow */
  let startPace: number | undefined;
  /** the lowest tier has been compared with the start tier */
  let compared = false;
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
      else if (!wasAutomatic) {
        slowMs = SLOW_MS;
        startPace = undefined;
        compared = false;
        change(startTier);
      }
    },

    sample(intervalMs) {
      if (!automatic || (tier === 'low' && (compared || startPace === undefined))) return;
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
      if (frameMs > slowMs) slow++;
      if (elapsed < WINDOW_MS) return;
      const pace = elapsed / frames;
      if (tier === 'low' && startPace !== undefined) {
        compared = true;
        if (startPace < SLOWEST_SCREEN_MS && pace > startPace * WORTHWHILE) {
          slowMs = pace * (SLOW_MS / (1000 / 60));
          change(startTier);
        }
        return;
      }
      // More than 5% slow frames means the 95th percentile is slow.
      if (slow > frames * SLOW_SHARE) {
        startPace ??= pace;
        change(tier === 'high' ? 'medium' : 'low');
      } else change(tier);
    },

    onChange(fn) {
      listener = fn;
    },
  };
}
