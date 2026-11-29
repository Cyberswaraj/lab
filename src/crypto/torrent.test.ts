import { sha1 } from "@noble/hashes/legacy.js";
import { describe, expect, it } from "vitest";
import {
  bdecode,
  bencode,
  buildMagnet,
  bytesToHex,
  createTorrent,
  hashPieces,
  isTorrentBytes,
  parseMagnet,
  parseTorrent,
  verifyPiece,
  type BDict,
} from "./torrent";

const enc = new TextEncoder();
const dec = new TextDecoder();
const text = (b: Uint8Array) => dec.decode(b);

describe("bencode", () => {
  it("encodes the basic types like the spec", () => {
    expect(text(bencode(42))).toBe("i42e");
    expect(text(bencode(-3))).toBe("i-3e");
    expect(text(bencode("spam"))).toBe("4:spam");
    expect(text(bencode([enc.encode("spam"), 7]))).toBe("l4:spami7ee");
    // keys sorted by raw bytes, whatever the insertion order
    expect(text(bencode({ spam: enc.encode("eggs"), cow: enc.encode("moo") }))).toBe("d3:cow3:moo4:spam4:eggse");
  });

  it("round trips nested values byte for byte", () => {
    const src = "d4:infod5:filesld6:lengthi3e4:pathl1:a1:beee4:name3:dir12:piece lengthi16384ee4:listli0ei-12e0:e1:zi0ee";
    const bytes = enc.encode(src);
    expect(text(bencode(bdecode(bytes)))).toBe(src);
  });

  it("keeps binary strings as bytes", () => {
    const blob = new Uint8Array([0, 255, 58, 101, 1]);
    const back = bdecode(bencode({ b: blob })) as BDict;
    expect(Array.from(back.b as Uint8Array)).toEqual(Array.from(blob));
  });

  it("rejects malformed input", () => {
    for (const bad of ["i01e", "i-0e", "5:abc", "l", "d1:ai1e", "i1ex", "x"]) expect(() => bdecode(enc.encode(bad))).toThrow();
  });
});

describe(".torrent", () => {
  it("info hash = SHA-1 of the bencoded info dict (checked against Python hashlib)", () => {
    const { bytes, meta } = createTorrent({
      name: "a.txt",
      files: [{ path: ["a.txt"], data: enc.encode("hello") }],
      pieceLength: 16384,
      announce: "http://tracker.seedhaven.swaraj/announce",
      creationDate: 0,
    });
    expect(meta.infoHash).toBe("de3edc1dfa1958affac1dbdc8f34d4d6dac43f00");
    expect(meta.pieces).toEqual(["aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d"]);
    expect(bytesToHex(sha1(meta.infoBytes))).toBe(meta.infoHash);
    // the hashed bytes are exactly the encoded info value inside the file
    expect(text(meta.infoBytes)).toMatch(/^d6:lengthi5e4:name5:a.txt12:piece lengthi16384e6:pieces20:/);
    expect(isTorrentBytes(bytes)).toBe(true);
    expect(meta.multiFile).toBe(false);
  });

  it("multi-file torrents: offsets, pieces across file boundaries, deterministic bytes", () => {
    const a = new Uint8Array(10).fill(1);
    const b = new Uint8Array(7).fill(2);
    const opts = { name: "set", files: [{ path: ["x", "a.bin"], data: a }, { path: ["b.bin"], data: b }], pieceLength: 8, creationDate: 1 };
    const one = createTorrent(opts);
    const two = createTorrent(opts);
    expect(bytesToHex(one.bytes)).toBe(bytesToHex(two.bytes));
    const meta = parseTorrent(one.bytes);
    expect(meta.multiFile).toBe(true);
    expect(meta.length).toBe(17);
    expect(meta.files.map((f) => [f.path.join("/"), f.offset, f.length])).toEqual([
      ["x/a.bin", 0, 10],
      ["b.bin", 10, 7],
    ]);
    expect(meta.pieces.length).toBe(3);
    const all = new Uint8Array([...a, ...b]);
    expect(bytesToHex(hashPieces(all, 8))).toBe(meta.pieces.join(""));
    expect(verifyPiece(meta, 1, all.subarray(8, 16))).toBe(true);
    const bad = all.slice(8, 16);
    bad[0] ^= 1;
    expect(verifyPiece(meta, 1, bad)).toBe(false);
  });

  it("changing anything in the info dict changes the info hash", () => {
    const base = { name: "n", files: [{ path: ["n"], data: enc.encode("abc") }], pieceLength: 4 };
    const h1 = createTorrent(base).meta.infoHash;
    const h2 = createTorrent({ ...base, name: "m" }).meta.infoHash;
    const h3 = createTorrent({ ...base, comment: "only outside info" }).meta.infoHash;
    expect(h1).not.toBe(h2);
    expect(h3).toBe(h1);
  });
});

describe("magnet links", () => {
  const hash = "de3edc1dfa1958affac1dbdc8f34d4d6dac43f00";

  it("builds and parses back", () => {
    const uri = buildMagnet({ infoHash: hash, name: "Freedom Tech Handbook", trackers: ["http://t.swaraj/a?x=1"], length: 5 });
    expect(uri).toBe(`magnet:?xt=urn:btih:${hash}&dn=Freedom%20Tech%20Handbook&xl=5&tr=http%3A%2F%2Ft.swaraj%2Fa%3Fx%3D1`);
    expect(parseMagnet(uri)).toEqual({ infoHash: hash, name: "Freedom Tech Handbook", trackers: ["http://t.swaraj/a?x=1"], length: 5 });
  });

  it("accepts upper-case hex and base32 info hashes", () => {
    expect(parseMagnet(`magnet:?xt=urn:btih:${hash.toUpperCase()}`).infoHash).toBe(hash);
    expect(parseMagnet("magnet:?xt=urn:btih:3Y7NYHP2DFMK76WB3POI6NGU23NMIPYA&dn=a+b").infoHash).toBe(hash);
    expect(parseMagnet("magnet:?xt=urn:btih:3Y7NYHP2DFMK76WB3POI6NGU23NMIPYA&dn=a+b").name).toBe("a b");
  });

  it("rejects links without a valid info hash", () => {
    expect(() => parseMagnet("http://x")).toThrow();
    expect(() => parseMagnet("magnet:?dn=x")).toThrow();
    expect(() => parseMagnet("magnet:?xt=urn:btih:1234")).toThrow();
  });
});
