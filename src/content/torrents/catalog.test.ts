import { describe, expect, it } from "vitest";
import { parseTorrent, sha1Hex } from "../../crypto/torrent";
import { allTorrents, findByInfoHash, getTorrent } from "./index";

// The announce URL is outside the hashed info dictionary. Saved downloads and magnets must still resolve.
const legacyInfoHashes = {
  "freedom-tech-handbook": "7ee1671dae02a3bfbfd586b1d92a9fd3401aa5e2",
  "swaraj-linux-1-0": "af314ff4faf1df2ae5f97caef58c242715194bb5",
  "ember-wallpapers": "cfd482a60eab19f854005a6a9ee6ec93e2a63e58",
  "open-street-karnataka-2026": "470b61b6569393af915acbae005a36c8534256c0",
  "public-domain-ragas": "b982ffc28c40f0d57093236f10302c038b08f047",
  "cryptography-lectures": "f09746dace11418ab291339e06664199661af963",
};

describe("SeedHaven catalog", () => {
  it("builds valid, stable torrents", () => {
    const a = allTorrents();
    const hashes = a.map((t) => t.meta.infoHash);
    expect(new Set(hashes).size).toBe(a.length);
    for (const t of a) {
      expect(parseTorrent(t.bytes).infoHash).toBe(t.meta.infoHash);
      expect(findByInfoHash(t.meta.infoHash)?.item.id).toBe(t.item.id);
      expect(t.magnet).toContain(t.meta.infoHash);
    }
    expect(Object.fromEntries(a.map((t) => [t.item.id, t.meta.infoHash]))).toEqual(legacyInfoHashes);
    expect(a.map((t) => parseTorrent(t.bytes).announce)).toEqual(a.map(() => "http://tracker.seedhaven.swaraj:6969/announce"));
  });

  it("healthy torrents carry data whose pieces match the hashes", () => {
    for (const id of ["freedom-tech-handbook", "swaraj-linux-1-0", "ember-wallpapers"]) {
      const t = getTorrent(id)!;
      expect(t.data.length).toBe(t.meta.length);
      t.meta.pieces.forEach((h, i) => expect(sha1Hex(t.data.subarray(i * t.meta.pieceLength, (i + 1) * t.meta.pieceLength))).toBe(h));
    }
  });
});
