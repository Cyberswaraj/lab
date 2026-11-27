import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "../../os/persist";
import type { Path, ProfileId } from "../../os/types";

export interface DownloadItem {
  id: string;
  name: string; // saved file name
  path: Path;
  url: string;
  size: number;
  at: number;
}

interface DownloadsState {
  byProfile: Record<ProfileId, DownloadItem[]>;
  add(profile: ProfileId, item: DownloadItem): void;
  clear(profile: ProfileId): void;
}

/** Browser download history, per profile. Persisted (Reset lab clears it). */
export const useDownloads = create<DownloadsState>()(
  persist(
    (set) => ({
      byProfile: {},
      add: (profile, item) =>
        set((s) => ({ byProfile: { ...s.byProfile, [profile]: [item, ...(s.byProfile[profile] ?? [])].slice(0, 50) } })),
      clear: (profile) => set((s) => ({ byProfile: { ...s.byProfile, [profile]: [] } })),
    }),
    { name: "lab:browser-downloads", storage: idbStorage(), version: 1, partialize: (s) => ({ byProfile: s.byProfile }) as DownloadsState },
  ),
);
