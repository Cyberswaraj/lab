/** Small seeded PRNG (mulberry32): same seed, same sequence, so generated content is identical everywhere. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` deterministic pseudo-random bytes. */
export function prngBytes(seed: number, n: number): Uint8Array {
  const r = prng(seed);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 4) {
    const v = Math.floor(r() * 4294967296);
    out[i] = v & 255;
    if (i + 1 < n) out[i + 1] = (v >>> 8) & 255;
    if (i + 2 < n) out[i + 2] = (v >>> 16) & 255;
    if (i + 3 < n) out[i + 3] = (v >>> 24) & 255;
  }
  return out;
}
