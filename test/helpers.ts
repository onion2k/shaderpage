// Shared by the tests: a seeded random source, so that a test which plays random input plays the same run every time.
// The seed is always handed in; nothing here reads `Math.random` or the clock.

/** A small, fast generator (mulberry32) returning numbers in [0, 1). The same seed always gives the same run. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
