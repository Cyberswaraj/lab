import { create } from "zustand";
import { bus } from "./bus";
import { labMailAddress } from "./mail-address";
import {
  AVATAR_COLOURS,
  checkPassword,
  hasPassword,
  hashPassword,
  listProfiles,
  profileById,
  useUsers,
  validateUsername,
} from "./profiles";
import { LESSONS_APP, appById, fileTypeFor } from "./registry";
import { useSystem } from "./store";
import type { AppArgs, OsApi, Path, Profile, ProfileId } from "./types";
import { vfs } from "./vfs";
import { useWindows } from "./windows";

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "success" | "error";
}

export const useToasts = create<{ toasts: Toast[] }>()(() => ({ toasts: [] }));
let toastId = 0;

/**
 * Login-screen state (not persisted). `target` preselects a user on the login screen (switchProfile to a user
 * with a password); `mode` "create" shows the create-user form.
 */
export const useSession = create<{ target: ProfileId | null; mode: "login" | "create" }>()(() => ({
  target: null,
  mode: "login",
}));

/** Log in with valid credentials and no open windows; emits user:login + profile:switched. */
export function login(id: ProfileId, password = ""): boolean {
  if (useWindows.getState().windows.length) return false;
  if (!useUsers.getState().users.some((u) => u.id === id)) return false;
  if (!checkPassword(id, password)) return false;
  useSystem.getState().setProfile(id);
  useSession.setState({ target: null, mode: "login" });
  bus.emit({ type: "user:login", profile: id });
  bus.emit({ type: "profile:switched", profile: id });
  return true;
}

const closeSessionWindows = () => {
  const wm = useWindows.getState();
  return wm.close(wm.windows.map((w) => w.id));
};
let windowSeq = 0;

export const os: OsApi = {
  fs: vfs,

  profile: () => profileById(useSystem.getState().profile),
  profiles: () => listProfiles(),

  async switchProfile(id: ProfileId) {
    if (useSystem.getState().profile === id) return;
    if (!useUsers.getState().users.some((u) => u.id === id)) {
      os.notify(`No user called ${id}`, { kind: "error" });
      return;
    }
    // Windows belong to the current user; only leave that session if closing succeeds.
    if (hasPassword(id)) {
      if (await os.logout()) useSession.setState({ target: id, mode: "login" });
    } else if (await closeSessionWindows()) login(id);
  },

  createUser({ name, username, password, colour }): Profile {
    const id = username.trim();
    const problem = validateUsername(id);
    if (problem) throw new Error(problem);
    const display = name.trim() || id;
    const count = useUsers.getState().users.length;
    const profile: Profile = {
      id,
      name: display,
      email: labMailAddress(id),
      colour: colour ?? AVATAR_COLOURS[count % AVATAR_COLOURS.length],
    };
    useUsers.getState().add({ ...profile, passwordHash: password ? hashPassword(password) : undefined, created: Date.now() });
    for (const d of ["Desktop", "Documents", "Downloads"]) vfs.mkdir(`/home/${id}/${d}`);
    bus.emit({ type: "user:created", profile: id });
    return profile;
  },

  async logout() {
    if (!(await closeSessionWindows())) return false;
    // A background action may have opened a new window while the dialog was up.
    if (useWindows.getState().windows.length) return false;
    useSystem.getState().setProfile("");
    useSession.setState({ target: null, mode: "login" });
    return true;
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
    // Fit the window into the desktop area. Leave room for Lessons if it's sitting on the right.
    const desk = document.querySelector(".desktop")?.getBoundingClientRect();
    const deskW = desk?.width ?? window.innerWidth;
    const deskH = desk?.height ?? window.innerHeight - 100;
    const want = app.defaultSize ?? { width: 760, height: 520 };
    const lessonWindow = appId === LESSONS_APP ? undefined : wm.windows.find((w) =>
      w.appId === LESSONS_APP && !w.minimized && !w.maximized && !w.parked);
    const lessonLeft = lessonWindow ? Math.min(lessonWindow.x, deskW - lessonWindow.width) : 0;
    const slotW = lessonLeft >= 392 ? lessonLeft : deskW;
    const width = Math.max(360, Math.min(want.width, slotW - (slotW === deskW ? 48 : 24)));
    const height = Math.max(240, Math.min(want.height, deskH - 32));
    const offset = (wm.windows.length % 6) * 28;
    const placeRight = app.defaultPlacement === "right";
    const x = placeRight ? deskW - width - 12 : Math.max(8, Math.min(Math.round((slotW - width) / 2) - 60 + offset, slotW - width - 8));
    const y = placeRight ? 12 : Math.max(8, Math.min(Math.round((deskH - height) / 2) - 30 + offset, deskH - height - 8));
    wm.open({ id, appId, title: app.name, args, x, y, width, height });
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
export const useProfile = () => {
  const id = useSystem((s) => s.profile);
  useUsers((s) => s.users); // re-render when users change
  return profileById(id);
};
/** All local users (re-renders when one is added). */
export const useProfiles = () => {
  useUsers((s) => s.users);
  return listProfiles();
};
