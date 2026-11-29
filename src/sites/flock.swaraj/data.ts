import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import type { NostrEvent } from "../../crypto/wallet";
import { followsOf, ingestProfile, loadProfiles } from "../../nostr/events";
import { useMyKeys, useMyRelays } from "../../nostr/identity";
import { nip19Decode, toPubkeyHex } from "../../nostr/nip19";
import { compareNewest, subscribe } from "../../nostr/pool";
import type { NostrFilter } from "../../os/types";

/* flock.swaraj data: live subscriptions per page (recorded for advanced mode), follow list, threads (NIP-10). */

export const CLIENT = "flock.swaraj";

/* ---------------- session state: advanced mode, filters of the current page, seen notes ---------------- */

interface Req {
  id: number;
  label: string;
  filters: NostrFilter[];
}

interface FlockState {
  advanced: boolean;
  reqs: Req[];
  /** Every kind 1 note Flock has seen this session (for search). */
  notes: Record<string, NostrEvent>;
  /** Newest follow list per pubkey (kind 3). */
  follows: Record<string, NostrEvent>;
  /** The user's own follow list was asked for and the relays answered (it may not exist). */
  myFollowsLoaded: boolean;
  /** Compose dialog: open (optionally as a reply) or closed. */
  compose: { replyTo?: NostrEvent } | null;
}

export const useFlock = create<FlockState>()(() => ({ advanced: false, reqs: [], notes: {}, follows: {}, myFollowsLoaded: false, compose: null }));

let reqSeq = 0;
function registerReq(label: string, filters: NostrFilter[]) {
  const id = ++reqSeq;
  useFlock.setState((s) => ({ reqs: [...s.reqs, { id, label, filters }] }));
  return () => useFlock.setState((s) => ({ reqs: s.reqs.filter((r) => r.id !== id) }));
}

export function ingest(ev: NostrEvent) {
  if (ev.kind === 0) ingestProfile(ev);
  else if (ev.kind === 1) {
    if (!useFlock.getState().notes[ev.id]) useFlock.setState((s) => ({ notes: { ...s.notes, [ev.id]: ev } }));
  } else if (ev.kind === 3) {
    const cur = useFlock.getState().follows[ev.pubkey];
    if (!cur || compareNewest(ev, cur) < 0) useFlock.setState((s) => ({ follows: { ...s.follows, [ev.pubkey]: ev } }));
  }
}

export function useReadRelays(): string[] {
  const relays = useMyRelays();
  const key = relays.filter((r) => r.read).map((r) => r.url).join(" ");
  return useMemo(() => (key ? key.split(" ") : []), [key]);
}

/**
 * Live subscription on the user's read relays. Re-subscribes when the filters or relays change, closes on unmount.
 * Recorded in `useFlock().reqs` so advanced mode can show exactly which filters this page sent.
 */
export function useSub(label: string, filters: NostrFilter[] | null) {
  const relays = useReadRelays();
  const key = filters ? JSON.stringify([filters, relays]) : "";
  const [state, setState] = useState<{ key: string; events: NostrEvent[]; eose: boolean }>({ key: "", events: [], eose: false });
  useEffect(() => {
    if (!key) return;
    const [f, rs] = JSON.parse(key) as [NostrFilter[], string[]];
    const unregister = registerReq(label, f);
    if (!rs.length) {
      setState({ key, events: [], eose: true });
      return unregister;
    }
    let buf: NostrEvent[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const flush = () => {
      timer = undefined;
      if (!alive) return;
      const add = buf;
      buf = [];
      setState((s) => (s.key === key ? { ...s, events: [...s.events, ...add] } : { key, events: add, eose: false }));
    };
    setState({ key, events: [], eose: false });
    const sub = subscribe({
      client: CLIENT,
      relays: rs,
      filters: f,
      onEvent: (ev) => {
        ingest(ev);
        buf.push(ev);
        timer ??= setTimeout(flush, 60);
      },
      onEose: () => {
        if (timer) clearTimeout(timer);
        flush();
        if (alive) setState((s) => (s.key === key ? { ...s, eose: true } : s));
      },
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      sub.close();
      unregister();
    };
  }, [key, label]);
  return state.key === key ? state : { events: [] as NostrEvent[], eose: false };
}

/** Fetch kind 0 for these pubkeys once (shared profile cache), and record the filter for advanced mode. */
export function useProfiles(pubkeys: string[]) {
  const relays = useReadRelays();
  const key = [...new Set(pubkeys)].sort().join(",");
  useEffect(() => {
    if (!key || !relays.length) return;
    const list = key.split(",");
    const unregister = registerReq("names and pictures", [{ kinds: [0], authors: list }]);
    void loadProfiles(list, CLIENT, relays);
    const t = setTimeout(unregister, 6000);
    return () => {
      clearTimeout(t);
      unregister();
    };
  }, [key, relays]);
}

/** The newest follow list (kind 3) of `pubkey`, kept live. */
export function useFollowList(pubkey: string | undefined, label = "follow list") {
  const filters = useMemo(() => (pubkey ? [{ kinds: [3], authors: [pubkey], limit: 1 }] : null), [pubkey]);
  const { eose, events } = useSub(label, filters);
  const list = useFlock((s) => (pubkey ? s.follows[pubkey] : undefined));
  const received = useMemo(() => events.filter((ev) => ev.kind === 3 && ev.pubkey === pubkey).sort(compareNewest)[0], [events, pubkey]);
  return { list, received, follows: useMemo(() => followsOf(list), [list]), loaded: eose || !!list };
}

/** The user's own follow list. The site root keeps it live (`useFollowList(me)`) and sets `myFollowsLoaded`. */
export function useMyFollows() {
  const keys = useMyKeys();
  const me = keys?.pubkeyHex;
  const list = useFlock((s) => (me ? s.follows[me] : undefined));
  const loaded = useFlock((s) => s.myFollowsLoaded);
  return { me, list, follows: useMemo(() => followsOf(list), [list]), loaded: loaded || !!list };
}

/* ---------------- NIP-10 threads ---------------- */

const eTags = (ev: NostrEvent) => ev.tags.filter((t) => t[0] === "e" && /^[0-9a-f]{64}$/.test(t[1] ?? ""));

/** The thread root this note belongs to (undefined = it is a root itself). */
export function rootOf(ev: NostrEvent): string | undefined {
  const es = eTags(ev);
  const marked = es.find((t) => t[3] === "root");
  if (marked) return marked[1];
  if (es.some((t) => t[3] === "reply")) return es.find((t) => t[3] === "reply")![1];
  const positional = es.filter((t) => !t[3]);
  return positional[0]?.[1];
}

/** The note this one directly answers. */
export function parentOf(ev: NostrEvent): string | undefined {
  const es = eTags(ev);
  const reply = es.find((t) => t[3] === "reply");
  if (reply) return reply[1];
  const root = es.find((t) => t[3] === "root");
  if (root) return root[1];
  const positional = es.filter((t) => !t[3]);
  return positional[positional.length - 1]?.[1];
}

export interface ThreadNode {
  ev: NostrEvent;
  children: ThreadNode[];
}

/** Nest replies under the root: each reply goes under its parent, or under the root if the parent is missing. */
export function buildThread(root: NostrEvent, events: NostrEvent[]): ThreadNode {
  const byId = new Map<string, ThreadNode>();
  const top: ThreadNode = { ev: root, children: [] };
  byId.set(root.id, top);
  const replies = events.filter((e) => e.id !== root.id && e.kind === 1).sort((a, b) => a.created_at - b.created_at);
  for (const e of replies) byId.set(e.id, { ev: e, children: [] });
  for (const e of replies) {
    const p = parentOf(e);
    const parent = (p && byId.get(p)) || top;
    parent.children.push(byId.get(e.id)!);
  }
  return top;
}

export const countReplies = (n: ThreadNode): number => n.children.reduce((a, c) => a + 1 + countReplies(c), 0);

/* ---------------- URLs ---------------- */

export function decodeNoteRef(s: string): string | undefined {
  const t = decodeURIComponent(s).trim().replace(/^nostr:/, "");
  if (/^[0-9a-f]{64}$/i.test(t)) return t.toLowerCase();
  try {
    const d = nip19Decode(t);
    if (d.type === "note" || d.type === "nevent") return d.hex;
  } catch {
    /* not bech32 */
  }
  return undefined;
}

export const decodePubkey = (s: string) => toPubkeyHex(decodeURIComponent(s));
