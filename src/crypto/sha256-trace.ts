/*
 * SHA-256 (FIPS 180-4) written out step by step, recording every intermediate value so the Hash Lab can show it:
 * padding, 512-bit blocks, the message schedule W0..W63 and the 64 compression rounds with registers a..h.
 * Slow on purpose and only for teaching; use sha256Hex (from @noble/hashes) for real hashing.
 */
import { sha256 } from "@noble/hashes/sha2.js";

export const K: readonly number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
];

/** Initial hash value H0 (first 32 bits of the fractional parts of the square roots of the first 8 primes). */
export const H0: readonly number[] = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

export const REG_NAMES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

const rotr = (x: number, n: number) => ((x >>> n) | (x << (32 - n))) >>> 0;
const add = (...xs: number[]) => xs.reduce((s, x) => (s + x) >>> 0, 0);

export const bigSigma0 = (a: number) => (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
export const bigSigma1 = (e: number) => (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
export const smallSigma0 = (x: number) => (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0;
export const smallSigma1 = (x: number) => (rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10)) >>> 0;
export const ch = (e: number, f: number, g: number) => ((e & f) ^ (~e & g)) >>> 0;
export const maj = (a: number, b: number, c: number) => ((a & b) ^ (a & c) ^ (b & c)) >>> 0;

export interface ScheduleStep {
  t: number;
  /** W[t]. For t < 16 it is a word of the block; else σ1(W[t-2]) + W[t-7] + σ0(W[t-15]) + W[t-16]. */
  w: number;
  /** Only for t >= 16 */
  s0?: number;
  s1?: number;
}

export interface RoundTrace {
  t: number;
  k: number;
  w: number;
  /** a..h before the round */
  before: number[];
  /** a..h after the round */
  after: number[];
  S1: number;
  ch: number;
  temp1: number;
  S0: number;
  maj: number;
  temp2: number;
}

export interface BlockTrace {
  index: number;
  /** The 64 bytes of this block */
  bytes: Uint8Array;
  schedule: ScheduleStep[];
  /** Hash value going into this block */
  hIn: number[];
  rounds: RoundTrace[];
  /** hIn[i] + final register i */
  hOut: number[];
}

export interface Sha256Trace {
  input: Uint8Array;
  /** Length of the message in bits (what gets written into the last 64 bits) */
  bitLength: number;
  /** Message + 0x80 + zeros + 64-bit length; a multiple of 64 bytes */
  padded: Uint8Array;
  /** Number of zero bytes added between 0x80 and the length */
  zeroBytes: number;
  blocks: BlockTrace[];
  digest: Uint8Array;
  hex: string;
}

const enc = new TextEncoder();
export const toBytes = (data: Uint8Array | string) => (typeof data === "string" ? enc.encode(data) : data);
export const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const hex32 = (x: number) => (x >>> 0).toString(16).padStart(8, "0");
export const bin32 = (x: number) => (x >>> 0).toString(2).padStart(32, "0");

export function sha256Pad(input: Uint8Array): { padded: Uint8Array; zeroBytes: number; bitLength: number } {
  const bitLength = input.length * 8;
  // message + 0x80 + zeros, so that length ≡ 56 (mod 64), then 8 bytes of length
  const zeroBytes = (64 + 56 - ((input.length + 1) % 64)) % 64;
  const total = input.length + 1 + zeroBytes + 8;
  const padded = new Uint8Array(total);
  padded.set(input);
  padded[input.length] = 0x80;
  const view = new DataView(padded.buffer);
  // 64-bit big-endian bit length (inputs here are far below 2^53 bits)
  view.setUint32(total - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(total - 4, bitLength >>> 0);
  return { padded, zeroBytes, bitLength };
}

export function sha256Trace(data: Uint8Array | string): Sha256Trace {
  const input = toBytes(data);
  const { padded, zeroBytes, bitLength } = sha256Pad(input);
  const view = new DataView(padded.buffer);
  let H = [...H0];
  const blocks: BlockTrace[] = [];
  for (let off = 0, index = 0; off < padded.length; off += 64, index++) {
    const W: number[] = new Array(64);
    const schedule: ScheduleStep[] = [];
    for (let t = 0; t < 16; t++) {
      W[t] = view.getUint32(off + t * 4);
      schedule.push({ t, w: W[t] });
    }
    for (let t = 16; t < 64; t++) {
      const s0 = smallSigma0(W[t - 15]);
      const s1 = smallSigma1(W[t - 2]);
      W[t] = add(s1, W[t - 7], s0, W[t - 16]);
      schedule.push({ t, w: W[t], s0, s1 });
    }
    let r = [...H];
    const rounds: RoundTrace[] = [];
    for (let t = 0; t < 64; t++) {
      const [a, b, c, d, e, f, g, h] = r;
      const S1 = bigSigma1(e);
      const chv = ch(e, f, g);
      const temp1 = add(h, S1, chv, K[t], W[t]);
      const S0 = bigSigma0(a);
      const majv = maj(a, b, c);
      const temp2 = add(S0, majv);
      const after = [add(temp1, temp2), a, b, c, add(d, temp1), e, f, g];
      rounds.push({ t, k: K[t], w: W[t], before: r, after, S1, ch: chv, temp1, S0, maj: majv, temp2 });
      r = after;
    }
    const hOut = H.map((x, i) => add(x, r[i]));
    blocks.push({ index, bytes: padded.slice(off, off + 64), schedule, hIn: H, rounds, hOut });
    H = hOut;
  }
  const digest = new Uint8Array(32);
  const dv = new DataView(digest.buffer);
  H.forEach((x, i) => dv.setUint32(i * 4, x));
  return { input, bitLength, padded, zeroBytes, blocks, digest, hex: toHex(digest) };
}

/** Fast, audited SHA-256 for everyday use. */
export const sha256Hex = (data: Uint8Array | string) => toHex(sha256(toBytes(data)));
export const sha256Bytes = (data: Uint8Array | string) => sha256(toBytes(data));

/** Number of bits that differ between two equal-length byte arrays. */
export function bitDiff(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    let x = a[i] ^ b[i];
    while (x) {
      n += x & 1;
      x >>= 1;
    }
  }
  return n;
}
