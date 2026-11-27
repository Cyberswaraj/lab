/* Byte-level helpers for the generic file types (text / image / binary). No React, unit-tested. */

const TEXT_EXT = /\.(txt|md|asc|sig|pub|key|csv|json|log|sha256|sum|html|css|js|ts|xml|yml|yaml|toml|ini|conf|sh|py)$/i;

/** True when the bytes look like readable UTF-8 text (no NUL, few control characters, valid UTF-8). */
export function looksLikeText(data: Uint8Array): boolean {
  if (data.length === 0) return true;
  const sample = data.subarray(0, 8192);
  let control = 0;
  for (const b of sample) {
    if (b === 0) return false;
    if (b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 12 && b !== 27) control++;
  }
  if (control / sample.length > 0.02) return false;
  try {
    // A sample may cut a multi-byte character in half: trim up to 3 trailing bytes before validating.
    let end = sample.length;
    if (sample.length < data.length) while (end > sample.length - 4 && (sample[end - 1] & 0xc0) === 0x80) end--;
    if (sample.length < data.length && end > 0 && sample[end - 1] >= 0xc0) end--;
    new TextDecoder("utf-8", { fatal: true }).decode(sample.subarray(0, end));
    return true;
  } catch {
    return false;
  }
}

export const hasTextExtension = (path: string) => TEXT_EXT.test(path);

export type ImageMime = "image/png" | "image/jpeg" | "image/gif" | "image/webp" | "image/svg+xml";

/** Detect an image by its magic bytes (or .svg). */
export function imageMime(path: string, data: Uint8Array): ImageMime | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((b, k) => data[i + k] === b);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (/\.svg$/i.test(path) && looksLikeText(data)) return "image/svg+xml";
  return null;
}

/** Decode bytes as text the way a naive editor would: invalid bytes become U+FFFD, control bytes become symbols. */
export function decodeLossy(data: Uint8Array): string {
  const text = new TextDecoder("utf-8").decode(data);
  // Show C0 control characters (except tab / newline / CR) as visible Unicode "control pictures".
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, (c) => String.fromCharCode(0x2400 + c.charCodeAt(0)));
}

export interface HexRow {
  offset: string; // "00000010"
  hex: string[]; // up to 16 "4f"
  ascii: string; // printable ASCII, "." otherwise
}

/** Classic hexdump rows (16 bytes each) for bytes [start, end). */
export function hexRows(data: Uint8Array, start = 0, end = data.length): HexRow[] {
  const rows: HexRow[] = [];
  for (let i = start; i < Math.min(end, data.length); i += 16) {
    const chunk = data.subarray(i, Math.min(i + 16, end, data.length));
    rows.push({
      offset: i.toString(16).padStart(8, "0"),
      hex: Array.from(chunk, (b) => b.toString(16).padStart(2, "0")),
      ascii: Array.from(chunk, (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : ".")).join(""),
    });
  }
  return rows;
}
