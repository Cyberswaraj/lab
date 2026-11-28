import { get } from "idb-keyval";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getTorrent } from "../../content/torrents";
import { os } from "../../os/api";
import { useSystem } from "../../os/store";
import { addMagnet, addTorrentFile, useFinished, useTorrents } from "./engine";

// Match IndexedDB's structured-clone boundary without a browser or filesystem.
vi.mock("idb-keyval", () => {
  const data = new Map<string, unknown>();
  return {
    get: async (key: string) => structuredClone(data.get(key)),
    set: async (key: string, value: unknown) => { data.set(key, structuredClone(value)); },
  };
});

describe("torrent download history", () => {
  afterEach(() => vi.useRealTimers());

  it("persists finished file and magnet jobs for their owner", async () => {
    await Promise.all([useFinished.persist.rehydrate(), useSystem.persist.rehydrate()]);
    vi.useFakeTimers();
    useSystem.getState().setProfile("alpha");
    useTorrents.getState().setSpeed(3);
    const book = getTorrent("freedom-tech-handbook")!;
    const iso = getTorrent("swaraj-linux-1-0")!;
    const path = "/home/alpha/Downloads/handbook.torrent";
    os.fs.write(path, book.bytes);
    expect(addTorrentFile(path)).toMatchObject({ ok: true, duplicate: false });
    expect(addMagnet(`magnet:?xt=urn:btih:${iso.meta.infoHash}`)).toMatchObject({ ok: true, duplicate: false });
    vi.advanceTimersByTime(120_000);
    expect(useFinished.getState().byProfile.alpha).toHaveLength(2);

    const persisted = await get("lab:torrents");
    expect(persisted).toEqual({
      version: 1,
      state: { byProfile: { alpha: expect.arrayContaining([
        expect.objectContaining({ infoHash: book.meta.infoHash, source: "file" }),
        expect.objectContaining({ infoHash: iso.meta.infoHash, source: "magnet" }),
      ]) } },
    });
    useTorrents.setState({ jobs: {}, selected: {} });
    await useFinished.persist.rehydrate();
    expect(addTorrentFile(path)).toMatchObject({ ok: true, duplicate: true });
    expect(useFinished.getState().byProfile.beta).toBeUndefined();
  });
});
