import type { OsEvent } from "./types";

type Handler = (event: OsEvent) => void;
const handlers = new Set<Handler>();
const recent: OsEvent[] = [];

export const bus = {
  emit(event: OsEvent) {
    recent.push(event);
    if (recent.length > 200) recent.shift();
    if (import.meta.env.DEV) console.debug("[os]", event);
    for (const h of [...handlers]) {
      try {
        h(event);
      } catch (e) {
        console.error(e);
      }
    }
  },
  on(handler: Handler): () => void {
    handlers.add(handler);
    return () => handlers.delete(handler);
  },
  recent(): readonly OsEvent[] {
    return recent;
  },
};
