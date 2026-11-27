import { create } from "zustand";
import type { AppArgs } from "./types";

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
  maximized: boolean;
}

interface WindowsStore {
  windows: WindowState[];
  topZ: number;
  open(w: Omit<WindowState, "z" | "minimized" | "maximized">): void;
  close(id: string): void;
  focus(id: string): void;
  update(id: string, patch: Partial<WindowState>): void;
}

/** The focused window: highest z among the visible ones. */
export const activeWindowId = (windows: WindowState[]) =>
  windows.filter((w) => !w.minimized).sort((a, b) => b.z - a.z)[0]?.id;

/** Window manager state. Not persisted: a reload starts with a clean desktop (files stay). */
export const useWindows = create<WindowsStore>()((set) => ({
  windows: [],
  topZ: 10,
  open: (w) =>
    set((s) => ({ topZ: s.topZ + 1, windows: [...s.windows, { ...w, z: s.topZ + 1, minimized: false, maximized: false }] })),
  close: (id) => set((s) => ({ windows: s.windows.filter((w) => w.id !== id) })),
  focus: (id) =>
    set((s) => ({
      topZ: s.topZ + 1,
      windows: s.windows.map((w) => (w.id === id ? { ...w, z: s.topZ + 1, minimized: false } : w)),
    })),
  update: (id, patch) => set((s) => ({ windows: s.windows.map((w) => (w.id === id ? { ...w, ...patch } : w)) })),
}));
