import { describe, expect, it } from "vitest";
import { parseTorrent, sha1Hex } from "../../crypto/torrent";
import { allTorrents, findByInfoHash, getTorrent } from "./index";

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
    // print for the record (the info hashes must never change between builds)
    console.log(a.map((t) => `${t.meta.infoHash} ${t.meta.pieces.length} pieces ${t.meta.length} B ${t.item.id}`).join("\n"));
  });

  it("healthy torrents carry data whose pieces match the hashes", () => {
    for (const id of ["freedom-tech-handbook", "swaraj-linux-1-0", "ember-wallpapers"]) {
      const t = getTorrent(id)!;
      expect(t.data.length).toBe(t.meta.length);
      t.meta.pieces.forEach((h, i) => expect(sha1Hex(t.data.subarray(i * t.meta.pieceLength, (i + 1) * t.meta.pieceLength))).toBe(h));
    }
  });
});
