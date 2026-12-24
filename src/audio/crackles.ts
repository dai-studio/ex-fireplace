export interface Crackle {
  /** seconds on the audio clock */
  time: number;
  /** seconds */
  duration: number;
  /** centre of the sound, in Hz */
  pitch: number;
  /** 0..1 */
  level: number;
  /** -1 left .. 1 right */
  pan: number;
  pop: boolean;
}

const RATE_EMBERS = 0.5;
const RATE_FULL = 3;
/** Chance that a crackle sets off another right after it; real wood crackles in small bursts. */
const FOLLOW = 0.35;
const POP_SHARE = 1 / 25;
/** Levels are skewed toward quiet ones and average this much. */
const AVERAGE_LEVEL = 0.4;

/** Average number of crackles per second. */
export function crackleRate(intensity: number): number {
  return RATE_EMBERS + (RATE_FULL - RATE_EMBERS) * intensity;
}

/** Plans endless random crackles, one stretch of time after another. */
export function createCracklePlan(random: () => number) {
  const between = (min: number, max: number) => min + (max - min) * random();
  let next: number | null = null;

  return (from: number, until: number, intensity: number): Crackle[] => {
    // Bursts are rarer than crackles, so that the average rate stays as designed.
    const burstRate = crackleRate(intensity) * (1 - FOLLOW);
    const pause = () => -Math.log(1 - random()) / burstRate;
    const crackles: Crackle[] = [];

    // After a gap, such as a sleeping computer, carry on from now instead of catching up.
    if (next === null || next < from) next = from + pause();
    while (next < until) {
      const pop = random() < POP_SHARE;
      crackles.push({
        time: next,
        duration: pop ? between(0.025, 0.04) : between(0.005, 0.03),
        pitch: pop ? between(350, 800) : 1200 * 5 ** random(),
        // Twice the average level is 6 dB above it.
        level: AVERAGE_LEVEL * (pop ? between(1.4, 2) : 0.25 + 2.25 * random() ** 2),
        pan: between(-0.45, 0.45),
        pop,
      });
      next += random() < FOLLOW ? between(0.02, 0.12) : pause();
    }
    return crackles;
  };
}
