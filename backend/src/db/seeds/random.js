/**
 * Deterministic pseudo-random source (mulberry32). Seeding the generator makes every seed run
 * produce the same population for the same reference time, so data issues are reproducible.
 *
 * @typedef {object} Random
 * @property {() => number} next Uniform float in [0, 1).
 * @property {(min: number, max: number) => number} int Uniform integer in [min, max], inclusive.
 * @property {<T>(items: readonly T[]) => T} pick Uniform element of a non-empty array.
 * @property {<T>(items: readonly T[]) => T[]} shuffle New array in uniformly random order.
 */

/**
 * @param {number} seed 32-bit integer seed.
 * @returns {Random}
 */
export function createRandom(seed) {
  let state = seed >>> 0;

  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /**
   * @param {number} min
   * @param {number} max
   */
  const int = (min, max) => {
    if (max < min) {
      throw new RangeError(`Empty integer range [${min}, ${max}]`);
    }
    return min + Math.floor(next() * (max - min + 1));
  };

  return {
    next,
    int,
    pick: (items) => {
      if (items.length === 0) {
        throw new RangeError('Cannot pick from an empty array');
      }
      return items[Math.floor(next() * items.length)];
    },
    shuffle: (items) => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}

/**
 * Splits an integer total across weighted buckets with the largest-remainder method, so the
 * parts are proportional to the weights and always sum exactly to the total.
 *
 * @param {number} total
 * @param {number[]} weights Non-negative weights, at least one positive.
 * @returns {number[]}
 */
export function allocateProportionally(total, weights) {
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  if (weightSum <= 0) {
    throw new RangeError('At least one weight must be positive');
  }
  const exact = weights.map((weight) => (total * weight) / weightSum);
  const parts = exact.map(Math.floor);
  let remaining = total - parts.reduce((sum, part) => sum + part, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (remaining === 0) {
      break;
    }
    parts[index] += 1;
    remaining -= 1;
  }
  return parts;
}
