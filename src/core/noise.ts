/** Repeatable value in [-1, 1] for a whole-number position. */
function lattice(index: number, seed: number): number {
  // Split the index so positions beyond 32 bits, such as those from epoch time, stay distinct.
  const low = index >>> 0;
  const high = Math.floor(index / 4294967296);
  let h = Math.imul(low ^ Math.imul(high, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(seed, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/**
 * Smooth one-dimensional noise in [-1, 1]. One new random value per unit of `position`,
 * joined by smoothstep curves. Depends only on its arguments, so any moment can be computed directly.
 */
export function smoothNoise(position: number, seed: number): number {
  const index = Math.floor(position);
  const f = position - index;
  const blend = f * f * (3 - 2 * f);
  const from = lattice(index, seed);
  return from + (lattice(index + 1, seed) - from) * blend;
}
