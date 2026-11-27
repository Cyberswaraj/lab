import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "./persist";
import { PROFILES } from "./profiles";
import type { Entry, ProfileId } from "./types";

/** Persisted OS state: current profile and the whole file system (one tree, /home/<profile> per profile). */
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
  for (const p of PROFILES) {
    const home = `/home/${p.id}`;
    dir(home);
    for (const d of ["Desktop", "Documents", "Downloads"]) dir(`${home}/${d}`);
  }
  return files;
}

export const useSystem = create<SystemState>()(
  persist(
    (setState) => ({
      profile: "alice",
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
    { name: "lab:system", storage: idbStorage(), version: 1 },
  ),
);
