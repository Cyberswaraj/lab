import { create } from "zustand";
import type { AppArgs } from "./types";
import { dialog } from "./ui/overlays";

export interface WindowState {
  id: string;
  appId: string;
  title: string;
  args: AppArgs;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
  minimized: boolean;
  parked?: boolean;
  maximized: boolean;
  unsavedDocument?: string;
}

interface WindowsStore {
  windows: WindowState[];
  topZ: number;
  open(w: Omit<WindowState, "z" | "minimized" | "maximized">): void;
  close(ids: readonly string[]): Promise<boolean>;
  focus(id: string): void;
  parkExcept(appIds: ReadonlySet<string> | null): void;
  update(id: string, patch: Partial<WindowState>): void;
}

/** The focused window: highest z among the visible ones. */
export const activeWindowId = (windows: WindowState[]) =>
  windows.filter((w) => !w.minimized && !w.parked).sort((a, b) => b.z - a.z)[0]?.id;

export function confirmDiscard(documents: string[]) {
  return dialog.confirm({
    title: "Discard unsaved changes?",
    body: documents.length === 1
      ? `Your changes to ${documents[0]} are not saved.`
      : `${documents.length} open documents have unsaved changes.`,
    confirmLabel: "Discard",
    danger: true,
  });
}

let confirmingClose = false;

/** Window manager state. Not persisted: a reload starts with a clean desktop (files stay). */
export const useWindows = create<WindowsStore>()((set, get) => ({
  windows: [],
  topZ: 10,
  open: (w) =>
    set((s) => ({ topZ: s.topZ + 1, windows: [...s.windows, { ...w, z: s.topZ + 1, minimized: false, maximized: false }] })),
  close: async (ids) => {
    if (confirmingClose) return false;
    const closing = new Set(ids);
    const documents = get().windows.flatMap((w) => closing.has(w.id) && w.unsavedDocument ? [w.unsavedDocument] : []);
    if (documents.length) {
      confirmingClose = true;
      try {
        if (!(await confirmDiscard(documents))) return false;
      } finally {
        confirmingClose = false;
      }
    }
    set((s) => ({ windows: s.windows.filter((w) => !closing.has(w.id)) }));
    return true;
  },
  focus: (id) =>
    set((s) => ({
      topZ: s.topZ + 1,
      windows: s.windows.map((w) => (w.id === id ? { ...w, z: s.topZ + 1, minimized: false, parked: false } : w)),
    })),
  parkExcept: (appIds) =>
    set((s) => {
      const windows = s.windows.map((w) => {
        const parked = appIds !== null && !appIds.has(w.appId);
        return parked === !!w.parked ? w : { ...w, parked };
      });
      return windows.some((w, i) => w !== s.windows[i]) ? { windows } : s;
    }),
  update: (id, patch) => set((s) => ({ windows: s.windows.map((w) => (w.id === id ? { ...w, ...patch } : w)) })),
}));
