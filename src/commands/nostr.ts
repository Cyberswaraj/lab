import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { verifyNostrEvent, type NostrEvent } from "../crypto/wallet";
import { displayName, fetchFollowList, followsOf, kindName, parseMeta, publishNote, publishProfile, serialiseForId, setFollow, useProfileCache, type ProfileMeta } from "../nostr/events";
import { generateIdentity, importIdentity, myKeys, myRelays, readRelays, setMyRelays, signAsMe, useNostr, writeRelays } from "../nostr/identity";
import { neventEncode, nip19Decode, noteEncode, nprofileEncode, npubEncode, nsecEncode, toPubkeyHex } from "../nostr/nip19";
import { fetchEvents, publish, subscribe, useRelayLog, type PublishResult } from "../nostr/pool";
import { os } from "../os/api";
import type { CommandIO, CommandManifest } from "../os/types";
import { ext, info, styled } from "./lib/io";
import { ArgError, buildFilter, parseArgs, parseSets, parseTag, pubkeyArg, relayArg, REQ_SPEC } from "./lib/nostr-args";

/*
 * `nostr`: a small nak-style Nostr client for the lab terminal. Same identity and relay list as Chirp, flock.lab
 * and the Relay Inspector (src/nostr/identity.ts); every relay message shows up in their advanced views too.
 * Events go to stdout as JSON lines (one per line, pipeable); status lines go to the screen only.
 */

const CLIENT = "cli";

const USAGE = `nostr key new                 make a new key pair (your Nostr identity)
nostr key import [nsec]       use an existing private key (asks for it if not given)
nostr key show [--secret]     show your npub and hex public key (--secret: also the nsec)
nostr whoami                  who you are on Nostr, and your relays
nostr relays [list]           your relays (shared by every Nostr app in the lab)
nostr relays add <url>        add a relay;  nostr relays remove <url>
nostr req [filter] [relay…]   ask relays for events, print them as JSON lines
    -k kind  -a author|me  -t tag|name=value  -e id  -p pubkey  -i id  -l limit
    --since 1h|2d|<unix>  --until …  --stream (stay open)  --pretty
nostr post <text>             sign and send a note (kind 1)
nostr event -k kind -c content [--tag k=v]… [--no-send] [relay…]
nostr profile [npub|me] [--json]               show a profile (kind 0)
nostr profile --set name=… about=… picture=…   update yours, keeping other fields
nostr follow <npub> | unfollow <npub> | follows [npub]
nostr verify '<event json>'   recompute the id (SHA-256) and check the signature
nostr decode <npub|nsec|note|nprofile|nevent>
nostr encode npub|nsec|note|nprofile|nevent <hex> [--relay url]…`;

/* ---------------- helpers ---------------- */

class CmdError extends Error {
  constructor(message: string, readonly hint?: string) {
    super(message);
  }
}

const NO_ID_HINT = "hint: you don't have a Nostr identity yet. Make one with: nostr key new";

function needKeys() {
  const k = myKeys();
  if (!k) throw new CmdError("no Nostr identity yet", NO_ID_HINT);
  return k;
}

const short = (hex: string) => `${hex.slice(0, 8)}…${hex.slice(-4)}`;

function printEvent(io: CommandIO, ev: NostrEvent, pretty: boolean) {
  io.println(pretty ? JSON.stringify(ev, null, 2) : JSON.stringify(ev));
}

function line(io: CommandIO, label: string, value: string) {
  styled(io, label.padEnd(10), "muted");
  styled(io, value + "\n", "key");
}

/** Which of these relays sent nothing at all since `fromSeq` (unreachable or silent). */
function silentRelays(relays: string[], fromSeq: number): string[] {
  const { frames, status } = useRelayLog.getState();
  return relays.filter((r) => !frames.some((f) => f.seq > fromSeq && f.relay === r && f.dir === "in") && status[r] !== "open");
}

const lastSeq = () => useRelayLog.getState().frames.at(-1)?.seq ?? 0;

function reportUnreachable(io: CommandIO, relays: string[], fromSeq: number) {
  for (const r of silentRelays(relays, fromSeq)) info(io, `${r}: no answer: could not reach this relay (wrong address, or it's down)`);
}

function reportPublish(io: CommandIO, results: PublishResult[]) {
  for (const r of results) info(io, r.ok ? `${r.relay}: OK` : `${r.relay}: failed (${r.message || "rejected"})`);
  const ok = results.filter((r) => r.ok).length;
  if (!results.length) info(io, "hint: you have no write relays. Add one with: nostr relays add <url>");
  else if (!ok) info(io, "WARNING: no relay accepted the event, so nobody else can see it.");
  return ok ? 0 : 1;
}

function relaysOr(positional: string[], fallback: string[]): string[] {
  const list = positional.length ? positional.map(relayArg) : fallback;
  if (!list.length) throw new CmdError("no relays to use", "hint: add one with: nostr relays add wss://…");
  return list;
}

/** Read all text from args, else stdin. */
const textFrom = (args: string[], io: CommandIO) => (args.length ? args.join(" ") : (io.stdin ?? "").replace(/\n$/, ""));

/* ---------------- subcommands ---------------- */

async function cmdKey(args: string[], io: CommandIO): Promise<number> {
  const [sub = "show", ...rest] = args;
  const p = parseArgs(rest, { bools: { "--secret": "secret", "--force": "force", "-f": "force" } });
  if (sub === "new" || sub === "import") {
    const existing = myKeys();
    if (existing && !p.bools.has("force")) {
      info(io, `WARNING: you already have a Nostr identity (${existing.npub}). A new one replaces it in every app.`);
      const a = await io.prompt("Replace it? [y/N] ");
      if (!/^y(es)?$/i.test(a.trim())) {
        info(io, "Kept your old key.");
        return 1;
      }
    }
    let keys;
    if (sub === "new") keys = generateIdentity();
    else {
      const secret = p.positional[0] ?? (await io.prompt("Private key (nsec1… or hex): ", { secret: true }));
      try {
        keys = importIdentity(secret);
      } catch (e) {
        throw new CmdError(`can't import that key: ${(e as Error).message}`);
      }
      if (p.positional[0]) info(io, "hint: next time run plain `nostr key import` so the nsec isn't kept in your command history.");
    }
    styled(io, sub === "new" ? "New key pair made.\n" : "Key imported.\n", "ok");
    line(io, "npub", keys.npub);
    line(io, "hex", keys.pubkeyHex);
    info(io, "hint: the npub is your public identity: share it. Your private key (nsec) stays in this browser; see it with nostr key show --secret");
    return 0;
  }
  if (sub === "show") {
    const k = needKeys();
    line(io, "npub", k.npub);
    line(io, "hex", k.pubkeyHex);
    if (p.bools.has("secret")) {
      info(io, "WARNING: this is your PRIVATE key. Whoever has it can post as you, forever. Don't share it or put it on screen.");
      line(io, "nsec", k.nsec);
      line(io, "secret", k.secretHex);
    }
    return 0;
  }
  throw new ArgError(`unknown: nostr key ${sub} (use new, import or show)`);
}

function cmdWhoami(io: CommandIO): number {
  const k = myKeys();
  line(io, "lab user", io.profile.id);
  if (!k) {
    info(io, NO_ID_HINT);
    return 1;
  }
  const saved = useNostr.getState().identities[io.profile.id];
  const meta = useProfileCache.getState().profiles[k.pubkeyHex]?.meta;
  if (meta) line(io, "name", displayName(meta, ""));
  line(io, "npub", k.npub);
  line(io, "hex", k.pubkeyHex);
  if (saved) line(io, "made", { generated: "new key pair", imported: "imported nsec", seed: "from your wallet's 12 words" }[saved.source]);
  for (const r of myRelays()) line(io, "relay", `${r.url}${r.read && r.write ? "" : r.read ? "  (read only)" : r.write ? "  (write only)" : "  (off)"}`);
  return 0;
}

function cmdRelays(args: string[], io: CommandIO): number {
  const [sub = "list", ...rest] = args;
  const relays = myRelays();
  if (sub === "list" || sub === "ls") {
    const status = useRelayLog.getState().status;
    if (!relays.length) info(io, "You have no relays. Add one with: nostr relays add wss://…");
    for (const r of relays) {
      const mode = r.read && r.write ? "read+write" : r.read ? "read" : r.write ? "write" : "off";
      io.print(r.url.padEnd(38) + " ");
      styled(io, mode.padEnd(11), "muted");
      const st = status[r.url];
      styled(io, (st ?? "not used yet") + "\n", st === "open" ? "ok" : st === "error" ? "bad" : "muted");
    }
    return 0;
  }
  if (sub === "add") {
    if (!rest.length) throw new ArgError("nostr relays add <url>");
    const add = rest.map(relayArg).filter((u) => !relays.some((r) => r.url === u));
    setMyRelays([...relays, ...add.map((url) => ({ url, read: true, write: true }))]);
    for (const u of add) styled(io, `added ${u}\n`, "ok");
    if (!add.length) info(io, "Already in your list.");
    info(io, "hint: every Nostr app in the lab uses this same list.");
    return 0;
  }
  if (sub === "remove" || sub === "rm") {
    if (!rest.length) throw new ArgError("nostr relays remove <url>");
    const gone = rest.map(relayArg);
    const left = relays.filter((r) => !gone.includes(r.url));
    if (left.length === relays.length) throw new CmdError(`${gone.join(", ")} is not in your list (see nostr relays)`);
    setMyRelays(left);
    for (const u of gone) styled(io, `removed ${u}\n`, "ok");
    return 0;
  }
  throw new ArgError(`unknown: nostr relays ${sub} (use list, add or remove)`);
}

async function cmdReq(args: string[], io: CommandIO): Promise<number> {
  const p = parseArgs(args, REQ_SPEC);
  const me = myKeys()?.pubkeyHex;
  const { filter, defaulted } = buildFilter(p, me);
  const relays = relaysOr(p.positional, readRelays());
  const pretty = p.bools.has("pretty");
  info(io, `→ REQ ${JSON.stringify(filter)}  to ${relays.join(", ")}${defaulted ? `  (no -l given, so limit ${filter.limit})` : ""}`);
  const authors = filter.authors ?? [];
  os.emit({ type: "nostr:viewed", client: CLIENT, what: "feed", pubkey: authors.length === 1 ? authors[0] : undefined, mine: !!me && authors.length > 0 && authors.every((a) => a === me) });
  const from = lastSeq();
  const timeout = Number(p.opts.timeout?.at(-1) ?? 0) * 1000;

  if (!p.bools.has("stream")) {
    const events = await fetchEvents({ client: CLIENT, relays, filters: [filter], timeoutMs: timeout || 6000 });
    for (const ev of events) printEvent(io, ev, pretty);
    reportUnreachable(io, relays, from);
    info(io, `${events.length} event${events.length === 1 ? "" : "s"}`);
    return 0;
  }

  let count = 0;
  let eose = false;
  const sub = subscribe({
    client: CLIENT,
    relays,
    filters: [filter],
    onEvent: (ev) => {
      count++;
      printEvent(io, ev, pretty);
    },
    onEose: () => {
      eose = true;
      reportUnreachable(io, relays, from);
      info(io, `← EOSE: ${count} stored event${count === 1 ? "" : "s"}; new ones will appear live`);
    },
  });
  try {
    if (ext(io).isTTY !== false) {
      await io.prompt("streaming… press Enter or Ctrl+C to stop ");
    } else {
      // Piped or redirected: there is no prompt to stop it, so stop after a while.
      const secs = timeout ? timeout / 1000 : 10;
      info(io, `(output is piped: streaming for ${secs} s; change with --timeout <seconds>)`);
      await new Promise((r) => setTimeout(r, secs * 1000));
    }
  } catch (e) {
    if ((e as Error).name !== "AbortError") throw e;
  } finally {
    sub.close();
  }
  if (!eose) reportUnreachable(io, relays, from);
  info(io, `→ CLOSE: ${count} event${count === 1 ? "" : "s"}`);
  return 0;
}

async function cmdPost(args: string[], io: CommandIO): Promise<number> {
  const p = parseArgs(args, { bools: { "--pretty": "pretty" } });
  const text = textFrom(p.positional, io);
  if (!text.trim()) throw new ArgError('nostr post "your text"');
  needKeys();
  const relays = writeRelays();
  if (!relays.length) throw new CmdError("you have no write relays", "hint: add one with: nostr relays add wss://…");
  const { event, results } = await publishNote(CLIENT, text);
  printEvent(io, event, p.bools.has("pretty"));
  return reportPublish(io, results);
}

async function cmdEvent(args: string[], io: CommandIO): Promise<number> {
  const p = parseArgs(args, {
    values: { "-k": "kind", "--kind": "kind", "-c": "content", "--content": "content", "--tag": "tag", "-t": "tag" },
    bools: { "--no-send": "nosend", "--pretty": "pretty" },
  });
  needKeys();
  const kindS = p.opts.kind?.at(-1) ?? "1";
  if (!/^\d+$/.test(kindS)) throw new ArgError(`kind must be a number, got "${kindS}"`);
  const kind = Number(kindS);
  const content = p.opts.content?.at(-1) ?? io.stdin?.replace(/\n$/, "") ?? "";
  const tags = (p.opts.tag ?? []).map(parseTag);
  const event = signAsMe(kind, content, tags);
  printEvent(io, event, p.bools.has("pretty"));
  if (p.bools.has("nosend")) {
    info(io, `signed a kind ${kind} event (${kindName(kind)}) but didn't send it (--no-send)`);
    return 0;
  }
  const relays = relaysOr(p.positional, writeRelays());
  return reportPublish(io, await publish({ client: CLIENT, event, relays }));
}

async function latestProfile(pubkey: string, relays: string[]) {
  const evs = await fetchEvents({ client: CLIENT, relays, filters: [{ kinds: [0], authors: [pubkey], limit: 1 }] });
  return evs[0];
}

async function cmdProfile(args: string[], io: CommandIO): Promise<number> {
  const p = parseArgs(args, { values: { "--set": "set" }, greedy: ["set"], bools: { "--json": "json", "--pretty": "pretty" } });
  const me = myKeys()?.pubkeyHex;
  const relays = readRelays();
  if (p.opts.set) {
    if (!me) throw new CmdError("no Nostr identity yet", NO_ID_HINT);
    const changes = parseSets(p.opts.set);
    const from = lastSeq();
    const cur = await latestProfile(me, relays);
    if (!cur) {
      reportUnreachable(io, relays, from);
      info(io, "No profile found on your relays yet: starting a new one.");
    }
    const meta: ProfileMeta = { ...(cur ? parseMeta(cur) : {}), ...changes };
    const { event, results } = await publishProfile(CLIENT, meta);
    printEvent(io, event, p.bools.has("pretty"));
    info(io, "hint: kind 0 replaces the whole profile, so the fields you didn't change were copied from the old one.");
    return reportPublish(io, results);
  }
  const who = p.positional[0] ?? "me";
  const pubkey = pubkeyArg(who, me);
  const from = lastSeq();
  const ev = await latestProfile(pubkey, relays);
  os.emit({ type: "nostr:viewed", client: CLIENT, what: "profile", pubkey, mine: pubkey === me });
  if (!ev) {
    reportUnreachable(io, relays, from);
    io.error(`nostr: no profile (kind 0) found for ${npubEncode(pubkey)} on ${relays.join(", ") || "your relays"}`);
    if (pubkey === me) info(io, "hint: set one with: nostr profile --set name=… about=…");
    return 1;
  }
  if (p.bools.has("json") || p.bools.has("pretty") || ext(io).isTTY === false) {
    printEvent(io, ev, p.bools.has("pretty"));
    return 0;
  }
  const meta = parseMeta(ev);
  line(io, "npub", npubEncode(pubkey));
  for (const [k, v] of Object.entries(meta)) if (typeof v === "string" && v) line(io, k, v);
  info(io, `kind 0, updated ${new Date(ev.created_at * 1000).toLocaleString()} · raw event: nostr profile ${who} --json`);
  return 0;
}

async function cmdFollow(args: string[], io: CommandIO, follow: boolean): Promise<number> {
  const k = needKeys();
  if (!args[0]) throw new ArgError(`nostr ${follow ? "follow" : "unfollow"} <npub>`);
  const target = pubkeyArg(args[0], k.pubkeyHex);
  const { event, results } = await setFollow(CLIENT, k.pubkeyHex, target, follow);
  os.emit({ type: "nostr:followed", client: CLIENT, pubkey: target, follow });
  styled(io, `${follow ? "following" : "unfollowed"} ${npubEncode(target)}\n`, "ok");
  info(io, `your follow list (kind 3) now has ${followsOf(event).length} ${followsOf(event).length === 1 ? "person" : "people"}; it lives on your relays, so every app sees it`);
  return reportPublish(io, results);
}

async function cmdFollows(args: string[], io: CommandIO): Promise<number> {
  const p = parseArgs(args, { bools: { "--json": "json", "--pretty": "pretty" } });
  const me = myKeys()?.pubkeyHex;
  const pubkey = pubkeyArg(p.positional[0] ?? "me", me);
  const relays = readRelays();
  const from = lastSeq();
  const list = await fetchFollowList(pubkey, CLIENT, relays);
  os.emit({ type: "nostr:viewed", client: CLIENT, what: "follows", pubkey, mine: pubkey === me });
  if (!list) {
    reportUnreachable(io, relays, from);
    info(io, `${npubEncode(pubkey)} follows nobody yet (no kind 3 on your relays)`);
    return 0;
  }
  if (p.bools.has("json") || p.bools.has("pretty")) {
    printEvent(io, list, p.bools.has("pretty"));
    return 0;
  }
  const ps = followsOf(list);
  const names = new Map<string, string>();
  if (ps.length) {
    const metas = await fetchEvents({ client: CLIENT, relays, filters: [{ kinds: [0], authors: ps }], timeoutMs: 4000 });
    for (const m of metas) if (!names.has(m.pubkey)) names.set(m.pubkey, displayName(parseMeta(m), ""));
  }
  for (const pk of ps) {
    io.print(npubEncode(pk));
    styled(io, names.get(pk) ? `  ${names.get(pk)}\n` : "\n", "muted");
  }
  info(io, `${ps.length} followed`);
  return 0;
}

function cmdVerify(args: string[], io: CommandIO): number {
  const text = textFrom(args, io).trim();
  if (!text) throw new ArgError("nostr verify '<event json>'   (or pipe: nostr req … | nostr verify)");
  // One event, or JSON lines from `nostr req`.
  const chunks = text.startsWith("{") && !text.includes("}\n{") ? [text] : text.split(/\n(?=\{)/);
  let bad = 0;
  for (const chunk of chunks) {
    let ev: NostrEvent;
    try {
      ev = JSON.parse(chunk);
    } catch {
      throw new CmdError("that is not valid JSON", "hint: put the event in single quotes: nostr verify '{\"id\":…}'");
    }
    for (const f of ["id", "pubkey", "created_at", "kind", "tags", "content", "sig"] as const)
      if (!(f in ev)) throw new CmdError(`the event has no "${f}" field`);
    const serialised = serialiseForId(ev);
    const id = bytesToHex(sha256(utf8ToBytes(serialised)));
    const idOk = id === ev.id;
    const sigOk = idOk && verifyNostrEvent(ev);
    if (chunks.length === 1) {
      info(io, "The id is the SHA-256 of this exact text:");
      styled(io, serialised + "\n", "muted");
      line(io, "sha256", id);
      line(io, "id", ev.id);
    }
    styled(io, idOk ? `✓ id matches: the content wasn't changed  (${short(ev.id)})\n` : `✗ id does NOT match: the event was changed after signing  (${short(ev.id)})\n`, idOk ? "ok" : "bad");
    if (idOk)
      styled(io, sigOk ? `✓ signature valid: made by the owner of ${npubEncode(ev.pubkey)}\n` : "✗ signature invalid: not signed by this pubkey\n", sigOk ? "ok" : "bad");
    if (!(idOk && sigOk)) bad++;
    os.emit({ type: "nostr:verified", client: CLIENT, id: ev.id, ok: idOk && sigOk });
  }
  if (chunks.length > 1) info(io, `${chunks.length - bad} of ${chunks.length} events valid`);
  return bad ? 1 : 0;
}

function cmdDecode(args: string[], io: CommandIO): number {
  const s = args[0]?.replace(/^nostr:/, "");
  if (!s) throw new ArgError("nostr decode <npub|nsec|note|nprofile|nevent>");
  let d;
  try {
    d = nip19Decode(s);
  } catch {
    throw new CmdError(`can't decode "${s}": not a valid npub/nsec/note/nprofile/nevent (typo?)`);
  }
  const what = { npub: "public key", nsec: "PRIVATE key", note: "event id", nprofile: "public key + relay hints", nevent: "event id + hints" }[d.type];
  if (d.type === "nsec") info(io, "WARNING: that is a private key. Don't paste other people's (or your real) nsec anywhere.");
  if (d.type === "nprofile") io.println(JSON.stringify({ pubkey: d.hex, relays: d.relays }));
  else if (d.type === "nevent") io.println(JSON.stringify({ id: d.hex, relays: d.relays, author: d.author, kind: d.kind }));
  else io.println(d.hex);
  info(io, `${d.type}: ${what}, in bech32 (the same bytes as the hex)`);
  return 0;
}

function cmdEncode(args: string[], io: CommandIO): number {
  const p = parseArgs(args, { values: { "--relay": "relay", "-r": "relay", "--author": "author" } });
  const [type, value] = p.positional;
  if (!type || !value) throw new ArgError("nostr encode npub|nsec|note|nprofile|nevent <hex>");
  const hex = value.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new CmdError(`"${value}" is not 64 hex characters`);
  const relays = (p.opts.relay ?? []).map(relayArg);
  const out: Record<string, () => string> = {
    npub: () => npubEncode(hex),
    nsec: () => nsecEncode(hex),
    note: () => noteEncode(hex),
    nprofile: () => nprofileEncode(hex, relays),
    nevent: () => neventEncode(hex, relays, p.opts.author ? toPubkeyHex(p.opts.author[0]) : undefined),
  };
  if (!out[type]) throw new ArgError(`can't encode as "${type}" (use npub, nsec, note, nprofile or nevent)`);
  io.println(out[type]());
  return 0;
}

/* ---------------- entry ---------------- */

export async function runNostr(args: string[], io: CommandIO): Promise<number> {
  const [sub, ...rest] = args;
  switch (sub) {
    case undefined:
    case "help":
    case "-h":
    case "--help":
      io.println(USAGE);
      info(io, "hint: start with nostr whoami. Your keys and relays are the same ones Chirp, flock.lab and the Relay Inspector use.");
      return 0;
    case "key":
    case "keys":
      return cmdKey(rest, io);
    case "whoami":
      return cmdWhoami(io);
    case "relays":
    case "relay":
      return cmdRelays(rest, io);
    case "req":
      return cmdReq(rest, io);
    case "post":
    case "note":
      return cmdPost(rest, io);
    case "event":
      return cmdEvent(rest, io);
    case "profile":
      return cmdProfile(rest, io);
    case "follow":
      return cmdFollow(rest, io, true);
    case "unfollow":
      return cmdFollow(rest, io, false);
    case "follows":
      return cmdFollows(rest, io);
    case "verify":
      return cmdVerify(rest, io);
    case "decode":
      return cmdDecode(rest, io);
    case "encode":
      return cmdEncode(rest, io);
    default:
      throw new ArgError(`unknown subcommand "${sub}"`);
  }
}

const nostr: CommandManifest = {
  name: "nostr",
  summary: "a Nostr client: your keys, relays, read and post events (try nostr help)",
  usage: USAGE,
  async run(args, io) {
    try {
      return await runNostr(args, io);
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      io.error(`nostr: ${(e as Error).message}`);
      if (e instanceof CmdError && e.hint) info(io, e.hint);
      else if (e instanceof ArgError) info(io, "hint: see nostr help");
      return 1;
    }
  },
};

export default nostr;
