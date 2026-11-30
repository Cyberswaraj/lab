import { describe, expect, it } from "vitest";
import { PROTEST_PHOTO_BASE64 } from "../content/privacy/photo";
import { formatGps, hasMetadata, readMetadata, stripMetadata } from "./exif";

const photo = Uint8Array.from(atob(PROTEST_PHOTO_BASE64), (c) => c.charCodeAt(0));

describe("photo metadata", () => {
  it("reads what the camera wrote", () => {
    const m = readMetadata(photo)!;
    expect(m).toMatchObject({ make: "Google", model: "Pixel 8", artist: "Meera Nair", serial: "38211FDJG004KX", taken: "2026-11-15 16:42:10 +05:30" });
    expect(formatGps(m.gps!)).toBe("12.97717° N, 77.57783° E");
    expect(m.gps!.altitude).toBe(921);
  });

  it("strips every metadata segment but keeps the image data", () => {
    const clean = stripMetadata(photo);
    const m = readMetadata(clean)!;
    expect(hasMetadata(m)).toBe(false);
    expect(m.gps).toBeUndefined();
    expect(m.model).toBeUndefined();
    const tail = (d: Uint8Array) => Array.from(d.subarray(d.length - 4096));
    expect(tail(clean)).toEqual(tail(photo));
    expect(photo.length - clean.length).toBeGreaterThan(400);
    expect(stripMetadata(clean)).toEqual(clean);
  });

  it("rejects bytes that are not a JPEG", () => {
    expect(readMetadata(new TextEncoder().encode("hello"))).toBeNull();
    expect(() => stripMetadata(new Uint8Array([0x89, 0x50]))).toThrow();
  });
});
