import { sha256 } from "@noble/hashes/sha2.js";
import { describe, expect, it } from "vitest";
import { bitDiff, sha256Hex, sha256Pad, sha256Trace, toHex } from "./sha256-trace";

const enc = new TextEncoder();

describe("sha256Trace", () => {
  it("matches the FIPS 180-4 vectors", () => {
    expect(sha256Trace("abc").hex).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Trace("").hex).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Trace("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq").hex).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });

  it("equals @noble/hashes for many lengths, incl. block boundaries and multi-block inputs", () => {
    for (let len = 0; len <= 300; len++) {
      const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + len) & 0xff);
      expect(sha256Trace(bytes).hex, `len ${len}`).toBe(toHex(sha256(bytes)));
    }
    const text = "The quick brown fox jumps over the lazy dog. ".repeat(40) + "नमस्ते 🔐";
    expect(sha256Trace(text).hex).toBe(toHex(sha256(enc.encode(text))));
    expect(sha256Hex(text)).toBe(sha256Trace(text).hex);
  });

  it("records padding, blocks, schedule and rounds", () => {
    const t = sha256Trace("abc");
    expect(t.bitLength).toBe(24);
    expect(t.padded.length).toBe(64);
    expect(t.padded[3]).toBe(0x80);
    expect(t.padded[63]).toBe(24);
    expect(t.zeroBytes).toBe(52);
    expect(t.blocks).toHaveLength(1);
    const b = t.blocks[0];
    expect(b.schedule).toHaveLength(64);
    expect(b.schedule[0].w).toBe(0x61626380);
    expect(b.rounds).toHaveLength(64);
    // Known values from the FIPS 180-4 worked example for "abc"
    expect(b.rounds[0].after[0]).toBe(0x5d6aebcd);
    expect(b.rounds[0].after[4]).toBe(0xfa2a4622);
    expect(b.rounds[63].after[0]).toBe(0x506e3058);
    expect(b.rounds[1].before).toEqual(b.rounds[0].after);

    expect(sha256Trace("x".repeat(55)).blocks).toHaveLength(1);
    expect(sha256Trace("x".repeat(56)).blocks).toHaveLength(2);
    expect(sha256Trace("x".repeat(64)).blocks).toHaveLength(2);
    expect(sha256Trace("x".repeat(120)).blocks).toHaveLength(3);
    const p = sha256Pad(enc.encode("x".repeat(56)));
    expect(p.padded.length).toBe(128);
    expect(p.zeroBytes).toBe(63);
  });

  it("counts differing bits", () => {
    expect(bitDiff(Uint8Array.of(0, 0xff), Uint8Array.of(1, 0x0f))).toBe(5);
  });
});
