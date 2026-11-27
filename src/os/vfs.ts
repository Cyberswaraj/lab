import { bus } from "./bus";
import { useSystem } from "./store";
import type { Entry, FileEntry, Path, ProfileId, Vfs } from "./types";

const enc = new TextEncoder();
const dec = new TextDecoder();

function normalize(path: string): Path {
  const out: string[] = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return "/" + out.join("/");
}

const parentOf = (p: Path) => normalize(p + "/..");
const baseName = (p: Path) => p.split("/").pop() || "/";

const state = () => useSystem.getState();

export const vfs: Vfs = {
  home(profile?: ProfileId) {
    return `/home/${profile ?? state().profile}`;
  },

  resolve(path, cwd) {
    const home = vfs.home();
    if (path === "~") return home;
    if (path.startsWith("~/")) return normalize(home + path.slice(1));
    if (path.startsWith("/")) return normalize(path);
    return normalize((cwd ?? home) + "/" + path);
  },

  exists(path) {
    return normalize(path) in state().files;
  },

  stat(path) {
    return state().files[normalize(path)];
  },

  list(dir) {
    const d = normalize(dir);
    const prefix = d === "/" ? "/" : d + "/";
    return Object.values(state().files)
      .filter((e) => e.path !== d && e.path.startsWith(prefix) && !e.path.slice(prefix.length).includes("/"))
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "dir" ? -1 : 1));
  },

  read(path) {
    const e = vfs.stat(path);
    if (!e) throw new Error(`${path}: No such file or directory`);
    if (e.kind === "dir") throw new Error(`${path}: Is a directory`);
    return e.data;
  },

  readText(path) {
    return dec.decode(vfs.read(path));
  },

  write(path, data) {
    const p = normalize(path);
    const existing = vfs.stat(p);
    if (existing?.kind === "dir") throw new Error(`${p}: Is a directory`);
    vfs.mkdir(parentOf(p));
    const entry: FileEntry = {
      kind: "file",
      path: p,
      name: baseName(p),
      data: typeof data === "string" ? enc.encode(data) : data,
      mtime: Date.now(),
    };
    state().putEntry(entry);
    bus.emit({ type: "fs:written", path: p, profile: state().profile });
  },

  mkdir(path) {
    const p = normalize(path);
    const missing: Entry[] = [];
    let cur = p;
    while (cur !== "/" && !vfs.exists(cur)) {
      missing.push({ kind: "dir", path: cur, name: baseName(cur), mtime: Date.now() });
      cur = parentOf(cur);
    }
    const blocking = vfs.stat(cur);
    if (blocking && blocking.kind !== "dir") throw new Error(`${cur}: Not a directory`);
    if (missing.length) state().putEntries(missing);
  },

  remove(path) {
    const p = normalize(path);
    if (!vfs.exists(p)) throw new Error(`${p}: No such file or directory`);
    const victims = Object.keys(state().files).filter((k) => k === p || k.startsWith(p + "/"));
    state().deletePaths(victims);
    bus.emit({ type: "fs:removed", path: p, profile: state().profile });
  },

  rename(from, to) {
    const f = normalize(from);
    const t = normalize(to);
    if (!vfs.exists(f)) throw new Error(`${f}: No such file or directory`);
    if (vfs.exists(t)) throw new Error(`${t}: File exists`);
    vfs.mkdir(parentOf(t));
    const moved: Entry[] = [];
    const old: string[] = [];
    for (const [k, e] of Object.entries(state().files)) {
      if (k === f || k.startsWith(f + "/")) {
        const np = t + k.slice(f.length);
        moved.push({ ...e, path: np, name: baseName(np) });
        old.push(k);
      }
    }
    state().deletePaths(old);
    state().putEntries(moved);
    bus.emit({ type: "fs:written", path: t, profile: state().profile });
  },

  uniqueName(dir, name) {
    const d = normalize(dir);
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let candidate = `${d}/${name}`;
    for (let i = 1; vfs.exists(candidate); i++) candidate = `${d}/${stem} (${i})${ext}`;
    return candidate;
  },
};

export const pathUtil = { normalize, parentOf, baseName };
