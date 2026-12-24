/** Decides which animation callbacks to draw, so fast displays do not exceed `fps` on average. */
export function createFrameLimiter(fps: number): (nowMs: number) => boolean {
  const interval = 1000 / fps;
  const tolerance = 1;
  let due = Number.NEGATIVE_INFINITY;
  return (nowMs) => {
    if (nowMs < due - tolerance) return false;
    // Keep the rhythm, but never try to make up for frames missed earlier.
    due = Math.max(due + interval, nowMs);
    if (due === nowMs) due += interval;
    return true;
  };
}
