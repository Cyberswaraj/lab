import type { NostrFilter } from "../../os/types";
import { nip19Decode, toPubkeyHex } from "../../nostr/nip19";

/*
 * Pure argument handling for the `nostr` command (no OS calls, so it is unit-tested in node):
 * flag parsing, time values ("1h", "2d", unix), filters for `nostr req`, tags for `nostr event`.
 */

export interface FlagSpec {
  /** Flags that take a value, mapped to a canonical name: { "-k": "kind", "--kind": "kind" }. Repeatable. */
  values?: Record<string, string>;
  /** Flags without a value, mapped to a canonical name. */
  bools?: Record<string, string>;
  /** Value flags that swallow every following non-flag word (`--set name=a about=b`). */
  greedy?: string[];
}

export interface Parsed {
  opts: Record<string, string[]>;
  bools: Set<string>;
  positional: string[];
}

export class ArgError extends Error {}

/** Parse argv by a spec. `--flag=value` works too; `--` ends flags. Throws ArgError on unknown flags. */
export function parseArgs(args: string[], spec: FlagSpec): Parsed {
  const values = spec.values ?? {};
  const bools = spec.bools ?? {};
  const out: Parsed = { opts: {}, bools: new Set(), positional: [] };
  const add = (name: string, v: string) => (out.opts[name] ??= []).push(v);
  let rest = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (rest || !a.startsWith("-") || a === "-" || /^-\d/.test(a)) {
      out.positional.push(a);
      continue;
    }
    if (a === "--") {
      rest = true;
      continue;
    }
    const eq = a.startsWith("--") ? a.indexOf("=") : -1;
    const flag = eq > 0 ? a.slice(0, eq) : a;
    if (flag in values) {
      const name = values[flag];
      let v: string | undefined = eq > 0 ? a.slice(eq + 1) : args[++i];
      if (v === undefined) throw new ArgError(`${flag} needs a value`);
      add(name, v);
      if (spec.greedy?.includes(name)) {
        while (i + 1 < args.length && !args[i + 1].startsWith("-")) add(name, (v = args[++i]));
      }
    } else if (flag in bools && eq < 0) {
      out.bools.add(bools[flag]);
    } else {
      throw new ArgError(`unknown option ${flag}`);
    }
  }
  return out;
}

/** "1h", "30m", "2d", "1w", "45s" ago, "now", or a unix timestamp. Returns unix seconds. */
export function parseTime(s: string, now = Math.floor(Date.now() / 1000)): number {
  const t = s.trim().toLowerCase();
  if (t === "now") return now;
  if (/^\d{9,}$/.test(t)) return Number(t);
  const m = /^(\d+)\s*(s|m|h|d|w)$/.exec(t);
  if (m) {
    const unit = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[m[2] as "s" | "m" | "h" | "d" | "w"];
    return now - Number(m[1]) * unit;
  }
  throw new ArgError(`can't read the time "${s}": use a unix timestamp or 30m, 2h, 3d, 1w (ago)`);
}

/** A pubkey from hex/npub/nprofile, or "me". */
export function pubkeyArg(s: string, me?: string): string {
  if (s === "me") {
    if (!me) throw new ArgError(`"me" needs a Nostr identity: create one with nostr key new`);
    return me;
  }
  const hex = toPubkeyHex(s);
  if (!hex) throw new ArgError(`"${s}" is not a public key (npub1… or 64 hex characters)`);
  return hex;
}

/** An event id from hex, note or nevent. */
export function eventIdArg(s: string): string {
  const t = s.trim().replace(/^nostr:/, "");
  if (/^[0-9a-f]{64}$/i.test(t)) return t.toLowerCase();
  try {
    const d = nip19Decode(t);
    if (d.type === "note" || d.type === "nevent") return d.hex;
  } catch {
    /* not bech32 */
  }
  throw new ArgError(`"${s}" is not an event id (note1… or 64 hex characters)`);
}

export const REQ_SPEC: FlagSpec = {
  values: {
    "-k": "kind",
    "--kind": "kind",
    "-a": "author",
    "--author": "author",
    "-t": "tag",
    "--tag": "tag",
    "-e": "e",
    "-p": "p",
    "-i": "id",
    "--id": "id",
    "-l": "limit",
    "--limit": "limit",
    "--since": "since",
    "-s": "since",
    "--until": "until",
    "-u": "until",
    "--search": "search",
    "--timeout": "timeout",
  },
  bools: { "--stream": "stream", "--pretty": "pretty", "-h": "help", "--help": "help" },
};

export const DEFAULT_LIMIT = 20;

/** Build the NIP-01 filter `nostr req` sends. `defaulted` = we added a limit because none was given. */
export function buildFilter(p: Parsed, me?: string, now?: number): { filter: NostrFilter; defaulted: boolean } {
  const f: NostrFilter = {};
  const o = p.opts;
  if (o.id) f.ids = o.id.map(eventIdArg);
  if (o.author) f.authors = [...new Set(o.author.map((a) => pubkeyArg(a, me)))];
  if (o.kind) {
    f.kinds = o.kind.flatMap((k) => k.split(",")).map((k) => {
      if (!/^\d+$/.test(k)) throw new ArgError(`kind must be a number, got "${k}"`);
      return Number(k);
    });
  }
  const addTag = (name: string, v: string) => ((f[`#${name}`] ??= []) as string[]).push(v);
  for (const e of o.e ?? []) addTag("e", eventIdArg(e));
  for (const pk of o.p ?? []) addTag("p", pubkeyArg(pk, me));
  for (const t of o.tag ?? []) {
    const eq = t.indexOf("=");
    if (eq > 0) addTag(t.slice(0, eq), t.slice(eq + 1));
    else addTag("t", t.replace(/^#/, "").toLowerCase()); // plain word = hashtag
  }
  if (o.since) f.since = parseTime(o.since.at(-1)!, now);
  if (o.until) f.until = parseTime(o.until.at(-1)!, now);
  if (o.search) f.search = o.search.at(-1);
  let defaulted = false;
  if (o.limit) {
    const l = o.limit.at(-1)!;
    if (!/^\d+$/.test(l)) throw new ArgError(`limit must be a number, got "${l}"`);
    f.limit = Number(l);
  } else if (!f.ids) {
    f.limit = DEFAULT_LIMIT;
    defaulted = true;
  }
  return { filter: f, defaulted };
}

/** `--tag k=v` (more values with `;`: e=id;relay) into a Nostr tag array. */
export function parseTag(s: string): string[] {
  const eq = s.indexOf("=");
  if (eq <= 0) throw new ArgError(`a tag looks like name=value, got "${s}"`);
  return [s.slice(0, eq), ...s.slice(eq + 1).split(";")];
}

/** `name=Alice about="hi there"` into an object; an empty value removes the field. */
export function parseSets(items: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const it of items) {
    const eq = it.indexOf("=");
    if (eq <= 0) throw new ArgError(`--set wants field=value, got "${it}"`);
    out[it.slice(0, eq)] = it.slice(eq + 1);
  }
  return out;
}

/** Relay URL as typed ("relay.damus.io" → "wss://relay.damus.io"). */
export function relayArg(s: string): string {
  let u = s.trim();
  if (!/^wss?:\/\//.test(u)) {
    if (/^[a-z]+:\/\//i.test(u)) throw new ArgError(`"${s}" is not a relay address (they start with wss://)`);
    u = `${/^(localhost|127\.)/.test(u) ? "ws" : "wss"}://${u}`;
  }
  if (!/^wss?:\/\/[^\s/]+/.test(u)) throw new ArgError(`"${s}" is not a relay address`);
  return u.replace(/\/+$/, "");
}
