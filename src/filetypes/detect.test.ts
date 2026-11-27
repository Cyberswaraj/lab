import { describe, expect, it } from "vitest";
import { decodeLossy, hexRows, imageMime, looksLikeText } from "./detect";

const enc = new TextEncoder();

describe("looksLikeText", () => {
  it("accepts plain and non-ASCII UTF-8 text", () => {
    expect(looksLikeText(enc.encode("hello world\n"))).toBe(true);
    expect(looksLikeText(enc.encode("नमस्ते, ₹100 🔐"))).toBe(true);
    expect(looksLikeText(new Uint8Array())).toBe(true);
  });
  it("rejects binary", () => {
    expect(looksLikeText(new Uint8Array([0x85, 0x01, 0x0c, 0x03, 0x00, 0xff]))).toBe(false);
    expect(looksLikeText(new Uint8Array([0xc3, 0x28, 0x41]))).toBe(false); // invalid UTF-8
  });
  it("does not reject long text cut mid-character at the sample edge", () => {
    const long = enc.encode("a".repeat(8191) + "é" + "b".repeat(10));
    expect(looksLikeText(long)).toBe(true);
  });
});

describe("imageMime", () => {
  it("detects by magic bytes", () => {
    expect(imageMime("x", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe("image/png");
    expect(imageMime("x", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(imageMime("a.svg", enc.encode("<svg/>"))).toBe("image/svg+xml");
    expect(imageMime("a.txt", enc.encode("hello"))).toBeNull();
  });
});

describe("hexRows / decodeLossy", () => {
  it("formats a hexdump", () => {
    const rows = hexRows(enc.encode("ABCDEFGHIJKLMNOPQ\n"));
    expect(rows).toHaveLength(2);
    expect(rows[0].offset).toBe("00000000");
    expect(rows[0].hex[0]).toBe("41");
    expect(rows[1].offset).toBe("00000010");
    expect(rows[1].ascii).toBe("Q.");
  });
  it("makes binary visible as gibberish", () => {
    const s = decodeLossy(new Uint8Array([0x00, 0x41, 0xff]));
    expect(s).toBe("\u2400A\uFFFD");
  });
});
