// ---------------------------------------------------------------------------
// Deterministic PRNG utilities (mulberry32) with optional global injection.
//
// The simulation uses Math.random() for cosmetic and gameplay randomness.
// Seeding replaces Math.random with a deterministic stream for a whole match
// (daily challenge / reproducible replays / tests) and restores it afterwards.
// ---------------------------------------------------------------------------
const UINT32 = 0x100000000;

export function hashSeed(input) {
  // FNV-1a 32-bit over the stringified seed -> uint32.
  const str = String(input ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function makeRng(seed) {
  let state = (typeof seed === 'number' ? seed : hashSeed(seed)) >>> 0;
  // mulberry32: small, fast, good distribution for gameplay randomness.
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32;
  };
  next.range = (min, max) => min + next() * (max - min);
  next.int = (min, max) => Math.floor(min + next() * (max - min + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.state = () => state;
  return next;
}

// Replace Math.random with a deterministic stream. Returns a restore handle.
export function installSeededRandom(seed) {
  const original = Math.random;
  const rng = makeRng(seed);
  Math.random = rng;
  return {
    seed: typeof seed === 'number' ? seed >>> 0 : hashSeed(seed),
    rng,
    restore() { if (Math.random === rng) Math.random = original; },
  };
}
