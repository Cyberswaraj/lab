import { create } from "zustand";
import { verifyNostrEvent, type NostrEvent } from "../crypto/wallet";
import { createRelaySocket, SOCKET_OPEN, type RelaySocket } from "../hosting/transport";
import { os } from "../os/api";
import type { NostrFilter } from "../os/types";
import { normaliseRelay } from "./relay-address";

/*
 * NIP-01 relay connections, shared by every Nostr client. Public relays use WebSocket; .swaraj uses an in-browser
 * transport. Both feed `useRelayLog`, so advanced mode shows the actual protocol frames in either case.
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
  /** Which client caused it ("chirp", "flock.swaraj", "inspector", "cli"), when known. */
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
type EventOrder = Pick<NostrEvent, "id" | "created_at">;
export const compareNewest = (a: EventOrder, b: EventOrder) =>
  b.created_at - a.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

interface SubHandlers {
  client: string;
  onEvent(ev: NostrEvent, relay: string): void;
  onEose(relay: string, complete: boolean): void;
  onClosed(relay: string, message: string): void;
  onReadError?(relay: string): void;
}

type RelayAck = ["OK", string, boolean, string, string?];
type PublishOutcome = { message: string } & (
  | { ok: true; delivery: "accepted"; ack: RelayAck }
  | { ok: false; delivery: "rejected"; ack: RelayAck }
  | { ok: false; delivery: "unknown" | "not-sent"; ack?: never }
);

class RelayConnection {
  ws: RelaySocket | null = null;
  private subs = new Map<string, { filters: NostrFilter[]; h: SubHandlers }>();
  private pending = new Map<string, { event: NostrEvent; client: string; sent: boolean; finish(result: PublishOutcome): void }>();
  private expired = new Set<string>(); // an OK can still arrive for a timed-out send on this socket
  private retry = 0;

  constructor(readonly url: string) {}

  private connect() {
    if (this.ws) return;
    setStatus(this.url, "connecting");
    let ws: RelaySocket;
    try {
      ws = createRelaySocket(this.url);
    } catch {
      setStatus(this.url, "error");
      this.failPending("could not connect");
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      setStatus(this.url, "open");
      // Re-send live subscriptions after a reconnect, then pending events not yet sent.
      for (const [id, { filters, h }] of this.subs) this.rawSend(["REQ", id, ...filters], h.client, true);
      for (const id of this.pending.keys()) this.sendEvent(id);
    };
    ws.onmessage = (m) => { if (this.ws === ws) this.receive(String(m.data)); };
    ws.onerror = () => { if (this.ws === ws) setStatus(this.url, "error"); };
    ws.onclose = () => {
      if (this.ws !== ws) return;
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
    for (const p of this.pending.values()) p.finish({ ok: false, delivery: p.sent ? "unknown" : "not-sent", message });
    this.expired.clear();
    for (const { h } of this.subs.values()) h.onReadError?.(this.url);
  }

  /** `skipLog` for subscription requests already recorded at subscribe time. */
  private rawSend(msg: unknown[], client?: string, skipLog = false) {
    if (!skipLog) log(this.url, "out", msg, client);
    this.ws?.send(JSON.stringify(msg));
  }

  private sendEvent(id: string) {
    const p = this.pending.get(id);
    if (!p || p.sent || this.ws?.readyState !== SOCKET_OPEN) return;
    try {
      p.sent = true;
      this.rawSend(["EVENT", p.event], p.client);
    } catch {
      // Treat an exception once send was attempted conservatively.
      this.expired.add(id);
      p.finish({ ok: false, delivery: "unknown", message: "could not send to relay" });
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
    if (type === "EVENT" && sub) {
      const ev = msg[2] as NostrEvent;
      if (!ev || !Number.isSafeInteger(ev.created_at) || ev.created_at < 0 || typeof ev.content !== "string" ||
        !Array.isArray(ev.tags) || !ev.tags.every((tag) => Array.isArray(tag) && tag.every((item) => typeof item === "string")) ||
        !verifyNostrEvent(ev)) {
        sub.h.onReadError?.(this.url);
        return; // bad id or signature: drop it (it stays visible in the frame log)
      }
      let set = seen.get(ev.id);
      if (!set) seen.set(ev.id, (set = new Set()));
      set.add(this.url);
      sub.h.onEvent(ev, this.url);
    } else if (type === "EOSE" && sub) {
      // NIP-67 can flag incomplete results, even though EOSE was received.
      const hints = msg[2];
      const complete = msg.length === 2 || (msg.length === 3 && Array.isArray(hints) &&
        hints.every((hint) => typeof hint === "string" && hint !== "more" && hint !== "auth"));
      sub.h.onEose(this.url, complete);
    } else if (type === "CLOSED" && sub) {
      this.subs.delete(msg[1] as string);
      sub.h.onClosed(this.url, String(msg[2] ?? ""));
    } else if (type === "OK" && typeof msg[1] === "string" && typeof msg[2] === "boolean" && typeof msg[3] === "string" &&
      (msg.length === 4 || (msg.length === 5 && typeof msg[4] === "string"))) {
      const ack = msg as RelayAck;
      const [, id, ok, message] = ack;
      if (this.expired.delete(id)) return;
      const p = this.pending.get(id);
      if (p?.sent) p.finish(ok ? { ok, delivery: "accepted", message, ack } : { ok, delivery: "rejected", message, ack });
    }
  }

  subscribe(id: string, filters: NostrFilter[], h: SubHandlers) {
    this.subs.set(id, { filters, h });
    if (this.ws?.readyState === SOCKET_OPEN) this.rawSend(["REQ", id, ...filters], h.client);
    else {
      log(this.url, "out", ["REQ", id, ...filters], h.client);
      this.connect(); // onopen sends the REQ; don't queue a duplicate or an already closed subscription
    }
  }

  unsubscribe(id: string, client?: string) {
    if (!this.subs.delete(id)) return;
    if (this.ws?.readyState === SOCKET_OPEN) this.rawSend(["CLOSE", id], client);
  }

  publish(ev: NostrEvent, client: string, timeoutMs: number): Promise<PublishOutcome> {
    if (this.pending.has(ev.id) || this.expired.has(ev.id)) {
      return Promise.resolve({ ok: false, delivery: "unknown", message: "still waiting for a previous acknowledgement for this id" });
    }
    return new Promise((resolve) => {
      const p = { event: ev, client, sent: false, finish: (r: PublishOutcome) => {
        clearTimeout(timer);
        this.pending.delete(ev.id);
        resolve(r);
      } };
      const timer = setTimeout(() => {
        if (p.sent) this.expired.add(ev.id);
        p.finish({ ok: false, delivery: p.sent ? "unknown" : "not-sent", message: "no answer from relay" });
      }, timeoutMs);
      this.pending.set(ev.id, p);
      this.connect();
      this.sendEvent(ev.id);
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
  /** For authoritative reads: mark each initial query complete only on EOSE, not a fault. */
  onReadResult?(relay: string, complete: boolean): void;
}

/** Open a subscription on several relays. Events are signature-checked and de-duplicated. */
export function subscribe(o: SubscribeOptions): Subscription {
  const id = `${o.client.replace(/[^a-z0-9]/gi, "")}-${++subSeq}`;
  const got = new Set<string>();
  const relays = [...new Set(o.relays.map(normaliseRelay))];
  const pending = new Set(relays);
  const done = (relay: string, complete: boolean) => {
    if (!pending.delete(relay)) return;
    o.onReadResult?.(relay, complete);
    if (pending.size === 0) queueMicrotask(() => { clearTimeout(timer); o.onEose?.(); });
  };
  const h: SubHandlers = {
    client: o.client,
    onEvent: (ev, relay) => {
      if (got.has(ev.id)) return;
      got.add(ev.id);
      o.onEvent(ev, relay);
    },
    onEose: done,
    onClosed: (relay) => done(relay, false),
    onReadError: o.onReadResult && ((relay) => done(relay, false)),
  };
  // A relay that never answers (wrong host, offline) must not hold up EOSE forever.
  const timer = setTimeout(() => [...pending].forEach((relay) => done(relay, false)), 8000);
  os.emit({ type: "nostr:subscribed", client: o.client, filters: o.filters, relays });
  for (const r of relays) conn(r).subscribe(id, o.filters, h);
  return { id, close: () => { clearTimeout(timer); relays.forEach((r) => conn(r).unsubscribe(id, o.client)); } };
}

interface FetchOptions { client: string; relays: string[]; filters: NostrFilter[]; timeoutMs?: number }

/** Snapshot completeness is explicit: even a partial read may contain usable events for display. */
export function fetchSnapshot(o: FetchOptions): Promise<{ events: NostrEvent[]; complete: boolean }> {
  if (!o.relays.length) return Promise.resolve({ events: [], complete: false });
  return new Promise((resolve) => {
    const events: NostrEvent[] = [];
    const completed = new Set<string>();
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      sub.close();
      resolve({
        events: events.sort(compareNewest),
        complete: o.relays.every((relay) => completed.has(normaliseRelay(relay))),
      });
    };
    const sub = subscribe({ ...o, onEvent: (ev) => events.push(ev), onEose: finish,
      onReadResult: (relay, complete) => { if (complete) completed.add(relay); },
    });
    const timer = setTimeout(finish, o.timeoutMs ?? 6000);
  });
}

/** Fetch stored events for display; callers doing replacements must check snapshot completeness. */
export async function fetchEvents(o: FetchOptions): Promise<NostrEvent[]> {
  return (await fetchSnapshot(o)).events;
}

export type PublishResult = PublishOutcome & { relay: string };

/** Send a signed event to relays and wait for each one's OK. */
export async function publish(o: { client: string; event: NostrEvent; relays: string[]; timeoutMs?: number }): Promise<PublishResult[]> {
  const relays = [...new Set(o.relays.map(normaliseRelay))];
  const results = await Promise.all(
    relays.map(async (relay) => ({ relay, ...(await conn(relay).publish(o.event, o.client, o.timeoutMs ?? 6000)) })),
  );
  for (const r of results) {
    if (!r.ok) continue;
    let set = seen.get(o.event.id);
    if (!set) seen.set(o.event.id, (set = new Set()));
    set.add(r.relay);
  }
  const acceptedRelays = results.filter((r) => r.ok).map((r) => r.relay);
  os.emit({
    type: "nostr:published",
    client: o.client,
    kind: o.event.kind,
    id: o.event.id,
    pubkey: o.event.pubkey,
    relays,
    accepted: acceptedRelays.length,
    acceptedRelays,
  });
  return results;
}
