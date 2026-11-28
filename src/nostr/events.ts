import { create } from "zustand";
import { signNostrEvent, verifyNostrEvent, type NostrEvent } from "../crypto/wallet";
import { os } from "../os/api";
import { idbStorage } from "../os/persist";
import type { NostrFilter, ProfileId } from "../os/types";
import { myKeys, myRelays, readRelays, signAsMe, writeRelays } from "./identity";
import { recordConfirmedFollow, recordFollowRead } from "./lesson-evidence";
import { compareNewest, fetchEvents, fetchSnapshot, publish, type PublishResult } from "./pool";

/* Shared Nostr data helpers: kinds, profiles (kind 0), follow lists (kind 3), notes, reactions, reposts. */

export const KIND_NAMES: Record<number, string> = {
  0: "profile (metadata)",
  1: "short text note",
  3: "follow list",
  5: "deletion request",
  6: "repost",
  7: "reaction",
  10002: "relay list",
  30023: "long-form article",
};
export const kindName = (k: number) => KIND_NAMES[k] ?? `kind ${k}`;

export interface ProfileMeta {
  name?: string;
  display_name?: string;
  about?: string;
  picture?: string;
  banner?: string;
  website?: string;
  nip05?: string;
  lud16?: string;
}

function parseMetaObject(ev: NostrEvent): Record<string, unknown> | undefined {
  try {
    const m = JSON.parse(ev.content);
    return m && typeof m === "object" && !Array.isArray(m) ? m : undefined;
  } catch {
    return undefined;
  }
}

export const parseMeta = (ev: NostrEvent): ProfileMeta => parseMetaObject(ev) ?? {};

export const displayName = (meta: ProfileMeta | undefined, fallback: string) =>
  meta?.display_name?.trim() || meta?.name?.trim() || fallback;

/* ---------------- profile cache (kind 0, newest wins), shared by all clients ---------------- */

interface CachedProfile {
  meta: ProfileMeta;
  event: NostrEvent;
}

export const useProfileCache = create<{ profiles: Record<string, CachedProfile> }>()(() => ({ profiles: {} }));

/** Remember a kind 0 event if it's newer than what we have. */
export function ingestProfile(ev: NostrEvent) {
  if (ev.kind !== 0) return;
  const cur = useProfileCache.getState().profiles[ev.pubkey];
  if (cur && cur.event.created_at >= ev.created_at) return;
  useProfileCache.setState((s) => ({ profiles: { ...s.profiles, [ev.pubkey]: { meta: parseMeta(ev), event: ev } } }));
}

const requested = new Set<string>();

/** Fetch profiles we haven't asked for yet (batched into one REQ). */
export async function loadProfiles(pubkeys: string[], client: string, relays = readRelays()) {
  const missing = [...new Set(pubkeys)].filter((p) => !requested.has(p));
  if (!missing.length) return;
  missing.forEach((p) => requested.add(p));
  const events = await fetchEvents({ client, relays, filters: [{ kinds: [0], authors: missing }] });
  events.forEach(ingestProfile);
}

export const useProfileMeta = (pubkey: string | undefined) =>
  useProfileCache((s) => (pubkey ? s.profiles[pubkey]?.meta : undefined));

/* ---------------- building events ---------------- */

export interface Published {
  event: NostrEvent;
  results: PublishResult[];
}

async function signAndPublish(client: string, kind: number, content: string, tags: string[][] = []): Promise<Published> {
  const event = signAsMe(kind, content, tags);
  const results = await publish({ client, event, relays: writeRelays() });
  return { event, results };
}

/** Patch only edited fields; on the wire kind 0 still replaces the whole profile. */
export function patchProfile(client: string, me: string, changes: Record<string, string>): Promise<Published> {
  return updateReplaceable(client, me, 0, "profile", (latest) => {
    const current = latest ? parseMetaObject(latest) : {};
    if (!current) throw new Error("Your latest profile has invalid metadata. Nothing was published.");
    const meta = new Map(Object.entries(current));
    for (const [field, value] of Object.entries(changes)) {
      if (value.trim() === "") meta.delete(field);
      else meta.set(field, value);
    }
    return { content: JSON.stringify(Object.fromEntries(meta)), tags: latest?.tags ?? [] };
  }, (_, event) => ingestProfile(event));
}

/** Report an acknowledged app action separately from the relay's kind-only publish telemetry. */
async function publishNoteAction(
  client: string, kind: 1 | 7, content: string, tags: string[][],
  action: "post" | "reply" | "like", target?: NostrEvent,
): Promise<Published> {
  const profile = os.profile().id;
  const published = await signAndPublish(client, kind, content, tags);
  const { event, results } = published;
  if (results.some((r) => r.ok) && os.profile().id === profile && myKeys(profile)?.pubkeyHex === event.pubkey &&
    (action === "post" || (target?.kind === 1 && verifyNostrEvent(target)))) {
    os.emit({ type: "nostr:note-action", client, action, pubkey: event.pubkey, targetPubkey: target?.pubkey });
  }
  return published;
}

/** Kind 1 note; `replyTo` adds NIP-10 marked e tags and p tags. Hashtags become `t` tags. */
export function publishNote(client: string, content: string, replyTo?: NostrEvent): Promise<Published> {
  const tags: string[][] = [];
  if (replyTo) {
    const root = replyTo.tags.find((t) => t[0] === "e" && t[3] === "root");
    if (root) tags.push(["e", root[1], root[2] ?? "", "root"], ["e", replyTo.id, "", "reply"]);
    else tags.push(["e", replyTo.id, "", "root"]);
    const ps = new Set([replyTo.pubkey, ...replyTo.tags.filter((t) => t[0] === "p").map((t) => t[1])]);
    ps.forEach((p) => tags.push(["p", p]));
  }
  for (const m of content.matchAll(/(?:^|\s)#([\p{L}\p{N}_]+)/gu)) tags.push(["t", m[1].toLowerCase()]);
  return publishNoteAction(client, 1, content, tags, replyTo ? "reply" : "post", replyTo);
}

/** Kind 7 reaction ("+" = like). */
export const publishReaction = (client: string, target: NostrEvent, content = "+") => {
  const tags = [["e", target.id], ["p", target.pubkey], ["k", String(target.kind)]];
  return content === "+" ? publishNoteAction(client, 7, content, tags, "like", target) : signAndPublish(client, 7, content, tags);
};

/** Kind 6 repost (the reposted event as JSON content). */
export const publishRepost = (client: string, target: NostrEvent) =>
  signAndPublish(client, 6, JSON.stringify(target), [["e", target.id, ""], ["p", target.pubkey]]);

/* ---------------- follow list (kind 3) ---------------- */

/** The newest follow list of `pubkey` on the given relays, or undefined. */
export async function fetchFollowList(pubkey: string, client: string, relays = readRelays()): Promise<NostrEvent | undefined> {
  const events = await fetchEvents({ client, relays, filters: [{ kinds: [3], authors: [pubkey], limit: 1 }] });
  return events.find((ev) => ev.kind === 3 && ev.pubkey === pubkey);
}

export const followsOf = (list: NostrEvent | undefined) =>
  (list?.tags ?? []).filter((t) => t[0] === "p" && /^[0-9a-f]{64}$/.test(t[1] ?? "")).map((t) => t[1]);

/** Call from a follow-list view, with a list received from that client's relay subscription. */
export function reportFollowRead(client: string, list: NostrEvent | undefined) {
  if (!list || list.kind !== 3 || list.pubkey !== myKeys()?.pubkeyHex) return;
  recordFollowRead(os.profile().id, client, list);
  os.emit({ type: "nostr:follow-list-read", client, owner: list.pubkey, eventId: list.id, targets: followsOf(list) });
}

type WriteMark = Pick<NostrEvent, "id" | "created_at"> & { acknowledged: boolean };
const replacementJournal = idbStorage<WriteMark>();
const replacements = new Map<string, Promise<Published>>();

/** Serialize read/modify/write per owner, including across tabs where Web Locks are available. */
async function updateReplaceable(
  client: string, me: string, kind: 0 | 3, label: string,
  build: (latest: NostrEvent | undefined) => Pick<NostrEvent, "content" | "tags">,
  onAccepted: (user: ProfileId, event: NostrEvent) => void,
): Promise<Published> {
  const user = os.profile().id;
  const lock = `lab:nostr:replace:${me}`;
  const key = `${lock}:${kind}`;
  const run = async () => {
    const keys = myKeys(user);
    const relays = myRelays(user);
    const settings = JSON.stringify(relays);
    const unchanged = () => os.profile().id === user && myKeys(user)?.pubkeyHex === me && JSON.stringify(myRelays(user)) === settings;
    if (!keys || !unchanged()) throw new Error("Identity or relay settings changed. Try again.");

    const readers = relays.filter((r) => r.read).map((r) => r.url);
    const writers = relays.filter((r) => r.write);
    if (!writers.length) throw new Error(`You have no write relays. Enable Write before updating your ${label}.`);
    if (writers.some((r) => !r.read)) throw new Error(`Enable Read on every write relay before updating your ${label}.`);

    const previous = await replacementJournal.getItem(key);
    const snapshot = await fetchSnapshot({ client, relays: readers, filters: [{ kinds: [kind], authors: [me], limit: 1 }] });
    if (!snapshot.complete || snapshot.events.some((ev) => ev.kind !== kind || ev.pubkey !== me)) {
      throw new Error(`Couldn't safely read your current ${label} from all read relays. Nothing was published.`);
    }
    if (!unchanged()) throw new Error("Identity or relay settings changed. Nothing was published; try again.");

    const latest = snapshot.events[0];
    const mark = previous?.state;
    // A complete REQ can still be stale. An unresolved send must itself be the winning event
    // before we build on it: a different (even newer) event might not include the change.
    if (mark && (!latest || (latest.id !== mark.id &&
      (!mark.acknowledged || compareNewest(latest, mark) >= 0)))) {
      throw new Error(`Your previous ${label} update is not yet visible on your read relays. Nothing was published; try again once it is readable.`);
    }

    const { content, tags } = build(latest);
    const timestamp = Math.max(Math.floor(Date.now() / 1000), latest ? latest.created_at + 1 : 0);
    const event = signNostrEvent(keys.secretHex, content, timestamp, kind, tags);
    const pending = { id: event.id, created_at: event.created_at, acknowledged: false };
    const restore = () => previous ? replacementJournal.setItem(key, previous) : replacementJournal.removeItem(key);
    // Journal before EVENT, so even a reload during the send cannot make the next edit unsafe.
    await replacementJournal.setItem(key, { state: pending });
    if (!unchanged()) {
      await restore();
      throw new Error("Identity or relay settings changed. Nothing was published; try again.");
    }
    const results = await publish({ client, event, relays: writers.map((r) => r.url) });
    const accepted = results.some((r) => r.ok);
    if (!results.some((r) => r.delivery === "unknown")) {
      if (accepted) await replacementJournal.setItem(key, { state: { ...pending, acknowledged: true } });
      else await restore();
    }
    if (accepted) onAccepted(user, event);
    return { event, results };
  };

  const previous = replacements.get(me);
  const update = (async () => {
    if (previous) await previous.catch(() => {});
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request(lock, run) : run();
  })();
  replacements.set(me, update);
  try {
    return await update;
  } finally {
    if (replacements.get(me) === update) replacements.delete(me);
  }
}

/** Kind 3 is a whole-list replacement, not an incremental update at the relay. */
export function setFollow(client: string, me: string, target: string, follow: boolean): Promise<Published> {
  return updateReplaceable(client, me, 3, "follow list", (latest) => {
    const tags = [...(latest?.tags ?? [])];
    const isTarget = (t: string[]) => t[0] === "p" && t[1] === target;
    if (follow && !tags.some(isTarget)) tags.push(["p", target]);
    return { content: latest?.content ?? "", tags: follow ? tags : tags.filter((t) => !isTarget(t)) };
  }, (user, event) => {
    recordConfirmedFollow(user, follow ? { owner: me, client, eventId: event.id } : undefined);
    if (os.profile().id === user && myKeys(user)?.pubkeyHex === me) {
      os.emit({ type: "nostr:followed", client, pubkey: target, follow });
    }
  });
}

/* ---------------- misc ---------------- */

/** Does an event match a NIP-01 filter? (Relays do this; clients use it to explain filters.) */
export function matchFilter(f: NostrFilter, ev: NostrEvent): boolean {
  if (f.ids && !f.ids.some((id) => ev.id.startsWith(id))) return false;
  if (f.authors && !f.authors.some((a) => ev.pubkey.startsWith(a))) return false;
  if (f.kinds && !f.kinds.includes(ev.kind)) return false;
  if (f.since !== undefined && ev.created_at < f.since) return false;
  if (f.until !== undefined && ev.created_at > f.until) return false;
  for (const [key, values] of Object.entries(f)) {
    if (!key.startsWith("#") || !Array.isArray(values)) continue;
    const name = key.slice(1);
    if (!ev.tags.some((t) => t[0] === name && values.includes(t[1]))) return false;
  }
  return true;
}

/** "3m", "2h", "5d" or a date. */
export function timeAgo(createdAt: number, now = Date.now() / 1000): string {
  const s = Math.max(0, Math.floor(now - createdAt));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d`;
  return new Date(createdAt * 1000).toLocaleDateString();
}

/** The exact array whose SHA-256 is the event id (NIP-01). */
export const serialiseForId = (ev: Pick<NostrEvent, "pubkey" | "created_at" | "kind" | "tags" | "content">) =>
  JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]);
