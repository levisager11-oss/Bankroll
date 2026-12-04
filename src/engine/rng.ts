// Small seeded RNG (mulberry32). The state is one uint32, so it fits in JSON.

/** Advance a mulberry32 state; returns [next state, float in 0..1). */
export function rngStep(s: number): [number, number] {
  const next = (s + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

/** Mix numbers into a uint32 seed (for deriving seeds from seeds). */
export function mixSeed(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const p of parts) {
    h ^= p >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
  }
  return h >>> 0;
}

/** A plain function RNG, deterministic for a seed. Used by bots. */
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    const [n, f] = rngStep(s);
    s = n;
    return f;
  };
}
