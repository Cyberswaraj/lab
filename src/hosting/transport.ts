import { verifyNostrEvent, type NostrEvent } from "../crypto/wallet";
import { matchFilter } from "../nostr/events";
import { compareNewest } from "../nostr/pool";
import type { NostrFilter } from "../os/types";
import { isLabHost } from "./namespace";
import { mutateHosting, readFleet, resolveRelay, watchHosting } from "./state";

export const SOCKET_OPEN = 1;
export interface RelaySocket {
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent<string>) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(text: string): void;
}

const MAX_EVENTS = 1000;
const MAX_FRAME = 64_000;
const hex32 = /^[a-f0-9]{64}$/;
const validEvent = (e: Partial<NostrEvent> | null): e is NostrEvent => !!e &&
  typeof e.id === "string" && hex32.test(e.id) && typeof e.pubkey === "string" && hex32.test(e.pubkey) &&
  typeof e.sig === "string" && /^[a-f0-9]{128}$/.test(e.sig) && typeof e.created_at === "number" &&
  Number.isSafeInteger(e.created_at) && e.created_at >= 0 && typeof e.kind === "number" &&
  Number.isInteger(e.kind) && e.kind >= 0 && e.kind <= 65535 && typeof e.content === "string" &&
  Array.isArray(e.tags) && e.tags.every((tag) => Array.isArray(tag) && tag.length > 0 && tag.every((item) => typeof item === "string")) &&
  verifyNostrEvent(e as NostrEvent);

function validFilter(f: unknown): f is NostrFilter {
  if (!f || typeof f !== "object" || Array.isArray(f)) return false;
  return Object.entries(f).every(([key, value]) => {
    if (key === "limit" || key === "since" || key === "until") return Number.isSafeInteger(value) && value >= 0;
    if (key === "kinds") return Array.isArray(value) && value.every((v) => Number.isInteger(v) && v >= 0 && v <= 65535);
    if (["authors", "ids", "#e", "#p"].includes(key)) return Array.isArray(value) && value.every((v) => typeof v === "string" && hex32.test(v));
    if (/^#[a-z]$/i.test(key)) return Array.isArray(value) && value.every((v) => typeof v === "string");
    return false;
  });
}

function replacementKey(ev: NostrEvent) {
  const { kind, pubkey } = ev;
  if (kind === 0 || kind === 3 || (kind >= 10000 && kind < 20000)) return JSON.stringify([pubkey, kind]);
  if (kind >= 30000 && kind < 40000) return JSON.stringify([pubkey, kind, ev.tags.find((t) => t[0] === "d")?.[1] ?? ""]);
}

/** Both transports share the same pool parser, verification, logging, ACKs and subscription lifecycle. */
export function createRelaySocket(url: string): RelaySocket {
  const parsed = new URL(url);
  // Always intercept this namespace, including unknown hosts and a DNS root dot. Never fall back to a native socket.
  return isLabHost(parsed.hostname) ? new HostedSocket(parsed) : new WebSocket(url);
}

class HostedSocket implements RelaySocket {
  readyState = 0;
  onopen: RelaySocket["onopen"] = null;
  onmessage: RelaySocket["onmessage"] = null;
  onerror: RelaySocket["onerror"] = null;
  onclose: RelaySocket["onclose"] = null;
  private subs = new Map<string, { filters: NostrFilter[]; initial: Set<string> }>();
  private queue = Promise.resolve();
  private unwatch?: () => void;

  constructor(private url: URL) {
    this.enqueue(async () => {
      if (url.protocol !== "wss:" || url.port || url.pathname !== "/" || url.search || url.hash) {
        return this.fail("Use the simulated wss:// hostname on the default port and root path.");
      }
      const route = await this.route();
      if (!route) return;
      this.unwatch = watchHosting(({ owner, event }) => {
        if (owner !== route.owner) return;
        this.enqueue(async () => {
          if (!await this.route() || !event) return;
          for (const [id, { filters, initial }] of this.subs) {
            if (!initial.has(event.id) && filters.some((filter) => matchFilter(filter, event))) this.frame(["EVENT", id, event]);
          }
        });
      });
      this.readyState = SOCKET_OPEN;
      this.onopen?.(new Event("open"));
    });
  }

  private enqueue(work: () => Promise<void>) {
    this.queue = this.queue.then(async () => {
      if (this.readyState !== 3) await work();
    }).catch(() => this.fail("Could not read or write the simulated relay's browser storage."));
  }

  private async route() {
    const result = resolveRelay(await readFleet(), this.url);
    if (!result.account) return this.fail(result.error);
    return result;
  }

  private frame(data: unknown[]) {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(data) }));
  }

  private fail(message: string) {
    if (this.readyState === 3) return;
    this.frame(["NOTICE", `lab simulation: ${message}`]);
    this.readyState = 3;
    this.subs.clear();
    this.unwatch?.();
    this.onerror?.(new Event("error"));
    this.onclose?.(new CloseEvent("close"));
  }

  send(text: string) {
    this.enqueue(async () => {
      const route = await this.route();
      if (!route) return;
      let message: unknown;
      try { message = JSON.parse(text); } catch { /* handled below */ }
      if (!Array.isArray(message)) return this.frame(["NOTICE", "invalid: expected a JSON array"]);
      const [type, value, ...args] = message;
      if (type === "REQ" && typeof value === "string") {
        this.subs.delete(value);
        if (!value || value.length > 64 || !args.length || !args.every(validFilter)) {
          return this.frame(["CLOSED", value, "invalid: use a valid subscription id and NIP-01 filters"]);
        }
        const newest = [...route.account.events].sort(compareNewest);
        const initial = new Map<string, NostrEvent>();
        for (const filter of args) {
          for (const event of newest.filter((ev) => matchFilter(filter, ev)).slice(0, filter.limit ?? newest.length)) {
            initial.set(event.id, event);
          }
        }
        this.subs.set(value, { filters: args, initial: new Set(initial.keys()) });
        for (const event of [...initial.values()].sort(compareNewest)) this.frame(["EVENT", value, event]);
        this.frame(["EOSE", value]);
      } else if (type === "CLOSE" && typeof value === "string") {
        this.subs.delete(value);
      } else if (type === "EVENT") {
        const id = typeof value?.id === "string" ? value.id : "";
        if (text.length > MAX_FRAME) return this.frame(["OK", id, false, "invalid: event exceeds lab size limit"]);
        if (!validEvent(value)) return this.frame(["OK", id, false, "invalid: event id, signature or fields"]);
        const result = await mutateHosting(route.owner, (account, fleet) => {
          const current = resolveRelay(fleet, this.url);
          if (!account || current.owner !== route.owner) return "unrouted";
          const events = account.events;
          if (events.some((event) => event.id === value.id)) return "duplicate";
          if (value.kind >= 20000 && value.kind < 30000) return "ephemeral";
          const key = replacementKey(value);
          const index = key === undefined ? -1 : events.findIndex((ev) => replacementKey(ev) === key);
          if (index >= 0 && compareNewest(value, events[index]) >= 0) return "older";
          if (index < 0 && events.length >= MAX_EVENTS) return "full";
          if (index < 0) events.push(value);
          else events[index] = value;
          return "stored";
        }, value);
        if (result === "unrouted") return this.fail("The simulated DNS or TLS route changed.");
        if (result === "older") return this.frame(["OK", id, false, "invalid: a newer version is already stored"]);
        if (result === "full") return this.frame(["OK", id, false, "rate-limited: this lab relay is full"]);
        this.frame(["OK", id, true, result === "duplicate" ? "duplicate: already stored" : ""]);
      } else {
        this.frame(["NOTICE", "invalid: unsupported or malformed NIP-01 frame"]);
      }
    });
  }
}
