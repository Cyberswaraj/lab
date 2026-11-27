import { useEffect, useState } from "react";
import { useLessons } from "./lessons";
import { useUsers } from "./profiles";
import { useSystem } from "./store";

/* Persisted stores load from IndexedDB asynchronously. The shell renders nothing until the OS stores are in. */

const stores = [useSystem, useUsers, useLessons];
const allHydrated = () => stores.every((s) => s.persist.hasHydrated());

export function useHydrated(): boolean {
  const [ready, setReady] = useState(allHydrated);
  useEffect(() => {
    if (ready) return;
    const check = () => allHydrated() && setReady(true);
    const unsubs = stores.map((s) => s.persist.onFinishHydration(check));
    check();
    return () => unsubs.forEach((u) => u());
  }, [ready]);
  return ready;
}
