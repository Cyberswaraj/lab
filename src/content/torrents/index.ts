import { createTorrent, magnetFor, type TorrentFileInput, type TorrentMeta } from "../../crypto/torrent";
import { handbookFiles } from "./handbook";
import { prng, prngBytes } from "./prng";

/*
 * Everything SeedHaven lists and the simulated swarm serves. Content is generated in code from fixed seeds and a
 * fixed creation date, so every .torrent (and so every info hash) is the same on every laptop.
 * "Healthy" items have real data behind them; "dead" items have no seeders (their pieces are never served).
 */

const enc = new TextEncoder();
export const ANNOUNCE = "http://tracker.seedhaven.swaraj:6969/announce";
const CREATED = Date.UTC(2026, 10, 1, 6, 30) / 1000; // fixed: 1 Nov 2026
const CREATED_BY = "SeedHaven maker 1.0";

export type Category = "Books" | "Software" | "Images" | "Video" | "Audio" | "Data";

export interface CatalogItem {
  id: string; // URL slug
  title: string;
  category: Category;
  uploader: string;
  trusted: boolean;
  uploaded: string; // YYYY-MM-DD
  seeders: number;
  leechers: number;
  description: string;
  /** Data the swarm serves. Dead torrents have none. */
  healthy: boolean;
  /** Suggested in lesson 4 for the magnet part. */
  magnetDemo?: boolean;
}

export interface BuiltTorrent {
  item: CatalogItem;
  bytes: Uint8Array; // the .torrent file
  meta: TorrentMeta;
  magnet: string;
  fileName: string; // "Freedom Tech Handbook.torrent"
  /** Concatenated content (empty for dead torrents). */
  data: Uint8Array;
}

/* ---------- generated content ---------- */

function linuxFiles(): TorrentFileInput[] {
  const iso = prngBytes(0x5a5a1, 1024 * 1024);
  // ISO 9660 primary volume descriptor at sector 16 (byte 0x8000), so `file`-style tools would recognise it.
  iso.fill(0, 0, 0x8000);
  const boot = enc.encode("SWARAJ LINUX 1.0 LIVE - boot sector (lab mock, not a real OS)\n");
  iso.set(boot, 0x40);
  const pvd = new Uint8Array(2048).fill(0x20);
  pvd[0] = 1;
  pvd.set(enc.encode("CD001"), 1);
  pvd[6] = 1;
  pvd.set(enc.encode("LINUX"), 8);
  pvd.set(enc.encode("SWARAJ_LINUX_1_0_AMD64"), 40);
  iso.set(pvd, 0x8000);
  const readme = `Swaraj Linux 1.0 (amd64, live image)
====================================

A tiny live system for the Cyberswaraj Lab. In the lab this image is a mock: 1 MiB of
seeded pseudo-random bytes with an ISO 9660 header, made so the torrent is the same everywhere.

Shared by many volunteers over BitTorrent. Your client checks every piece against the
SHA-1 list in the torrent, so it doesn't matter which peer sent you which piece.

License: MIT (the lab) / CC0 (this text).
`;
  return [
    { path: ["swaraj-linux-1.0-amd64.iso"], data: iso },
    { path: ["README.txt"], data: enc.encode(readme) },
  ];
}

function wallpaperSvg(seed: number, title: string): string {
  const r = prng(seed);
  const hue = ["#e6391a", "#ffb347", "#c22e12", "#7fc8a9"];
  const bands: string[] = [];
  for (let i = 0; i < 46; i++) {
    const y = 120 + i * 18 + r() * 10;
    let d = `M0 ${y.toFixed(1)}`;
    for (let x = 0; x <= 1920; x += 64) d += ` L${x} ${(y + Math.sin(x / (120 + r() * 40) + i * 0.4) * (30 + r() * 26)).toFixed(1)}`;
    bands.push(`  <path d="${d}" fill="none" stroke="${hue[i % hue.length]}" stroke-width="${(1 + r() * 2.5).toFixed(1)}" opacity="${(0.15 + r() * 0.55).toFixed(2)}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080" width="1920" height="1080">
  <title>${title}</title>
  <rect width="1920" height="1080" fill="#0f0706"/>
${bands.join("\n")}
</svg>
`;
}

function wallpaperFiles(): TorrentFileInput[] {
  const names = ["Ember Tide", "Night Market", "Copper Wind", "Monsoon Lines", "Banyan", "Last Bus Home"];
  return [
    ...names.map((n, i) => ({ path: [`${String(i + 1).padStart(2, "0")}-${n.toLowerCase().replace(/ /g, "-")}.svg`], data: enc.encode(wallpaperSvg(900 + i, n)) })),
    { path: ["LICENSE.txt"], data: enc.encode("CC0 1.0: no rights reserved. Made for the Cyberswaraj Lab.\n") },
  ];
}

/* ---------- the catalog ---------- */

interface Recipe extends CatalogItem {
  name: string; // torrent name (file or folder)
  pieceLength: number;
  folder?: boolean;
  files?: () => TorrentFileInput[];
  /** dead torrents: file sizes only */
  fake?: { path: string[]; length: number }[];
  comment?: string;
}

const recipes: Recipe[] = [
  {
    id: "freedom-tech-handbook",
    title: "Freedom Tech Handbook (CC0, markdown + illustrations)",
    name: "Freedom Tech Handbook",
    category: "Books",
    uploader: "cyberswaraj",
    trusted: true,
    uploaded: "2026-11-01",
    seeders: 214,
    leechers: 31,
    healthy: true,
    pieceLength: 2048,
    folder: true,
    files: handbookFiles,
    description:
      "A short field guide to freedom tech: hashes, peer-to-peer sharing, keys, signatures and seed words. Six chapters in markdown and three illustrations. Public domain, seed freely.",
    comment: "Freedom Tech Handbook, CC0. Seed it on.",
  },
  {
    id: "swaraj-linux-1-0",
    title: "Swaraj Linux 1.0 amd64 live ISO",
    name: "Swaraj Linux 1.0",
    category: "Software",
    uploader: "swaraj-linux",
    trusted: true,
    uploaded: "2026-11-12",
    seeders: 1380,
    leechers: 96,
    healthy: true,
    magnetDemo: true,
    pieceLength: 16 * 1024,
    folder: true,
    files: linuxFiles,
    description:
      "Official torrent of the Swaraj Linux 1.0 live image. Downloading over BitTorrent takes load off our mirrors. Every piece is checked against the SHA-1 list in the torrent, so it doesn't matter who sends it.",
    comment: "Swaraj Linux 1.0 live image",
  },
  {
    id: "ember-wallpapers",
    title: "Ember wallpapers, 6 x 1080p SVG (CC0)",
    name: "Ember Wallpapers",
    category: "Images",
    uploader: "lineandflame",
    trusted: false,
    uploaded: "2026-10-22",
    seeders: 57,
    leechers: 4,
    healthy: true,
    pieceLength: 4 * 1024,
    folder: true,
    files: wallpaperFiles,
    description: "Six generative wallpapers in warm ember colours. Vector, scale to any screen. CC0.",
  },
  {
    id: "open-street-karnataka-2026",
    title: "Open street map extract: Karnataka (2026-10)",
    name: "karnataka-2026-10.osm.pbf",
    category: "Data",
    uploader: "mapmitra",
    trusted: false,
    uploaded: "2026-10-04",
    seeders: 0,
    leechers: 2,
    healthy: false,
    pieceLength: 1024 * 1024,
    fake: [{ path: ["karnataka-2026-10.osm.pbf"], length: 287_311_872 }],
    description: "Roads, paths and buildings for all of Karnataka. Nobody seems to be seeding this one right now.",
  },
  {
    id: "public-domain-ragas",
    title: "Public domain raga recordings, 1931-1947 (FLAC)",
    name: "Public Domain Ragas 1931-1947",
    category: "Audio",
    uploader: "gramophone-club",
    trusted: false,
    uploaded: "2025-08-19",
    seeders: 0,
    leechers: 7,
    healthy: false,
    pieceLength: 4 * 1024 * 1024,
    folder: true,
    fake: [
      { path: ["01 - Yaman.flac"], length: 92_118_016 },
      { path: ["02 - Bhairavi.flac"], length: 104_906_752 },
      { path: ["03 - Malkauns.flac"], length: 88_014_848 },
    ],
    description: "Digitised 78 rpm records whose copyright has expired. Old torrent, no seeders left.",
  },
  {
    id: "cryptography-lectures",
    title: "Intro to cryptography: 12 lectures (720p, CC BY)",
    name: "Intro to Cryptography Lectures",
    category: "Video",
    uploader: "open-campus",
    trusted: true,
    uploaded: "2024-03-02",
    seeders: 0,
    leechers: 12,
    healthy: false,
    pieceLength: 4 * 1024 * 1024,
    folder: true,
    fake: Array.from({ length: 12 }, (_, i) => ({ path: [`lecture-${String(i + 1).padStart(2, "0")}.mp4`], length: 180_000_000 + i * 7_340_033 })),
    description: "A full semester course. The original seeders have left; a torrent with nobody seeding can't be downloaded.",
  },
];

export const catalog: CatalogItem[] = recipes.map(({ files: _f, fake: _k, name: _n, pieceLength: _p, folder: _d, comment: _c, ...item }) => item);

const built = new Map<string, BuiltTorrent>();

export function getTorrent(id: string): BuiltTorrent | undefined {
  const cached = built.get(id);
  if (cached) return cached;
  const r = recipes.find((x) => x.id === id);
  if (!r) return undefined;
  const common = {
    name: r.name,
    pieceLength: r.pieceLength,
    folder: r.folder,
    announce: ANNOUNCE,
    comment: r.comment,
    createdBy: CREATED_BY,
    creationDate: CREATED,
  };
  let result: { bytes: Uint8Array; meta: TorrentMeta };
  let data = new Uint8Array(0);
  if (r.files) {
    const files = r.files();
    result = createTorrent({ ...common, files });
    data = new Uint8Array(files.reduce((n, f) => n + f.data.length, 0));
    let o = 0;
    for (const f of files) {
      data.set(f.data, o);
      o += f.data.length;
    }
  } else {
    const fake = r.fake ?? [];
    const total = fake.reduce((n, f) => n + f.length, 0);
    const count = Math.ceil(total / r.pieceLength);
    result = createTorrent({
      ...common,
      files: fake.map((f) => ({ path: f.path, data: new Uint8Array(0) })),
      fakeLengths: fake.map((f) => f.length),
      fakePieces: prngBytes(r.id.length * 7919 + total % 65521, count * 20),
    });
  }
  const item = catalog.find((c) => c.id === id)!;
  const b: BuiltTorrent = { item, ...result, data, magnet: magnetFor(result.meta), fileName: `${r.name}.torrent` };
  built.set(id, b);
  return b;
}

export function findByInfoHash(infoHash: string): BuiltTorrent | undefined {
  const h = infoHash.toLowerCase();
  for (const c of catalog) {
    const t = getTorrent(c.id);
    if (t?.meta.infoHash === h) return t;
  }
  return undefined;
}

export const allTorrents = () => catalog.map((c) => getTorrent(c.id)!);
