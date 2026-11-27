import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { base32 } from "@scure/base";

/*
 * BitTorrent v1 metadata, for real: bencode, .torrent files, piece hashes, info hash and magnet links.
 * No UI and no OS calls here. What this produces opens in any real torrent client (qBittorrent, Transmission).
 */

/* ------------------------------------------------------------------ */
/* Bencode                                                              */
/* ------------------------------------------------------------------ */

/** Bencoded value. Byte strings stay bytes (Uint8Array); dict keys are decoded as UTF-8. */
export type BValue = number | Uint8Array | BValue[] | BDict;
export interface BDict {
  [key: string]: BValue;
}

const enc = new TextEncoder();
const dec = new TextDecoder();
const utf8 = (s: string) => enc.encode(s);

export const isBytes = (v: unknown): v is Uint8Array => v instanceof Uint8Array;
export const isDict = (v: unknown): v is BDict =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Uint8Array);

function compareBytes(a: Uint8Array, b: Uint8Array) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/** Encode to canonical bencode (dict keys sorted by their raw bytes). Strings are encoded as UTF-8 byte strings. */
export function bencode(value: BValue | string): Uint8Array {
  const parts: Uint8Array[] = [];
  const push = (s: string) => parts.push(utf8(s));
  const walk = (v: BValue | string) => {
    if (typeof v === "string") v = utf8(v);
    if (typeof v === "number") {
      if (!Number.isSafeInteger(v)) throw new Error(`bencode: ${v} is not an integer`);
      push(`i${v}e`);
    } else if (isBytes(v)) {
      push(`${v.length}:`);
      parts.push(v);
    } else if (Array.isArray(v)) {
      push("l");
      v.forEach(walk);
      push("e");
    } else if (isDict(v)) {
      push("d");
      const keys = Object.keys(v)
        .map((k) => [k, utf8(k)] as const)
        .sort((a, b) => compareBytes(a[1], b[1]));
      for (const [k, kb] of keys) {
        if (v[k] === undefined) continue;
        push(`${kb.length}:`);
        parts.push(kb);
        walk(v[k]);
      }
      push("e");
    } else throw new Error("bencode: unsupported value");
  };
  walk(value);
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Where each dict value sits in the input, so callers can hash the exact bytes (e.g. the info dict). */
export interface Span {
  start: number;
  end: number; // exclusive
}

export interface DecodeResult {
  value: BValue;
  /** Byte ranges of the values of the top-level dict's keys. */
  spans: Record<string, Span>;
}

/** Decode bencode. Throws on malformed input or trailing bytes. */
export function bdecodeWithSpans(data: Uint8Array): DecodeResult {
  let pos = 0;
  const spans: Record<string, Span> = {};
  const fail = (msg: string): never => {
    throw new Error(`bencode: ${msg} at byte ${pos}`);
  };
  const readInt = (end: number) => {
    const s = dec.decode(data.subarray(pos, end));
    if (!/^(0|-?[1-9]\d*)$/.test(s)) fail(`bad integer "${s}"`);
    return Number(s);
  };
  const next = (depth: number): BValue => {
    if (depth > 64) fail("nested too deep");
    const c = data[pos];
    if (c === undefined) fail("unexpected end");
    if (c === 0x69 /* i */) {
      pos++;
      const end = data.indexOf(0x65, pos);
      if (end < 0) fail("unterminated integer");
      const n = readInt(end);
      pos = end + 1;
      return n;
    }
    if (c === 0x6c /* l */) {
      pos++;
      const list: BValue[] = [];
      while (data[pos] !== 0x65) list.push(next(depth + 1));
      pos++;
      return list;
    }
    if (c === 0x64 /* d */) {
      pos++;
      const dict: BDict = {};
      while (data[pos] !== 0x65) {
        if (data[pos] === undefined) fail("unterminated dict");
        const key = next(depth + 1);
        if (!isBytes(key)) fail("dict key is not a string");
        const k = dec.decode(key as Uint8Array);
        const start = pos;
        dict[k] = next(depth + 1);
        if (depth === 0) spans[k] = { start, end: pos };
      }
      pos++;
      return dict;
    }
    if (c >= 0x30 && c <= 0x39) {
      const colon = data.indexOf(0x3a, pos);
      if (colon < 0) fail("bad string length");
      const len = readInt(colon);
      const start = colon + 1;
      if (start + len > data.length) fail("string runs past the end");
      pos = start + len;
      return data.slice(start, start + len);
    }
    return fail(`unexpected byte 0x${c.toString(16)}`);
  };
  const value = next(0);
  if (pos !== data.length) fail("trailing data");
  return { value, spans };
}

export const bdecode = (data: Uint8Array): BValue => bdecodeWithSpans(data).value;

/* ------------------------------------------------------------------ */
/* .torrent files                                                       */
/* ------------------------------------------------------------------ */

export interface TorrentFileInput {
  /** Path inside the torrent, e.g. ["chapters", "01-intro.md"]. */
  path: string[];
  data: Uint8Array;
}

export interface CreateTorrentOptions {
  name: string;
  files: TorrentFileInput[];
  pieceLength: number;
  announce?: string;
  announceList?: string[][];
  comment?: string;
  createdBy?: string;
  /** Unix seconds. Fixed for deterministic output. */
  creationDate?: number;
  /** Force multi-file layout even for one file. */
  folder?: boolean;
  /**
   * Piece hashes to use instead of hashing `files` (for listings whose data is never served).
   * Then `files[i].data` may be empty and `lengths` gives the sizes.
   */
  fakeLengths?: number[];
  fakePieces?: Uint8Array;
}

export interface TorrentFile {
  path: string[];
  length: number;
  offset: number; // byte offset in the concatenated torrent data
}

export interface TorrentMeta {
  name: string;
  announce?: string;
  announceList: string[][];
  comment?: string;
  createdBy?: string;
  creationDate?: number;
  pieceLength: number;
  /** SHA-1 of each piece, lower-case hex. */
  pieces: string[];
  files: TorrentFile[];
  /** true when the info dict has a `files` list (a folder). */
  multiFile: boolean;
  length: number;
  /** SHA-1 of the bencoded info dict, lower-case hex: the torrent's identity. */
  infoHash: string;
  /** The exact bencoded info dict bytes that were hashed. */
  infoBytes: Uint8Array;
  info: BDict;
  /** Decoded top-level dict. */
  raw: BDict;
}

export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let len = 0;
  for (const c of chunks) len += c.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** SHA-1 of every piece of `data`, concatenated (20 bytes each), as in the `pieces` key. */
export function hashPieces(data: Uint8Array, pieceLength: number): Uint8Array {
  const count = Math.ceil(data.length / pieceLength);
  const out = new Uint8Array(count * 20);
  for (let i = 0; i < count; i++) out.set(sha1(data.subarray(i * pieceLength, (i + 1) * pieceLength)), i * 20);
  return out;
}

export function buildInfoDict(opts: CreateTorrentOptions): BDict {
  const lengths = opts.fakeLengths ?? opts.files.map((f) => f.data.length);
  const pieces = opts.fakePieces ?? hashPieces(concatBytes(opts.files.map((f) => f.data)), opts.pieceLength);
  const single = opts.files.length === 1 && !opts.folder;
  const info: BDict = { name: utf8(opts.name), "piece length": opts.pieceLength, pieces };
  if (single) info.length = lengths[0];
  else info.files = opts.files.map((f, i) => ({ length: lengths[i], path: f.path.map(utf8) }));
  return info;
}

/** Build a .torrent file. Same inputs, same bytes, same info hash. */
export function createTorrent(opts: CreateTorrentOptions): { bytes: Uint8Array; meta: TorrentMeta } {
  const top: BDict = { info: buildInfoDict(opts) };
  if (opts.announce) top.announce = utf8(opts.announce);
  if (opts.announceList) top["announce-list"] = opts.announceList.map((tier) => tier.map(utf8));
  if (opts.comment) top.comment = utf8(opts.comment);
  if (opts.createdBy) top["created by"] = utf8(opts.createdBy);
  if (opts.creationDate !== undefined) top["creation date"] = opts.creationDate;
  const bytes = bencode(top);
  return { bytes, meta: parseTorrent(bytes) };
}

const str = (v: BValue | undefined) => (isBytes(v) ? dec.decode(v) : undefined);

/** Read the fields of an info dict (from a .torrent or from metadata received over a magnet link). */
export function readInfo(info: BDict, infoBytes: Uint8Array) {
  const name = str(info.name);
  const pieceLength = info["piece length"];
  const pieces = info.pieces;
  if (name === undefined) throw new Error("info dict has no name");
  if (typeof pieceLength !== "number" || pieceLength <= 0) throw new Error("info dict has no piece length");
  if (!isBytes(pieces) || pieces.length % 20) throw new Error("info dict has no valid pieces");
  const files: TorrentFile[] = [];
  let offset = 0;
  let multiFile = false;
  if (Array.isArray(info.files)) {
    multiFile = true;
    for (const f of info.files) {
      if (!isDict(f) || typeof f.length !== "number" || !Array.isArray(f.path)) throw new Error("bad file entry");
      files.push({ path: f.path.map((p) => str(p) ?? "?"), length: f.length, offset });
      offset += f.length;
    }
  } else if (typeof info.length === "number") {
    files.push({ path: [name], length: info.length, offset: 0 });
    offset = info.length;
  } else throw new Error("info dict has neither length nor files");
  const hashes: string[] = [];
  for (let i = 0; i < pieces.length; i += 20) hashes.push(bytesToHex(pieces.subarray(i, i + 20)));
  if (hashes.length !== Math.ceil(offset / pieceLength)) throw new Error("piece count does not match the length");
  return { name, pieceLength, pieces: hashes, files, multiFile, length: offset, infoHash: infoHashOf(infoBytes) };
}

/** Info hash = SHA-1 of the bencoded info dictionary. */
export const infoHashOf = (infoBytes: Uint8Array) => bytesToHex(sha1(infoBytes));

export function parseTorrent(bytes: Uint8Array): TorrentMeta {
  const { value, spans } = bdecodeWithSpans(bytes);
  if (!isDict(value) || !isDict(value.info) || !spans.info) throw new Error("not a .torrent file (no info dict)");
  const infoBytes = bytes.slice(spans.info.start, spans.info.end);
  const fields = readInfo(value.info, infoBytes);
  const announceList = Array.isArray(value["announce-list"])
    ? value["announce-list"].map((tier) => (Array.isArray(tier) ? tier.map((t) => str(t) ?? "") : []))
    : [];
  return {
    ...fields,
    announce: str(value.announce),
    announceList,
    comment: str(value.comment),
    createdBy: str(value["created by"]),
    creationDate: typeof value["creation date"] === "number" ? value["creation date"] : undefined,
    infoBytes,
    info: value.info,
    raw: value,
  };
}

export function isTorrentBytes(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0x64) return false;
  try {
    parseTorrent(bytes);
    return true;
  } catch {
    return false;
  }
}

/** Byte range [start, end) of piece `index` in the concatenated data. */
export function pieceRange(meta: { pieceLength: number; length: number }, index: number): Span {
  const start = index * meta.pieceLength;
  return { start, end: Math.min(meta.length, start + meta.pieceLength) };
}

/** Which pieces a file touches. */
export function piecesOfFile(meta: { pieceLength: number }, file: TorrentFile): [number, number] {
  if (file.length === 0) return [Math.floor(file.offset / meta.pieceLength), Math.floor(file.offset / meta.pieceLength)];
  return [Math.floor(file.offset / meta.pieceLength), Math.floor((file.offset + file.length - 1) / meta.pieceLength)];
}

export const sha1Hex = (data: Uint8Array) => bytesToHex(sha1(data));

/** Does this piece match the hash in the torrent? This is the check that keeps bad peers out. */
export const verifyPiece = (meta: { pieces: string[] }, index: number, data: Uint8Array) =>
  sha1Hex(data) === meta.pieces[index];

/* ------------------------------------------------------------------ */
/* Magnet links                                                         */
/* ------------------------------------------------------------------ */

export interface Magnet {
  infoHash: string; // lower-case hex, 40 chars
  name?: string; // dn
  trackers: string[]; // tr
  length?: number; // xl
}

export function buildMagnet(m: Magnet): string {
  const parts = [`xt=urn:btih:${m.infoHash.toLowerCase()}`];
  if (m.name) parts.push(`dn=${encodeURIComponent(m.name)}`);
  if (m.length !== undefined) parts.push(`xl=${m.length}`);
  for (const t of m.trackers) parts.push(`tr=${encodeURIComponent(t)}`);
  return `magnet:?${parts.join("&")}`;
}

/** Parse a magnet URI. Accepts hex (40) and base32 (32) btih. Throws if it has no BitTorrent info hash. */
export function parseMagnet(uri: string): Magnet {
  const s = uri.trim();
  if (!s.toLowerCase().startsWith("magnet:?")) throw new Error("not a magnet link");
  const out: Magnet = { infoHash: "", trackers: [] };
  for (const pair of s.slice(8).split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const key = (eq < 0 ? pair : pair.slice(0, eq)).toLowerCase();
    const val = eq < 0 ? "" : decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, " "));
    if (key === "xt" && /^urn:btih:/i.test(val) && !out.infoHash) {
      const h = val.slice(9);
      if (/^[0-9a-f]{40}$/i.test(h)) out.infoHash = h.toLowerCase();
      else if (/^[a-z2-7]{32}$/i.test(h)) out.infoHash = bytesToHex(base32.decode(h.toUpperCase()));
      else throw new Error("magnet link has a malformed info hash");
    } else if (key === "dn") out.name = val;
    else if (key === "tr") out.trackers.push(val);
    else if (key === "xl" && /^\d+$/.test(val)) out.length = Number(val);
  }
  if (!out.infoHash) throw new Error("magnet link has no BitTorrent info hash (xt=urn:btih:...)");
  return out;
}

/** Magnet link for a parsed torrent. */
export const magnetFor = (meta: TorrentMeta) =>
  buildMagnet({
    infoHash: meta.infoHash,
    name: meta.name,
    trackers: meta.announce ? [meta.announce] : [],
  });

export { bytesToHex, hexToBytes };

/** "a94a8fe5 ccb19ba6 ..." groups for readable hashes. */
export const groupHex = (hex: string, size = 8) => hex.match(new RegExp(`.{1,${size}}`, "g"))?.join(" ") ?? hex;

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)} ${units[u]}`;
}
