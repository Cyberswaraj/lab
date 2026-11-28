import { bech32 } from "@scure/base";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

/*
 * NIP-19 bech32 encodings: npub/nsec/note (32 bytes) and nprofile/nevent (TLV with relay hints).
 */

export type Nip19 =
  | { type: "npub" | "nsec" | "note"; hex: string }
  | { type: "nprofile"; hex: string; relays: string[] }
  | { type: "nevent"; hex: string; relays: string[]; author?: string; kind?: number };

const LIMIT = 5000;
const enc = (hrp: string, bytes: Uint8Array) => bech32.encode(hrp, bech32.toWords(bytes), LIMIT);

export const npubEncode = (hex: string) => enc("npub", hexToBytes(hex));
export const nsecEncode = (hex: string) => enc("nsec", hexToBytes(hex));
export const noteEncode = (hex: string) => enc("note", hexToBytes(hex));

function tlv(entries: [number, Uint8Array][]): Uint8Array {
  const out: number[] = [];
  for (const [t, v] of entries) out.push(t, v.length, ...v);
  return Uint8Array.from(out);
}

export function nprofileEncode(hex: string, relays: string[] = []): string {
  return enc("nprofile", tlv([[0, hexToBytes(hex)], ...relays.map((r) => [1, utf8ToBytes(r)] as [number, Uint8Array])]));
}

export function neventEncode(id: string, relays: string[] = [], author?: string): string {
  const entries: [number, Uint8Array][] = [[0, hexToBytes(id)], ...relays.map((r) => [1, utf8ToBytes(r)] as [number, Uint8Array])];
  if (author) entries.push([2, hexToBytes(author)]);
  return enc("nevent", tlv(entries));
}

export function nip19Decode(s: string): Nip19 {
  const { prefix, words } = bech32.decode(s.trim() as `${string}1${string}`, LIMIT);
  const data = bech32.fromWords(words);
  if (prefix === "npub" || prefix === "nsec" || prefix === "note") return { type: prefix, hex: bytesToHex(data) };
  if (prefix === "nprofile" || prefix === "nevent") {
    let hex = "";
    const relays: string[] = [];
    let author: string | undefined;
    let kind: number | undefined;
    for (let i = 0; i + 2 <= data.length; ) {
      const t = data[i];
      const len = data[i + 1];
      const v = data.slice(i + 2, i + 2 + len);
      if (t === 0) hex = bytesToHex(v);
      else if (t === 1) relays.push(new TextDecoder().decode(v));
      else if (t === 2) author = bytesToHex(v);
      else if (t === 3) kind = new DataView(v.buffer, v.byteOffset).getUint32(0);
      i += 2 + len;
    }
    return prefix === "nprofile" ? { type: "nprofile", hex, relays } : { type: "nevent", hex, relays, author, kind };
  }
  throw new Error(`unsupported NIP-19 prefix ${prefix}`);
}

/** A pubkey from hex, npub or nprofile; undefined if it isn't one. */
export function toPubkeyHex(s: string): string | undefined {
  const t = s.trim().replace(/^nostr:/, "");
  if (/^[0-9a-f]{64}$/i.test(t)) return t.toLowerCase();
  try {
    const d = nip19Decode(t);
    if (d.type === "npub" || d.type === "nprofile") return d.hex;
  } catch {
    /* not bech32 */
  }
  return undefined;
}

/** "npub1abcd…wxyz" for display. */
export const shortNpub = (hex: string) => {
  const n = npubEncode(hex);
  return `${n.slice(0, 10)}…${n.slice(-4)}`;
};
