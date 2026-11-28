import { create } from "zustand";
import type { NostrEvent } from "../crypto/wallet";
import type { NostrFilter } from "../os/types";
import { readRelays, signAsMe, writeRelays } from "./identity";
import { fetchEvents, publish, type PublishResult } from "./pool";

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

export function parseMeta(ev: NostrEvent): ProfileMeta {
  try {
    const m = JSON.parse(ev.content);
    return m && typeof m === "object" ? (m as ProfileMeta) : {};
  } catch {
    return {};
  }
}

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
  if (kind === 0) ingestProfile(event);
  return { event, results };
}

/** Kind 0: replaces the whole profile, so pass every field you want to keep. */
export const publishProfile = (client: string, meta: ProfileMeta) => {
  const clean = Object.fromEntries(Object.entries(meta).filter(([, v]) => typeof v === "string" && v.trim() !== ""));
  return signAndPublish(client, 0, JSON.stringify(clean));
};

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
  return signAndPublish(client, 1, content, tags);
}

/** Kind 7 reaction ("+" = like). */
export const publishReaction = (client: string, target: NostrEvent, content = "+") =>
  signAndPublish(client, 7, content, [["e", target.id], ["p", target.pubkey], ["k", String(target.kind)]]);

/** Kind 6 repost (the reposted event as JSON content). */
export const publishRepost = (client: string, target: NostrEvent) =>
  signAndPublish(client, 6, JSON.stringify(target), [["e", target.id, ""], ["p", target.pubkey]]);

/* ---------------- follow list (kind 3) ---------------- */

/** The newest follow list of `pubkey` on the given relays, or undefined. */
export async function fetchFollowList(pubkey: string, client: string, relays = readRelays()): Promise<NostrEvent | undefined> {
  const events = await fetchEvents({ client, relays, filters: [{ kinds: [3], authors: [pubkey], limit: 1 }] });
  return events[0];
}

export const followsOf = (list: NostrEvent | undefined) =>
  (list?.tags ?? []).filter((t) => t[0] === "p" && /^[0-9a-f]{64}$/.test(t[1] ?? "")).map((t) => t[1]);

/**
 * Follow or unfollow. Kind 3 replaces the whole list, so this always starts from the newest list on the relays
 * (keeping tags and content other clients put there) instead of a possibly stale local copy.
 */
export async function setFollow(client: string, me: string, target: string, follow: boolean): Promise<Published> {
  const latest = await fetchFollowList(me, client);
  const tags = (latest?.tags ?? []).filter((t) => !(t[0] === "p" && t[1] === target));
  if (follow) tags.push(["p", target]);
  return signAndPublish(client, 3, latest?.content ?? "", tags);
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
