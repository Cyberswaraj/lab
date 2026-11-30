#!/usr/bin/env node
/*
 * Builds the Privacy 101 protest photo: a JPEG with real EXIF metadata (camera, time, GPS, owner).
 *
 *   node scripts/privacy-photo-generate.mjs
 *
 * Renders scripts/privacy-photo-scene.html with the Playwright headless shell, encodes it with ffmpeg, inserts an
 * APP1 Exif segment written here (independently of src/privacy/exif.ts, which only reads and strips), and writes
 * src/content/privacy/photo.ts (committed).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const work = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "privacy-photo-"));
const pw = "/opt/playwright";
const shellDir = readdirSync(pw).find((d) => d.startsWith("chromium_headless_shell-"));
const shell = join(pw, shellDir, "chrome-headless-shell-linux64/chrome-headless-shell");
execFileSync(shell, ["--no-sandbox", "--hide-scrollbars", "--window-size=960,640", `--screenshot=${work}/scene.png`,
  `file://${join(root, "scripts/privacy-photo-scene.html")}`], { stdio: "ignore", timeout: 40_000 });
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", `${work}/scene.png`, "-q:v", "5", `${work}/scene.jpg`]);
const plain = readFileSync(`${work}/scene.jpg`);

/* ---- TIFF/EXIF writer (big-endian "MM") ---- */
const ASCII = 2, SHORT = 3, LONG = 4, RATIONAL = 5;
const ascii = (s) => ({ type: ASCII, bytes: Buffer.from(s + "\0", "latin1"), count: s.length + 1 });
const short = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return { type: SHORT, bytes: b, count: 1 }; };
const long = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return { type: LONG, bytes: b, count: 1 }; };
const rationals = (...pairs) => {
  const b = Buffer.alloc(8 * pairs.length);
  pairs.forEach(([n, d], i) => { b.writeUInt32BE(n, i * 8); b.writeUInt32BE(d, i * 8 + 4); });
  return { type: RATIONAL, bytes: b, count: pairs.length };
};
const bytes = (arr) => ({ type: 1, bytes: Buffer.from(arr), count: arr.length });

/** Lays out IFDs one after another. Each IFD: entries sorted by tag; values > 4 bytes go after the IFD. */
function buildTiff(ifds) {
  // ifds: [{ name, entries: [[tag, value | {pointer: name}]] }], first one is IFD0.
  const offsets = {};
  let pos = 8;
  for (const ifd of ifds) {
    offsets[ifd.name] = pos;
    const extra = ifd.entries.reduce((n, [, v]) => n + (v.pointer || v.bytes.length <= 4 ? 0 : v.bytes.length + (v.bytes.length & 1)), 0);
    pos += 2 + ifd.entries.length * 12 + 4 + extra;
  }
  const out = Buffer.alloc(pos);
  out.write("MM", 0, "latin1"); out.writeUInt16BE(42, 2); out.writeUInt32BE(8, 4);
  for (const ifd of ifds) {
    let p = offsets[ifd.name];
    const entries = [...ifd.entries].sort((a, b) => a[0] - b[0]);
    let data = p + 2 + entries.length * 12 + 4;
    out.writeUInt16BE(entries.length, p); p += 2;
    for (const [tag, v] of entries) {
      const val = v.pointer ? long(offsets[v.pointer]) : v;
      out.writeUInt16BE(tag, p); out.writeUInt16BE(val.type, p + 2); out.writeUInt32BE(val.count, p + 4);
      if (val.bytes.length <= 4) val.bytes.copy(out, p + 8);
      else { out.writeUInt32BE(data, p + 8); val.bytes.copy(out, data); data += val.bytes.length + (val.bytes.length & 1); }
      p += 12;
    }
    out.writeUInt32BE(0, p); // no next IFD
  }
  return out;
}

const tiff = buildTiff([
  { name: "ifd0", entries: [
    [0x010f, ascii("Google")], // Make
    [0x0110, ascii("Pixel 8")], // Model
    [0x0112, short(1)], // Orientation
    [0x0131, ascii("HDR+ 1.0.640331627zd")], // Software
    [0x0132, ascii("2026:11:15 16:42:10")], // DateTime
    [0x013b, ascii("Meera Nair")], // Artist
    [0x8769, { pointer: "exif" }],
    [0x8825, { pointer: "gps" }],
  ] },
  { name: "exif", entries: [
    [0x9003, ascii("2026:11:15 16:42:10")], // DateTimeOriginal
    [0x9011, ascii("+05:30")], // OffsetTimeOriginal
    [0xa431, ascii("38211FDJG004KX")], // BodySerialNumber
    [0xa002, long(960)], [0xa003, long(640)], // PixelXDimension / PixelYDimension
  ] },
  { name: "gps", entries: [
    [0x0000, bytes([2, 3, 0, 0])], // GPSVersionID
    [0x0001, ascii("N")], [0x0002, rationals([12, 1], [58, 1], [3780, 100])], // 12°58'37.80" N
    [0x0003, ascii("E")], [0x0004, rationals([77, 1], [34, 1], [4020, 100])], // 77°34'40.20" E
    [0x0006, rationals([92100, 100])], // altitude 921 m
  ] },
]);
const app1Body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.alloc(2), app1Body]);
app1.writeUInt16BE(app1Body.length + 2, 2);

// Insert right after SOI, dropping ffmpeg's JFIF APP0 so APP1 Exif is first, like a phone camera's file.
let i = 2;
const segs = [];
while (plain[i] === 0xff && plain[i + 1] !== 0xda) {
  const len = plain.readUInt16BE(i + 2);
  if (plain[i + 1] !== 0xe0) segs.push(plain.subarray(i, i + 2 + len));
  i += 2 + len;
}
const jpeg = Buffer.concat([plain.subarray(0, 2), app1, ...segs, plain.subarray(i)]);

const outDir = join(root, "src/content/privacy");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "photo.ts"), `/* Generated by scripts/privacy-photo-generate.mjs. Do not edit. */
/** A phone photo of a (fictional) river protest, with the EXIF metadata a phone camera writes. */
export const PROTEST_PHOTO_NAME = "IMG_20261115_164210.jpg";
export const PROTEST_PHOTO_BASE64 =
  "${jpeg.toString("base64")}";
`);
console.log(`photo: ${jpeg.length} bytes (exif ${app1.length})`);
