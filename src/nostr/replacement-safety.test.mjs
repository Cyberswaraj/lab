import { once } from "node:events";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";

const { storage, journal } = vi.hoisted(() => ({ storage: new Map(), journal: { unavailable: false } }));
vi.mock("../os/persist", () => ({
  idbStorage: () => ({
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => {
      if (journal.unavailable && key.startsWith("lab:nostr:replace:")) throw new Error("test journal unavailable");
      storage.set(key, structuredClone(value));
    },
    removeItem: async (key) => { storage.delete(key); },
  }),
}));
vi.mock("../os/api", async () => {
  const { bus } = await import("../os/bus");
  const profile = { id: "test-profile" };
  return { os: { emit: bus.emit, profile: () => profile }, useProfile: () => profile };
});

import { signNostrEvent } from "../crypto/wallet";
import nostr from "../commands/nostr";
import { setFollow, useProfileCache } from "./events";
import { generateIdentity, setMyRelays } from "./identity";

const servers = [];
const alice = "a".repeat(64);
const bob = "b".repeat(64);
const ravi = "c".repeat(64);
const entry = (url, read = true, write = true) => ({ url, read, write });
let keys;
const change = (target) => setFollow("cli", keys.pubkeyHex, target, true);

async function relay({ stored, first = "accept", read = "complete" } = {}) {
  const published = [];
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  servers.push(server);
  await once(server, "listening");
  const store = (ev) => { if (!stored || ev.created_at > stored.created_at) stored = ev; };
  server.on("connection", (ws) => ws.on("message", (raw) => {
    const [type, item, filter] = JSON.parse(raw);
    const send = (msg) => ws.send(JSON.stringify(msg));
    if (type === "REQ") {
      if (stored && filter.kinds.includes(stored.kind) && filter.authors.includes(stored.pubkey)) send(["EVENT", item, stored]);
      if (read === "complete") send(["EOSE", item]);
      else send(["CLOSED", item, "restricted: test read refusal"]);
    } else if (type === "EVENT") {
      published.push(item);
      const action = published.length === 1 ? first : "accept";
      if (action === "defer") return;
      if (action === "disconnect") { ws.close(); return; }
      if (action === "accept") store(item);
      const ok = action !== "reject";
      send(["OK", item.id, ok, ok ? "" : "blocked: test rejection"]);
    }
  }));
  return { url: `ws://127.0.0.1:${server.address().port}`, published, current: () => stored, release: () => store(published[0]) };
}

beforeEach(() => { journal.unavailable = false; keys = generateIdentity(); setMyRelays([]); });
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => {
    for (const ws of server.clients) ws.close();
    return new Promise((resolve) => server.close(resolve));
  }));
});

it("blocks a queued follow on a stale snapshot until the delayed write is readable", async () => {
  const a = await relay({ stored: signNostrEvent(keys.secretHex, "", 100, 3, [["p", alice]]), first: "defer" });
  setMyRelays([entry(a.url)]);
  const first = change(bob);
  const next = change(ravi).catch((e) => e);
  const { results } = await first;
  expect(await next).toMatchObject({ message: expect.stringMatching(/previous.*follow list.*not.*visible/i) });
  expect(results[0]).toMatchObject({ ok: false, delivery: "unknown" });
  expect(a.published.map((ev) => ev.tags)).toEqual([[["p", alice], ["p", bob]]]);

  a.release();
  expect((await change(ravi)).event.tags).toEqual([["p", alice], ["p", bob], ["p", ravi]]);
}, 9000);

it("retains the unresolved write on a fresh module instance after disconnect", async () => {
  const a = await relay({ first: "disconnect" });
  const b = await relay();
  setMyRelays([entry(a.url)]);
  const { results } = await change(bob);

  vi.resetModules();
  const identity = await import("./identity");
  const { setFollow: afterReload } = await import("./events");
  await identity.useNostr.persist.rehydrate();
  identity.importIdentity(keys.secretHex);
  identity.setMyRelays([entry(b.url)]);
  await expect(afterReload("cli", keys.pubkeyHex, ravi, true)).rejects.toThrow(/previous.*follow list.*not.*visible/i);
  expect(results[0]).toMatchObject({ ok: false, delivery: "unknown" });
  expect(b.published).toEqual([]);
});

it("allows a new follow after definitive rejection", async () => {
  const a = await relay({ first: "reject" });
  const b = await relay();
  setMyRelays([entry(a.url)]);
  expect((await change(bob)).results[0]).toMatchObject({ ok: false, delivery: "rejected" });
  setMyRelays([entry(b.url)]);
  expect((await change(ravi)).event.tags).toEqual([["p", ravi]]);
});

it("does not treat an OK as proof that the next read includes the update", async () => {
  const a = await relay({ first: "ack-only" });
  setMyRelays([entry(a.url)]);
  expect((await change(bob)).results[0].ok).toBe(true);
  await expect(change(ravi)).rejects.toThrow(/previous.*follow list.*not.*visible/i);
  expect(a.published).toHaveLength(1);
  a.release();
  expect((await change(ravi)).event.tags).toEqual([["p", bob], ["p", ravi]]);
});

it("does not send when the write-ahead journal cannot be persisted", async () => {
  const a = await relay();
  setMyRelays([entry(a.url)]);
  journal.unavailable = true;
  await expect(change(bob)).rejects.toThrow(/journal unavailable/i);
  expect(a.published).toEqual([]);
});

it("does not consider a different newer list proof of an uncertain write", async () => {
  const a = await relay();
  const b = await relay({ first: "disconnect" });
  setMyRelays([entry(a.url), entry(b.url)]);
  const { event, results } = await change(bob);
  expect(results.map((result) => result.delivery)).toEqual(["accepted", "unknown"]);

  const c = await relay({ stored: signNostrEvent(keys.secretHex, "", event.created_at + 1, 3, [["p", alice]]) });
  setMyRelays([entry(a.url), entry(c.url, true, false)]);
  await expect(change(ravi)).rejects.toThrow(/previous.*follow list.*not.*visible/i);
  expect(a.published).toHaveLength(1);
});

const profileEvent = (meta, tags = []) => signNostrEvent(keys.secretHex, JSON.stringify(meta), Math.floor(Date.now() / 1000) + 5, 0, tags);
async function profileSet(...fields) {
  const output = [];
  const errors = [];
  const io = { println: (text) => output.push(text), info: (text) => errors.push(text), error: (text) => errors.push(text) };
  const status = await nostr.run(["profile", "--set", ...fields], io);
  return { status, output, errors: errors.join("\n") };
}

it("does not replace hidden metadata on a write-only destination", async () => {
  const stored = profileEvent({ name: "Alice", about: "old", custom: "keep" });
  const a = await relay({ stored });
  const b = await relay();
  setMyRelays([entry(a.url, false), entry(b.url, true, false)]);
  expect(await profileSet("about=new")).toMatchObject({ status: 1, output: [], errors: expect.stringMatching(/read on every write relay/i) });
  expect(a.current()).toEqual(stored);
  expect(a.published).toEqual([]);
});

it("does not patch metadata from an incomplete read even if it returned an event", async () => {
  const a = await relay({ stored: profileEvent({ name: "Alice" }), read: "closed" });
  setMyRelays([entry(a.url)]);
  expect(await profileSet("about=new")).toMatchObject({ status: 1, output: [], errors: expect.stringMatching(/safely read/i) });
  expect(a.published).toEqual([]);
});

it("patches verified metadata without dropping extension fields or untouched tags", async () => {
  const tags = [["custom", "tag"]];
  const stored = profileEvent({ name: "Alice", about: "old", picture: "remove me", empty: "", custom: { nested: [1, false, null] } }, tags);
  const a = await relay({ stored });
  setMyRelays([entry(a.url)]);
  expect((await profileSet("about=new", "picture=")).status).toBe(0);
  const [updated] = a.published;
  expect(updated.created_at).toBeGreaterThan(stored.created_at);
  expect(updated.tags).toEqual(tags);
  expect(JSON.parse(a.current().content)).toEqual({ name: "Alice", about: "new", empty: "", custom: { nested: [1, false, null] } });
});

it("creates initial metadata after a complete empty read", async () => {
  const a = await relay();
  setMyRelays([entry(a.url)]);
  expect((await profileSet("name=Alice")).status).toBe(0);
  expect(JSON.parse(a.current().content)).toEqual({ name: "Alice" });
});

it("reports no write relays without claiming it created a profile", async () => {
  const a = await relay();
  setMyRelays([entry(a.url, true, false)]);
  expect(await profileSet("name=Alice")).toMatchObject({ status: 1, output: [], errors: expect.stringMatching(/no write relays/i) });
  expect(a.published).toEqual([]);
});

it("does not report or cache rejected metadata as saved", async () => {
  const a = await relay({ first: "reject" });
  setMyRelays([entry(a.url)]);
  expect(await profileSet("name=Alice")).toMatchObject({ status: 1, output: [], errors: expect.stringMatching(/rejected/i) });
  expect(useProfileCache.getState().profiles[keys.pubkeyHex]).toBeUndefined();
});

it("does not patch a profile whose latest content is not a metadata object", async () => {
  const a = await relay({ stored: profileEvent(["not metadata"]) });
  setMyRelays([entry(a.url)]);
  expect(await profileSet("name=Alice")).toMatchObject({ status: 1, output: [], errors: expect.stringMatching(/invalid metadata/i) });
  expect(a.published).toEqual([]);
});
