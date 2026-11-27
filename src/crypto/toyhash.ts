/*
 * The "toy hash": a hash function small enough to compute by hand.
 *
 *   start with 7
 *   for every byte of the input:   number = number × 31 + byte, then keep only the last three digits
 *   the hash is the final number, written with three digits ("042")
 *
 * Same input, same output, every time. Order matters ("ab" ≠ "ba"). But there are only 1000 possible outputs,
 * so different inputs with the same hash (collisions) are easy to find. That is what SHA-256 fixes.
 */

export const TOY_START = 7;
export const TOY_MULT = 31;
export const TOY_MOD = 1000;
export const TOY_DIGITS = 3;

export interface ToyStep {
  /** Index of the byte in the input. */
  index: number;
  /** The character this byte belongs to (multi-byte characters repeat it). */
  char: string;
  byte: number;
  before: number;
  /** before × 31 */
  multiplied: number;
  /** before × 31 + byte */
  added: number;
  /** added mod 1000: the new running number */
  after: number;
}

export interface ToyTrace {
  input: string;
  bytes: Uint8Array;
  steps: ToyStep[];
  value: number;
  digest: string;
}

const enc = new TextEncoder();

export const formatToy = (n: number) => String(n).padStart(TOY_DIGITS, "0");

export function toyHashTrace(input: string): ToyTrace {
  const steps: ToyStep[] = [];
  let state = TOY_START;
  let index = 0;
  const allBytes: number[] = [];
  for (const char of input) {
    for (const byte of enc.encode(char)) {
      const multiplied = state * TOY_MULT;
      const added = multiplied + byte;
      const after = added % TOY_MOD;
      steps.push({ index: index++, char, byte, before: state, multiplied, added, after });
      allBytes.push(byte);
      state = after;
    }
  }
  return { input, bytes: Uint8Array.from(allBytes), steps, value: state, digest: formatToy(state) };
}

export function toyHashValue(input: string): number {
  let state = TOY_START;
  for (const b of enc.encode(input)) state = (state * TOY_MULT + b) % TOY_MOD;
  return state;
}

export const toyHash = (input: string): string => formatToy(toyHashValue(input));

const ALPHA = "abcdefghijklmnopqrstuvwxyz";

/**
 * Find other lowercase words (1..maxLen letters) with the same toy hash as `target`, shortest first.
 * Returns the matches and how many words were tried.
 */
export function findToyCollisions(
  target: string,
  opts: { limit?: number; maxLen?: number } = {},
): { matches: string[]; tried: number } {
  const limit = opts.limit ?? 10;
  const maxLen = opts.maxLen ?? 4;
  const want = toyHashValue(target);
  const matches: string[] = [];
  let tried = 0;
  // Depth-first per length with the running state, so each word costs one step.
  const codes = [...ALPHA].map((c) => c.charCodeAt(0));
  for (let len = 1; len <= maxLen && matches.length < limit; len++) {
    const buf: number[] = new Array(len);
    const walk = (pos: number, state: number): void => {
      if (matches.length >= limit) return;
      if (pos === len) {
        tried++;
        if (state === want) {
          const w = String.fromCharCode(...buf);
          if (w !== target) matches.push(w);
        }
        return;
      }
      for (const c of codes) {
        buf[pos] = c;
        walk(pos + 1, (state * TOY_MULT + c) % TOY_MOD);
        if (matches.length >= limit) return;
      }
    };
    walk(0, TOY_START);
  }
  return { matches, tried };
}
