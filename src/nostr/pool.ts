import { create } from "zustand";
import { verifyNostrEvent, type NostrEvent } from "../crypto/wallet";
import { os } from "../os/api";
import type { NostrFilter } from "../os/types";
import { normaliseRelay } from "./identity";

/*
 * Real relay connections (NIP-01 over WebSocket), shared by every Nostr client in the OS. Every frame sent and
 * received goes into `useRelayLog`, so "advanced mode" in any client can show exactly what went over the wire.
 *
 *   out: ["REQ", subId, filter...]  ["EVENT", event]  ["CLOSE", subId]
 *   in:  ["EVENT", subId, event]  ["EOSE", subId]  ["OK", id, accepted, message]  ["NOTICE", msg]  ["CLOSED", subId, msg]
 */

export type RelayStatus = "connecting" | "open" | "closed" | "error";

export interface Frame {
  seq: number;
  t: number;
  relay: string;
  dir: "out" | "in";
  /** Which client caused it ("chirp", "flock.lab", "inspector", "cli"), when known. */
  client?: string;
  data: unknown[];
}

interface RelayLogState {
  frames: Frame[];
  status: Record<string, RelayStatus>;
  clear(): void;
}

const MAX_FRAMES = 1500;
let frameSeq = 0;

export const useRelayLog = create<RelayLogState>()((set) => ({
  frames: [],
  status: {},
  clear: () => set({ frames: [] }),
}));

function log(relay: string, dir: Frame["dir"], data: unknown[], client?: string) {
  const frame: Frame = { seq: ++frameSeq, t: Date.now(), relay, dir, data, client };
  useRelayLog.setState((s) => ({ frames: [...s.frames.slice(-(MAX_FRAMES - 1)), frame] }));
}

function setStatus(relay: string, status: RelayStatus) {
  useRelayLog.setState((s) => ({ status: { ...s.status, [relay]: status } }));
}

/** Relays each event id was seen on (for "seen on 2 relays" and relay hints). */
const seen = new Map<string, Set<string>>();
export const seenOn = (id: string) => [...(seen.get(id) ?? [])];

interface SubHandlers {
  client: string;
  onEvent(ev: NostrEvent, relay: string): void;
  onEose(relay: string): void;
  onClosed(relay: string, message: string): void;
}

class RelayConnection {
  ws: WebSocket | null = null;
  private queue: string[] = [];
  private subs = new Map<string, { filters: NostrFilter[]; h: SubHandlers }>();
  private oks = new Map<string, (r: { ok: boolean; message: string }) => void>();
  private retry = 0;

  constructor(readonly url: string) {}

  private connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    setStatus(this.url, "connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      setStatus(this.url, "error");
      this.failPending("could not connect");
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      setStatus(this.url, "open");
      // Re-send live subscriptions after a reconnect, then anything queued.
      for (const [id, { filters, h }] of this.subs) this.rawSend(["REQ", id, ...filters], h.client, true);
      const q = this.queue;
      this.queue = [];
      for (const m of q) ws.send(m);
    };
    ws.onmessage = (m) => this.receive(String(m.data));
    ws.onerror = () => setStatus(this.url, "error");
    ws.onclose = () => {
      if (useRelayLog.getState().status[this.url] !== "error") setStatus(this.url, "closed");
      this.ws = null;
      this.failPending("connection closed");
      // Reconnect while someone is still subscribed, with backoff (max ~30 s, gives up after 6 tries).
      if (this.subs.size && this.retry < 6) {
        const delay = Math.min(30_000, 1000 * 2 ** this.retry++);
        setTimeout(() => this.subs.size && this.connect(), delay);
      }
    };
  }

  private failPending(message: string) {
    for (const [, resolve] of this.oks) resolve({ ok: false, message });
    this.oks.clear();
    this.queue = [];
  }

  /** Send a message, connecting first if needed. `skipLog` for replays already logged once. */
  rawSend(msg: unknown[], client?: string, skipLog = false) {
    if (!skipLog) log(this.url, "out", msg, client);
    const text = JSON.stringify(msg);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(text);
    else {
      this.queue.push(text);
      this.connect();
    }
  }

  private receive(text: string) {
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (!Array.isArray(msg)) return;
    const [type] = msg;
    const sub = typeof msg[1] === "string" ? this.subs.get(msg[1]) : undefined;
    log(this.url, "in", msg, sub?.h.client);
    if (type === "EVENT" && sub && msg[2] && typeof msg[2] === "object") {
      const ev = msg[2] as NostrEvent;
      if (!verifyNostrEvent(ev)) return; // bad id or signature: drop it (it stays visible in the frame log)
      let set = seen.get(ev.id);
      if (!set) seen.set(ev.id, (set = new Set()));
      set.add(this.url);
      sub.h.onEvent(ev, this.url);
    } else if (type === "EOSE" && sub) {
      sub.h.onEose(this.url);
    } else if (type === "CLOSED" && sub) {
      this.subs.delete(msg[1] as string);
      sub.h.onClosed(this.url, String(msg[2] ?? ""));
    } else if (type === "OK" && typeof msg[1] === "string") {
      const resolve = this.oks.get(msg[1]);
      if (resolve) {
        this.oks.delete(msg[1]);
        resolve({ ok: msg[2] === true, message: String(msg[3] ?? "") });
      }
    }
  }

  subscribe(id: string, filters: NostrFilter[], h: SubHandlers) {
    this.subs.set(id, { filters, h });
    this.rawSend(["REQ", id, ...filters], h.client);
  }

  unsubscribe(id: string, client?: string) {
    if (!this.subs.delete(id)) return;
    if (this.ws?.readyState === WebSocket.OPEN) this.rawSend(["CLOSE", id], client);
  }

  publish(ev: NostrEvent, client: string, timeoutMs: number): Promise<{ ok: boolean; message: string }> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.oks.delete(ev.id);
        resolve({ ok: false, message: "no answer from relay" });
      }, timeoutMs);
      this.oks.set(ev.id, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      this.rawSend(["EVENT", ev], client);
    });
  }
}

const connections = new Map<string, RelayConnection>();
function conn(url: string) {
  const u = normaliseRelay(url);
  let c = connections.get(u);
  if (!c) connections.set(u, (c = new RelayConnection(u)));
  return c;
}

let subSeq = 0;

export interface Subscription {
  id: string;
  close(): void;
}

export interface SubscribeOptions {
  client: string;
  relays: string[];
  filters: NostrFilter[];
  /** Called once per event id (the first relay that sent it). */
  onEvent(ev: NostrEvent, relay: string): void;
  /** Called when every relay has sent EOSE (or failed). */
  onEose?(): void;
}

/** Open a subscription on several relays. Events are signature-checked and de-duplicated. */
export function subscribe(o: SubscribeOptions): Subscription {
  const id = `${o.client.replace(/[^a-z0-9]/gi, "")}-${++subSeq}`;
  const got = new Set<string>();
  const pending = new Set(o.relays.map(normaliseRelay));
  const done = (relay: string) => {
    if (pending.delete(relay) && pending.size === 0) o.onEose?.();
  };
  const h: SubHandlers = {
    client: o.client,
    onEvent: (ev, relay) => {
      if (got.has(ev.id)) return;
      got.add(ev.id);
      o.onEvent(ev, relay);
    },
    onEose: done,
    onClosed: done,
  };
  for (const r of pending) conn(r).subscribe(id, o.filters, h);
  // A relay that never answers (wrong host, offline) must not hold up EOSE forever.
  setTimeout(() => [...pending].forEach(done), 8000);
  os.emit({ type: "nostr:subscribed", client: o.client, filters: o.filters, relays: [...pending] });
  return { id, close: () => o.relays.forEach((r) => conn(r).unsubscribe(id, o.client)) };
}

/** Fetch stored events matching filters, then close the subscription (EOSE from all relays or timeout). */
export function fetchEvents(o: { client: string; relays: string[]; filters: NostrFilter[]; timeoutMs?: number }): Promise<NostrEvent[]> {
  return new Promise((resolve) => {
    const events: NostrEvent[] = [];
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      sub.close();
      resolve(events.sort((a, b) => b.created_at - a.created_at));
    };
    const sub = subscribe({ ...o, onEvent: (ev) => events.push(ev), onEose: finish });
    setTimeout(finish, o.timeoutMs ?? 6000);
  });
}

export interface PublishResult {
  relay: string;
  ok: boolean;
  message: string;
}

/** Send a signed event to relays and wait for each one's OK. */
export async function publish(o: { client: string; event: NostrEvent; relays: string[]; timeoutMs?: number }): Promise<PublishResult[]> {
  const results = await Promise.all(
    o.relays.map(async (r) => ({ relay: normaliseRelay(r), ...(await conn(r).publish(o.event, o.client, o.timeoutMs ?? 6000)) })),
  );
  for (const r of results) {
    if (!r.ok) continue;
    let set = seen.get(o.event.id);
    if (!set) seen.set(o.event.id, (set = new Set()));
    set.add(r.relay);
  }
  os.emit({
    type: "nostr:published",
    client: o.client,
    kind: o.event.kind,
    id: o.event.id,
    relays: results.map((r) => r.relay),
    accepted: results.filter((r) => r.ok).length,
  });
  return results;
}
