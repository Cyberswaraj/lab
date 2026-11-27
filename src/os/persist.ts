import { clear, del, get, set } from "idb-keyval";
import type { PersistStorage, StorageValue } from "zustand/middleware";

/**
 * IndexedDB storage for zustand `persist`. Uses structured clone (not JSON), so Uint8Array survives.
 * Every persisted store must use a key starting with "lab:" so Reset can find it.
 */
export function idbStorage<S>(): PersistStorage<S> {
  return {
    getItem: async (name) => ((await get(name)) as StorageValue<S> | undefined) ?? null,
    setItem: async (name, value) => {
      await set(name, value);
    },
    removeItem: async (name) => {
      await del(name);
    },
  };
}

/** Wipe everything the lab stored in this browser and reload. */
export async function resetLab(): Promise<void> {
  await clear();
  localStorage.clear();
  location.reload();
}
