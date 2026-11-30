/* Reads and strips JPEG metadata (EXIF in APP1, plus XMP, IPTC and comments). Pure, unit-tested. */

export interface PhotoMetadata {
  make?: string;
  model?: string;
  software?: string;
  taken?: string; // "2026-11-15 16:42:10 +05:30"
  artist?: string;
  serial?: string;
  gps?: { lat: number; lon: number; altitude?: number };
  /** Number of metadata segments (APP1-APP15, COM) in the file. */
  segments: number;
}

interface Segment {
  marker: number;
  start: number; // offset of 0xFF
  end: number; // offset after the segment
}

/** Header segments before the image data (SOS). Returns null when the bytes are not a JPEG. */
function segments(data: Uint8Array): { list: Segment[]; dataStart: number } | null {
  if (data[0] !== 0xff || data[1] !== 0xd8) return null;
  const list: Segment[] = [];
  let i = 2;
  while (i + 4 <= data.length && data[i] === 0xff) {
    const marker = data[i + 1];
    if (marker === 0xda || marker === 0xd9) return { list, dataStart: i };
    const len = (data[i + 2] << 8) | data[i + 3];
    if (len < 2 || i + 2 + len > data.length) return null;
    list.push({ marker, start: i, end: i + 2 + len });
    i += 2 + len;
  }
  return { list, dataStart: i };
}

/** APP1..APP15 and COM carry metadata. APP0 (JFIF) only holds the pixel density; keep it. */
const isMetadata = (marker: number) => (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;

export const isJpeg = (data: Uint8Array) => segments(data) !== null;

export function readMetadata(data: Uint8Array): PhotoMetadata | null {
  const parsed = segments(data);
  if (!parsed) return null;
  const meta: PhotoMetadata = { segments: parsed.list.filter((s) => isMetadata(s.marker)).length };
  const exif = parsed.list.find((s) => s.marker === 0xe1 && ascii(data, s.start + 4, 6) === "Exif\0\0");
  if (exif) {
    try {
      readExif(data.subarray(exif.start + 10, exif.end), meta);
    } catch {
      // Malformed EXIF: still report that metadata is present.
    }
  }
  return meta;
}

/** A copy with every metadata segment removed. The image data is untouched. */
export function stripMetadata(data: Uint8Array): Uint8Array {
  const parsed = segments(data);
  if (!parsed) throw new Error("not a JPEG file");
  const keep = [data.subarray(0, 2)];
  for (const s of parsed.list) if (!isMetadata(s.marker)) keep.push(data.subarray(s.start, s.end));
  keep.push(data.subarray(parsed.dataStart));
  const out = new Uint8Array(keep.reduce((n, k) => n + k.length, 0));
  let o = 0;
  for (const k of keep) {
    out.set(k, o);
    o += k.length;
  }
  return out;
}

export const hasMetadata = (m: PhotoMetadata | null) => !!m && m.segments > 0;

function ascii(d: Uint8Array, start: number, len: number) {
  let s = "";
  for (let i = start; i < start + len && i < d.length; i++) s += String.fromCharCode(d[i]);
  return s;
}

function readExif(t: Uint8Array, meta: PhotoMetadata) {
  const le = t[0] === 0x49;
  const u16 = (o: number) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o: number) => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16)) + t[o + 3] * 2 ** 24 : t[o] * 2 ** 24 + ((t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]));
  if (u16(2) !== 42) throw new Error("bad TIFF header");
  const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

  type Value = { type: number; count: number; at: number };
  const ifd = (offset: number): Map<number, Value> => {
    const map = new Map<number, Value>();
    if (offset + 2 > t.length) return map;
    const n = u16(offset);
    for (let k = 0; k < n; k++) {
      const e = offset + 2 + k * 12;
      if (e + 12 > t.length) break;
      const type = u16(e + 2);
      const count = u32(e + 4);
      const size = (SIZE[type] ?? 1) * count;
      map.set(u16(e), { type, count, at: size <= 4 ? e + 8 : u32(e + 8) });
    }
    return map;
  };
  const str = (v?: Value) => (v && v.type === 2 ? ascii(t, v.at, v.count).replace(/\0+$/, "").trim() || undefined : undefined);
  const num = (v?: Value) => (v ? (v.type === 3 ? u16(v.at) : u32(v.at)) : undefined);
  const rat = (v: Value, i: number) => {
    const d = u32(v.at + i * 8 + 4);
    return d ? u32(v.at + i * 8) / d : 0;
  };

  const ifd0 = ifd(u32(4));
  meta.make = str(ifd0.get(0x010f));
  meta.model = str(ifd0.get(0x0110));
  meta.software = str(ifd0.get(0x0131));
  meta.artist = str(ifd0.get(0x013b));
  let taken = str(ifd0.get(0x0132));
  const exifPtr = num(ifd0.get(0x8769));
  if (exifPtr !== undefined) {
    const sub = ifd(exifPtr);
    taken = str(sub.get(0x9003)) ?? taken;
    const offset = str(sub.get(0x9011));
    if (taken && offset) taken += " " + offset;
    meta.serial = str(sub.get(0xa431));
  }
  if (taken) meta.taken = taken.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3");
  const gpsPtr = num(ifd0.get(0x8825));
  if (gpsPtr !== undefined) {
    const g = ifd(gpsPtr);
    const lat = g.get(0x0002), lon = g.get(0x0004);
    if (lat && lon && lat.type === 5 && lon.type === 5) {
      const deg = (v: Value) => rat(v, 0) + rat(v, 1) / 60 + rat(v, 2) / 3600;
      const sign = (ref: string | undefined, neg: string) => (ref === neg ? -1 : 1);
      const alt = g.get(0x0006);
      meta.gps = {
        lat: sign(str(g.get(0x0001)), "S") * deg(lat),
        lon: sign(str(g.get(0x0003)), "W") * deg(lon),
        altitude: alt && alt.type === 5 ? rat(alt, 0) : undefined,
      };
    }
  }
}

/** 12.97717° N, 77.57783° E */
export const formatGps = ({ lat, lon }: { lat: number; lon: number }) =>
  `${Math.abs(lat).toFixed(5)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(5)}° ${lon < 0 ? "W" : "E"}`;
