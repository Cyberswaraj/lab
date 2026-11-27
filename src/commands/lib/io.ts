import type { CommandIO, Path } from "../../os/types";

/** Output kinds the terminal renders differently. "out" is stdout; the rest are styled stdout or stderr. */
export type OutKind = "out" | "err" | "info" | "dir" | "ok" | "bad" | "accent" | "muted" | "key";

/**
 * The terminal passes a richer IO than the shared CommandIO: binary output, styled text and quiet status lines
 * (stderr that isn't an error, like gpg's "gpg: ..." lines). Commands use the helpers below so they also work
 * with a plain CommandIO.
 */
export interface ExtIO extends CommandIO {
  stdinBytes?: Uint8Array;
  /** stdout goes to the screen (not a pipe or a file). */
  isTTY?: boolean;
  printBytes?(data: Uint8Array): void;
  styled?(text: string, kind: OutKind): void;
  info?(text: string): void;
}

export const ext = (io: CommandIO) => io as ExtIO;

export function info(io: CommandIO, text: string) {
  const e = ext(io);
  if (e.info) e.info(text);
  else io.error(text);
}

export function styled(io: CommandIO, text: string, kind: OutKind) {
  const e = ext(io);
  if (e.styled) e.styled(text, kind);
  else io.print(text);
}

export function printBytes(io: CommandIO, data: Uint8Array) {
  const e = ext(io);
  if (e.printBytes) e.printBytes(data);
  else io.print(bytesToText(data));
}

export function stdinBytes(io: CommandIO): Uint8Array | undefined {
  const e = ext(io);
  return e.stdinBytes ?? (io.stdin !== undefined ? new TextEncoder().encode(io.stdin) : undefined);
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Is this valid UTF-8 text without control characters (apart from tab/newline/CR)? */
export function isText(data: Uint8Array): boolean {
  try {
    const s = utf8.decode(data);
    // eslint-disable-next-line no-control-regex
    return !/[\x00-\x08\x0e-\x1f\x7f]/.test(s);
  } catch {
    return false;
  }
}

/**
 * Bytes as a terminal would show them: text as text, binary as the mojibake a real `cat` produces
 * (Latin-1 for high bytes, a replacement mark for control bytes), so encrypted files look like gibberish.
 */
export function bytesToText(data: Uint8Array): string {
  if (isText(data)) return utf8.decode(data);
  let s = "";
  for (const b of data) {
    if (b === 10 || b === 9 || (b >= 32 && b < 127)) s += String.fromCharCode(b);
    else if (b >= 0xa1 && b !== 0xad) s += String.fromCharCode(b);
    else s += "\ufffd";
  }
  return s;
}

/** Short POSIX-ish error text for a VFS exception ("No such file or directory"). */
export function errText(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  return m.includes(": ") ? m.slice(m.lastIndexOf(": ") + 2) : m;
}

/** Split argv into flags and operands. `--` ends flags. Short flags may be grouped (-la). */
export function splitFlags(args: string[]): { flags: Set<string>; operands: string[] } {
  const flags = new Set<string>();
  const operands: string[] = [];
  let done = false;
  for (const a of args) {
    if (done || a === "-" || !a.startsWith("-")) operands.push(a);
    else if (a === "--") done = true;
    else if (a.startsWith("--")) flags.add(a);
    else for (const c of a.slice(1)) flags.add("-" + c);
  }
  return { flags, operands };
}

/** Show a path the way the prompt does: ~ for the home folder. */
export function tildify(path: Path, home: Path): string {
  if (path === home) return "~";
  if (path.startsWith(home + "/")) return "~" + path.slice(home.length);
  return path;
}
