import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "./persist";
import type { Entry, ProfileId } from "./types";

/**
 * OS state: the logged-in user (session only, "" = nobody, not persisted: every load starts at the login screen)
 * and the whole file system (persisted; one tree, /home/<username> per user).
 */
export interface SystemState {
  profile: ProfileId;
  files: Record<string, Entry>; // key = absolute path
  setProfile(id: ProfileId): void;
  putEntry(entry: Entry): void;
  putEntries(entries: Entry[]): void;
  deletePaths(paths: string[]): void;
}

function seedFiles(): Record<string, Entry> {
  const now = Date.now();
  const files: Record<string, Entry> = {};
  const dir = (path: string) => {
    files[path] = { kind: "dir", path, name: path.split("/").pop() || "/", mtime: now };
  };
  dir("/");
  dir("/home");
  return files;
}

export const useSystem = create<SystemState>()(
  persist(
    (setState) => ({
      profile: "",
      files: seedFiles(),
      setProfile: (id) => setState({ profile: id }),
      putEntry: (entry) => setState((s) => ({ files: { ...s.files, [entry.path]: entry } })),
      putEntries: (entries) =>
        setState((s) => {
          const files = { ...s.files };
          for (const e of entries) files[e.path] = e;
          return { files };
        }),
      deletePaths: (paths) =>
        setState((s) => {
          const files = { ...s.files };
          for (const p of paths) delete files[p];
          return { files };
        }),
    }),
    {
      name: "lab:system",
      storage: idbStorage(),
      version: 2,
      partialize: (s) => ({ files: s.files }) as SystemState,
      // v1 had hardcoded profiles: start over with an empty tree.
      migrate: (persisted, version) => (version < 2 ? ({ files: seedFiles() } as SystemState) : (persisted as SystemState)),
    },
  ),
);
