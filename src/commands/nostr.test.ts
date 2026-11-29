// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("../os/persist", () => ({
  idbStorage: () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }),
}));
vi.mock("../os/api", async () => {
  const { bus } = await import("../os/bus");
  const profile = { id: "alice", name: "Alice", email: "alice@mail.swaraj", colour: "" };
  return { os: { emit: bus.emit, on: bus.on, profile: () => profile, notify: () => {} }, useProfile: () => profile };
});

import { signNostrEvent, newNostrKeys } from "../crypto/wallet";
import { npubEncode, noteEncode } from "../nostr/nip19";
import { bus } from "../os/bus";
import type { CommandIO, OsEvent } from "../os/types";
import { ArgError, buildFilter, parseArgs, parseSets, parseTag, parseTime, relayArg, REQ_SPEC } from "./lib/nostr-args";
import nostr from "./nostr";

const PK = "a".repeat(64);
const NOW = 1_800_000_000;

describe("parseArgs", () => {
  it("collects repeated value flags, bools and positionals", () => {
    const p = parseArgs(["-k", "1", "-k", "7", "--stream", "wss://r.swaraj", "--limit=5"], REQ_SPEC);
    expect(p.opts.kind).toEqual(["1", "7"]);
    expect(p.opts.limit).toEqual(["5"]);
    expect(p.bools.has("stream")).toBe(true);
    expect(p.positional).toEqual(["wss://r.swaraj"]);
  });
  it("rejects unknown flags and missing values", () => {
    expect(() => parseArgs(["--nope"], REQ_SPEC)).toThrow(ArgError);
    expect(() => parseArgs(["-k"], REQ_SPEC)).toThrow(/needs a value/);
  });
  it("greedy flags take every following word", () => {
    const p = parseArgs(["--set", "name=Alice", "about=hi there", "--json"], { values: { "--set": "set" }, greedy: ["set"], bools: { "--json": "json" } });
    expect(p.opts.set).toEqual(["name=Alice", "about=hi there"]);
    expect(p.bools.has("json")).toBe(true);
  });
  it("-- ends flags", () => {
    expect(parseArgs(["--", "-k"], REQ_SPEC).positional).toEqual(["-k"]);
  });
});

describe("parseTime", () => {
  it("reads relative times and unix stamps", () => {
    expect(parseTime("1h", NOW)).toBe(NOW - 3600);
    expect(parseTime("2d", NOW)).toBe(NOW - 172800);
    expect(parseTime("30m", NOW)).toBe(NOW - 1800);
    expect(parseTime("1w", NOW)).toBe(NOW - 604800);
    expect(parseTime("1700000000", NOW)).toBe(1700000000);
    expect(parseTime("now", NOW)).toBe(NOW);
    expect(() => parseTime("yesterday", NOW)).toThrow(ArgError);
  });
});

describe("buildFilter", () => {
  it("builds a NIP-01 filter from flags", () => {
    const p = parseArgs(["-k", "1", "-a", npubEncode(PK), "-a", "me", "-t", "nostr", "-t", "d=abc", "-p", PK, "-l", "5", "--since", "1h"], REQ_SPEC);
    const { filter, defaulted } = buildFilter(p, "b".repeat(64), NOW);
    expect(filter).toEqual({ kinds: [1], authors: [PK, "b".repeat(64)], "#t": ["nostr"], "#d": ["abc"], "#p": [PK], limit: 5, since: NOW - 3600 });
    expect(defaulted).toBe(false);
  });
  it("adds a default limit, but not when asking for ids", () => {
    expect(buildFilter(parseArgs([], REQ_SPEC)).filter).toEqual({ limit: 20 });
    const id = "c".repeat(64);
    expect(buildFilter(parseArgs(["-i", noteEncode(id)], REQ_SPEC)).filter).toEqual({ ids: [id] });
  });
  it("comma kinds and -e with note ids", () => {
    const id = "d".repeat(64);
    const f = buildFilter(parseArgs(["-k", "1,6", "-e", noteEncode(id)], REQ_SPEC)).filter;
    expect(f.kinds).toEqual([1, 6]);
    expect(f["#e"]).toEqual([id]);
  });
  it("explains bad input", () => {
    expect(() => buildFilter(parseArgs(["-k", "note"], REQ_SPEC))).toThrow(/kind must be a number/);
    expect(() => buildFilter(parseArgs(["-a", "bob"], REQ_SPEC))).toThrow(/not a public key/);
    expect(() => buildFilter(parseArgs(["-a", "me"], REQ_SPEC))).toThrow(/nostr key new/);
  });
});

describe("tags, sets, relays", () => {
  it("parses tags and profile fields", () => {
    expect(parseTag("e=abc;wss://r;root")).toEqual(["e", "abc", "wss://r", "root"]);
    expect(() => parseTag("oops")).toThrow(ArgError);
    expect(parseSets(["name=Alice", "about=a=b", "picture="])).toEqual({ name: "Alice", about: "a=b", picture: "" });
  });
  it("normalises relay addresses", () => {
    expect(relayArg("relay.damus.io/")).toBe("wss://relay.damus.io");
    expect(relayArg("localhost:7783")).toBe("ws://localhost:7783");
    expect(relayArg("ws://localhost:7783")).toBe("ws://localhost:7783");
    expect(relayArg("[::1]:7783")).toBe("ws://[::1]:7783");
    expect(relayArg("WSS://Relay.Example.swaraj:443/nostr/?mode=lab")).toBe("wss://relay.example.swaraj/nostr/?mode=lab");
    for (const bad of ["not a relay", "https://x.org", "wss://", "wss:///some-path", "ws://localhost:99999", "wss://user:pass@example.org", "wss://example.org#fragment"]) {
      expect(() => relayArg(bad)).toThrow(ArgError);
    }
  });
});

function fakeIO(stdin?: string) {
  const out: string[] = [];
  const err: string[] = [];
  const io = {
    cwd: "/", setCwd() {}, profile: { id: "alice", name: "Alice", email: "", colour: "" }, stdin,
    print: (t: string) => out.push(t), println: (t = "") => out.push(t + "\n"), error: (t: string) => err.push(t),
    info: (t: string) => err.push(t), styled: (t: string) => out.push(t),
    prompt: async () => "", clear() {},
  } as unknown as CommandIO;
  return { io, out: () => out.join(""), err: () => err.join("\n") };
}

describe("nostr command (offline parts)", () => {
  const events: OsEvent[] = [];
  bus.on((e) => void events.push(e));

  it("decode and encode round-trip", async () => {
    const t = fakeIO();
    expect(await nostr.run(["encode", "npub", PK], t.io)).toBe(0);
    const npub = t.out().trim();
    expect(npub).toBe(npubEncode(PK));
    const d = fakeIO();
    expect(await nostr.run(["decode", npub], d.io)).toBe(0);
    expect(d.out().trim()).toBe(PK);
  });

  it("verify passes a good event and fails a changed one", async () => {
    const keys = newNostrKeys();
    const ev = signNostrEvent(keys.secretHex, "hello");
    const ok = fakeIO();
    expect(await nostr.run(["verify", JSON.stringify(ev)], ok.io)).toBe(0);
    expect(ok.out()).toMatch(/id matches/);
    expect(events.some((e) => e.type === "nostr:verified" && e.client === "cli" && e.ok)).toBe(true);
    const bad = fakeIO(JSON.stringify({ ...ev, content: "hellO" }));
    expect(await nostr.run(["verify"], bad.io)).toBe(1);
    expect(bad.out()).toMatch(/does NOT match/);
  });

  it("asks for an identity before posting", async () => {
    const t = fakeIO();
    expect(await nostr.run(["post", "hi"], t.io)).toBe(1);
    expect(t.err()).toMatch(/nostr key new/);
  });

  it("unknown subcommand points to help", async () => {
    const t = fakeIO();
    expect(await nostr.run(["frobnicate"], t.io)).toBe(1);
    expect(t.err()).toMatch(/nostr help/);
  });
});
