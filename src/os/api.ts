import { create } from "zustand";
import { bus } from "./bus";
import { PROFILES, profileById } from "./profiles";
import { appById, fileTypeFor } from "./registry";
import { useSystem } from "./store";
import type { AppArgs, OsApi, Path, ProfileId } from "./types";
import { vfs } from "./vfs";
import { useWindows } from "./windows";

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "success" | "error";
}

export const useToasts = create<{ toasts: Toast[] }>()(() => ({ toasts: [] }));
let toastId = 0;
let windowSeq = 0;

export const os: OsApi = {
  fs: vfs,

  profile: () => profileById(useSystem.getState().profile),
  profiles: () => PROFILES,

  switchProfile(id: ProfileId) {
    if (useSystem.getState().profile === id) return;
    // Windows belong to the session of one user: close them on switch.
    useWindows.setState({ windows: [] });
    useSystem.getState().setProfile(id);
    bus.emit({ type: "profile:switched", profile: id });
  },

  openApp(appId: string, args: AppArgs = {}) {
    const app = appById(appId);
    if (!app) {
      os.notify(`No app called ${appId}`, { kind: "error" });
      return "";
    }
    const wm = useWindows.getState();
    if (app.singleInstance) {
      const existing = wm.windows.find((w) => w.appId === appId);
      if (existing) {
        wm.update(existing.id, { args });
        wm.focus(existing.id);
        bus.emit({ type: "app:opened", app: appId, args });
        return existing.id;
      }
    }
    const id = `w${++windowSeq}`;
    const size = app.defaultSize ?? { width: 760, height: 520 };
    const offset = (wm.windows.length % 8) * 28;
    wm.open({ id, appId, title: app.name, args, x: 80 + offset, y: 48 + offset, ...size });
    bus.emit({ type: "app:opened", app: appId, args });
    return id;
  },

  openFile(path: Path, appId?: string) {
    let target = appId;
    if (!target) {
      const entry = vfs.stat(path);
      if (entry?.kind === "dir") target = "files";
      else if (entry?.kind === "file") target = fileTypeFor(path, entry.data)?.openWith?.[0] ?? "fileopener";
      else return os.notify(`${path} not found`, { kind: "error" });
    }
    os.openApp(target, { path });
    bus.emit({ type: "file:opened", path, app: target });
  },

  emit: (event) => bus.emit(event),
  on: (handler) => bus.on(handler),

  notify(text, opts) {
    const t: Toast = { id: ++toastId, text, kind: opts?.kind ?? "info" };
    useToasts.setState((s) => ({ toasts: [...s.toasts, t] }));
    setTimeout(() => useToasts.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) })), 4000);
  },
};

/* Hooks for React components */

export const useOs = () => os;
/** Re-render when the file system changes. */
export const useFiles = () => useSystem((s) => s.files);
export const useProfile = () => profileById(useSystem((s) => s.profile));
