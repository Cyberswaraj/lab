import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { NostrEvent } from "../../crypto/wallet";
import { ingestProfile, loadProfiles } from "../../nostr/events";
import { useMyRelays } from "../../nostr/identity";
import { subscribe, useRelayLog } from "../../nostr/pool";
import type { NostrFilter } from "../../os/types";

export const CLIENT = "chirp";

export type View = { type: "home" } | { type: "global" } | { type: "profile"; pubkey: string } | { type: "settings" };

/** What a view is asking relays for right now (shown in the advanced drawer). */
export interface ActiveFilters {
  label: string;
  subId?: string;
  filters: NostrFilter[];
}

export interface ChirpCtx {
  me: string;
  advanced: boolean;
  open(view: View): void;
  /** My follow list (pubkeys), undefined while loading. */
  follows: string[] | undefined;
  setFollows(f: string[]): void;
  receivedList?: NostrEvent;
  reportFilters(f: ActiveFilters | null): void;
}

export const Ctx = createContext<ChirpCtx | null>(null);
export function useChirp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("Chirp context missing");
  return c;
}

/** The note a kind 6 repost carries (its JSON content), if it is valid. */
export function repostedNote(ev: NostrEvent): NostrEvent | undefined {
  if (ev.kind !== 6) return undefined;
  try {
    const inner = JSON.parse(ev.content) as NostrEvent;
    return inner && typeof inner.id === "string" && typeof inner.pubkey === "string" && inner.kind === 1 ? inner : undefined;
  } catch {
    return undefined;
  }
}

/** Load kind 0 for pubkeys in batches (debounced, one REQ per batch). */
const pendingProfiles = new Set<string>();
let profileTimer: ReturnType<typeof setTimeout> | undefined;
export function queueProfiles(pubkeys: string[]) {
  pubkeys.forEach((p) => pendingProfiles.add(p));
  clearTimeout(profileTimer);
  profileTimer = setTimeout(() => {
    const batch = [...pendingProfiles];
    pendingProfiles.clear();
    for (let i = 0; i < batch.length; i += 50) void loadProfiles(batch.slice(i, i + 50), CLIENT);
  }, 250);
}

export interface Feed {
  events: NostrEvent[];
  /** All relays answered (EOSE) or timed out. */
  loaded: boolean;
  /** Put an event in the list right away (e.g. one we just published). */
  add(ev: NostrEvent): void;
}

/**
 * Live subscription for a view. `filters` null = not ready (nothing is sent). The subscription is closed when the
 * filters change or the view unmounts. Kind 0 events are put in the profile cache instead of the list.
 */
export function useFeed(label: string, filters: NostrFilter[] | null, report: (f: ActiveFilters | null) => void): Feed {
  const [events, setEvents] = useState<NostrEvent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const key = filters ? JSON.stringify(filters) : null;
  const reportRef = useRef(report);
  reportRef.current = report;
  const relayKey = useMyRelays()
    .filter((r) => r.read)
    .map((r) => r.url)
    .join(" ");

  useEffect(() => {
    setEvents([]);
    setLoaded(false);
    if (!key) return;
    const f = JSON.parse(key) as NostrFilter[];
    const relays = relayKey ? relayKey.split(" ") : [];
    if (!relays.length) {
      setLoaded(true);
      reportRef.current({ label, filters: f });
      return;
    }
    let buffer: NostrEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const add = buffer;
      buffer = [];
      setEvents((cur) => {
        const ids = new Set(cur.map((e) => e.id));
        return [...cur, ...add.filter((e) => !ids.has(e.id))].sort((a, b) => b.created_at - a.created_at);
      });
      const authors = add.flatMap((e) => {
        const inner = repostedNote(e);
        return inner ? [e.pubkey, inner.pubkey] : [e.pubkey];
      });
      queueProfiles(authors);
    };
    const sub = subscribe({
      client: CLIENT,
      relays,
      filters: f,
      onEvent: (ev) => {
        if (ev.kind === 0) return ingestProfile(ev);
        buffer.push(ev);
        timer ??= setTimeout(flush, 120);
      },
      onEose: () => setLoaded(true),
    });
    reportRef.current({ label, subId: sub.id, filters: f });
    return () => {
      clearTimeout(timer);
      sub.close();
      reportRef.current(null);
    };
  }, [key, label, relayKey]);

  const add = (ev: NostrEvent) =>
    setEvents((cur) => (cur.some((e) => e.id === ev.id) ? cur : [ev, ...cur].sort((a, b) => b.created_at - a.created_at)));
  return { events, loaded, add };
}

/** True when the user has read relays and every one of them failed to connect. */
export function useAllRelaysDown(): boolean {
  const status = useRelayLog((s) => s.status);
  const relays = useMyRelays()
    .filter((r) => r.read)
    .map((r) => r.url);
  if (!relays.length) return true;
  return relays.every((r) => status[r] === "error" || status[r] === "closed");
}
