type Point = readonly [time: number, value: number];

/** Moves an audio parameter along straight lines, and can change course at any moment without a click. */
export interface Envelope {
  valueAt(time: number): number;
  /** from the current value, passes through these points; replaces anything planned earlier */
  follow(now: number, points: readonly Point[]): void;
}

type Param = Pick<
  AudioParam,
  'cancelScheduledValues' | 'setValueAtTime' | 'linearRampToValueAtTime'
>;

export function createEnvelope(param: Param, initial: number): Envelope {
  // Kept here because browsers disagree on what `param.value` reports during a ramp.
  let path: readonly Point[] = [[0, initial]];

  const valueAt = (time: number) => {
    let [lastTime, lastValue] = path[0] ?? [0, initial];
    for (const [nextTime, nextValue] of path) {
      if (time < nextTime) {
        const share = (time - lastTime) / (nextTime - lastTime);
        return lastValue + (nextValue - lastValue) * Math.max(0, share);
      }
      lastTime = nextTime;
      lastValue = nextValue;
    }
    return lastValue;
  };

  return {
    valueAt,

    follow(now, points) {
      const value = valueAt(now);
      param.cancelScheduledValues(now);
      param.setValueAtTime(value, now);
      for (const [time, target] of points) param.linearRampToValueAtTime(target, time);
      path = [[now, value], ...points];
    },
  };
}
