import { nip19Decode, toPubkeyHex } from "../../nostr/nip19";
import type { NostrFilter } from "../../os/types";

/* Relay Inspector: the filter form <-> NIP-01 filter JSON, with validation. Pure functions (unit tested). */

export interface FilterForm {
  kinds: number[];
  authors: string[];
  ids: string[];
  t: string[];
  p: string[];
  e: string[];
  since: string; // datetime-local value or ""
  until: string;
  limit: string;
}

export const EMPTY_FORM: FilterForm = { kinds: [1], authors: [], ids: [], t: [], p: [], e: [], since: "", until: "", limit: "20" };

/** "2026-11-29T12:00" (local time) -> unix seconds. */
export const fromLocalInput = (v: string): number | undefined => {
  if (!v) return undefined;
  const ms = new Date(v).getTime();
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined;
};

/** unix seconds -> "2026-11-29T12:00" in local time. */
export function toLocalInput(unix: number): string {
  const d = new Date(unix * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formToFilter(f: FilterForm): NostrFilter {
  const out: NostrFilter = {};
  if (f.ids.length) out.ids = f.ids;
  if (f.authors.length) out.authors = f.authors;
  if (f.kinds.length) out.kinds = f.kinds;
  if (f.e.length) out["#e"] = f.e;
  if (f.p.length) out["#p"] = f.p;
  if (f.t.length) out["#t"] = f.t;
  const since = fromLocalInput(f.since);
  const until = fromLocalInput(f.until);
  if (since !== undefined) out.since = since;
  if (until !== undefined) out.until = until;
  const limit = parseInt(f.limit, 10);
  if (Number.isFinite(limit) && limit >= 0) out.limit = limit;
  return out;
}

/** Back from a filter to the form, when every field is one the form knows. */
export function filterToForm(f: NostrFilter): FilterForm | undefined {
  const known = new Set(["ids", "authors", "kinds", "#e", "#p", "#t", "since", "until", "limit"]);
  if (Object.keys(f).some((k) => !known.has(k))) return undefined;
  return {
    kinds: f.kinds ?? [],
    authors: f.authors ?? [],
    ids: f.ids ?? [],
    e: f["#e"] ?? [],
    p: f["#p"] ?? [],
    t: f["#t"] ?? [],
    since: f.since !== undefined ? toLocalInput(f.since) : "",
    until: f.until !== undefined ? toLocalInput(f.until) : "",
    limit: f.limit !== undefined ? String(f.limit) : "",
  };
}

const HEX64 = /^[0-9a-f]{64}$/;

/** A pubkey from npub/nprofile/hex. */
export const parsePubkey = (s: string): string | undefined => toPubkeyHex(s);

/** An event id from note/nevent/hex. */
export function parseEventId(s: string): string | undefined {
  const t = s.trim().replace(/^nostr:/, "");
  if (/^[0-9a-f]{64}$/i.test(t)) return t.toLowerCase();
  try {
    const d = nip19Decode(t);
    if (d.type === "note" || d.type === "nevent") return d.hex;
  } catch {
    /* not bech32 */
  }
  return undefined;
}

export const parseTag = (s: string): string | undefined => {
  const t = s.trim().replace(/^#/, "").toLowerCase();
  return t || undefined;
};

const isInt = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;

/**
 * Parse what the user typed in "Edit as JSON": one filter object or an array of them (the REQ sends them all).
 * Returns friendly error messages instead of throwing.
 */
export function parseFilterJson(text: string): { filters: NostrFilter[]; errors: string[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { filters: [], errors: [`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`] };
  }
  const list = Array.isArray(raw) ? raw : [raw];
  const errors: string[] = [];
  if (list.length === 0) errors.push("Give at least one filter: [{ ... }]");
  list.forEach((f, i) => {
    const at = list.length > 1 ? `Filter ${i + 1}: ` : "";
    if (!f || typeof f !== "object" || Array.isArray(f)) {
      errors.push(`${at}each filter must be an object like {"kinds":[1]}`);
      return;
    }
    for (const [k, v] of Object.entries(f as Record<string, unknown>)) {
      if (k === "ids" || k === "authors") {
        if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && HEX64.test(x)))
          errors.push(`${at}"${k}" must be a list of 64-character lowercase hex strings (not npub/note: convert them first)`);
      } else if (k === "kinds") {
        if (!Array.isArray(v) || !v.every((x) => isInt(x) && (x as number) <= 65535)) errors.push(`${at}"kinds" must be a list of whole numbers like [0, 1]`);
      } else if (k === "since" || k === "until" || k === "limit") {
        if (!isInt(v)) errors.push(`${at}"${k}" must be a whole number${k === "limit" ? "" : " (unix time in seconds)"}`);
      } else if (k === "search") {
        if (typeof v !== "string") errors.push(`${at}"search" must be a string`);
      } else if (/^#[a-zA-Z]$/.test(k)) {
        if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) errors.push(`${at}"${k}" must be a list of strings`);
      } else {
        errors.push(`${at}unknown field "${k}" (tag filters are "#" plus one letter, like "#t")`);
      }
    }
  });
  return { filters: errors.length ? [] : (list as NostrFilter[]), errors };
}
