
import { once } from "node:events";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";

vi.mock("../os/persist", () => ({
  idbStorage: () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }),
}));
vi.mock("../os/api", async () => {
  const { bus } = await import("../os/bus");
  const profile = { id: "test-profile" };
  return { os: { emit: bus.emit, profile: () => profile }, useProfile: () => profile };
});

import { signNostrEvent } from "../crypto/wallet";
import { fetchFollowList, setFollow } from "./events";
import { generateIdentity, setMyRelays } from "./identity";
import { publish } from "./pool";

let keys;
const servers = [];
const bob = "b".repeat(64);
const ravi = "c".repeat(64);
const config = (url, read = true, write = true) => ({ url, read, write });
const change = (target, follow = true) => setFollow("cli", keys.pubkeyHex, target, follow);

async function relay({ read = "eose", ack = true, stored, delay = 0 } = {}) {
  const wire = [];
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  servers.push(server);
  await once(server, "listening");
  server.on("connection", (ws) => ws.on("message", (raw) => {
    const frame = JSON.parse(raw);
    wire.push(frame);
    const [type, item] = frame;
    const send = (msg) => ws.send(JSON.stringify(msg));
    if (type === "REQ") {
      const respond = () => {
        if (stored) send(["EVENT", item, stored]);
        if (read === "eose") send(["EOSE", item]);
        if (read === "more") send(["EOSE", item, ["more"]]);
        if (read === "auth") send(["EOSE", item, ["auth"]]);
        if (read === "finish") send(["EOSE", item, ["finish", "unknown-hint"]]);
        if (read === "malformed") send(["EOSE", item, false]);
        if (read === "closed") send(["CLOSED", item, "restricted: no reads"]);
        if (read === "disconnect") ws.close();
      };
      if (delay) setTimeout(respond, delay);
      else respond();
    } else if (type === "EVENT") {
      if (ack === true && (!stored || item.created_at > stored.created_at)) stored = item;
      if (ack !== null) send(["OK", item.id, ack, ack === true ? "" : "blocked: test rejection"]);
    }
  }));
  return { url: `ws://127.0.0.1:${server.address().port}`, published: () => wire.filter((f) => f[0] === "EVENT").map((f) => f[1]) };
}

beforeEach(() => { keys = generateIdentity(); setMyRelays([]); });
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => {
    for (const ws of server.clients) ws.close();
    return new Promise((resolve) => server.close(resolve));
  }));
});

it("publishes a first follow after genuine empty EOSE", async () => {
  const a = await relay();
  setMyRelays([config(a.url)]);
  expect((await change(bob)).results[0].ok).toBe(true);
  expect((await fetchFollowList(keys.pubkeyHex, "cli")).tags).toEqual([["p", bob]]);
});

it("does not overwrite an existing list when its relay is switched to write-only", async () => {
  const a = await relay();
  setMyRelays([config(a.url)]);
  await change(bob);
  setMyRelays([config(a.url, false)]);
  await expect(change(ravi)).rejects.toThrow(/read/i);
  setMyRelays([config(a.url)]);
  expect((await fetchFollowList(keys.pubkeyHex, "cli")).tags).toEqual([["p", bob]]);
  expect(a.published()).toHaveLength(1);
}, 9000);

it.each(["closed", "disconnect", "silent", "more", "malformed", "auth"])("does not replace from a partial snapshot (%s)", async (read) => {
  const stored = signNostrEvent(keys.secretHex, "", 100, 3, [["p", bob]]);
  const a = await relay({ stored, read });
  const b = await relay();
  setMyRelays([config(a.url), config(b.url)]);
  await expect(change(ravi)).rejects.toThrow(/safely read/i);
  expect([...a.published(), ...b.published()]).toEqual([]);
}, 9000);

it("does not replace on a write-only destination even if another relay can read", async () => {
  const a = await relay();
  const b = await relay();
  setMyRelays([config(a.url), config(b.url, false)]);
  await expect(change(ravi)).rejects.toThrow(/read/i);
  expect([...a.published(), ...b.published()]).toEqual([]);
});

it("accepts an empty subscription with the EOSE finish hint", async () => {
  const a = await relay({ read: "finish" });
  setMyRelays([config(a.url)]);
  expect((await change(bob)).results[0].ok).toBe(true);
});

it("preserves the winning list, tag hints and content across immediate updates", async () => {
  const now = Math.floor(Date.now() / 1000);
  const old = signNostrEvent(keys.secretHex, "older", now - 1, 3, [["p", "d".repeat(64)]]);
  const tags = [["p", bob, "wss://example.org/hint", "Bob"], ["custom", "untouched"]];
  const a = await relay({ stored: old });
  const b = await relay({ stored: signNostrEvent(keys.secretHex, "keep", now, 3, tags) });
  setMyRelays([config(a.url), config(b.url)]);
  const repeated = await change(bob);
  expect(repeated.event.tags).toEqual(tags);
  expect(repeated.event.content).toBe("keep");
  expect(repeated.event.created_at).toBeGreaterThan(now);
  const added = await change(ravi);
  expect(added.event.tags).toEqual([...tags, ["p", ravi]]);
  expect((await fetchFollowList(keys.pubkeyHex, "cli")).id).toBe(added.event.id);
  expect((await change(ravi, false)).event.tags).toEqual(tags);
});

it("serializes overlapping follow updates in this client session", async () => {
  const a = await relay();
  setMyRelays([config(a.url)]);
  await Promise.all([change(bob), change(ravi)]);
  expect((await fetchFollowList(keys.pubkeyHex, "cli")).tags).toEqual([["p", bob], ["p", ravi]]);
});

it("does not publish if the relay configuration changes while reading", async () => {
  const a = await relay({ delay: 40 });
  setMyRelays([config(a.url)]);
  const updating = change(bob);
  setTimeout(() => setMyRelays([config(a.url, false)]), 5);
  await expect(updating).rejects.toThrow(/changed/i);
  expect(a.published()).toEqual([]);
});

it("does not treat a malformed signed-event response as an empty list", async () => {
  const stored = signNostrEvent(keys.secretHex, "original", 100, 3, [["p", bob]]);
  const a = await relay({ stored: { ...stored, content: "changed without resigning" } });
  setMyRelays([config(a.url)]);
  await expect(change(ravi)).rejects.toThrow(/safely read/i);
  expect(a.published()).toEqual([]);
});

it("picks the lowest event id for equal replacement timestamps", async () => {
  const one = signNostrEvent(keys.secretHex, "one", 100, 3, [["p", bob]]);
  const two = signNostrEvent(keys.secretHex, "two", 100, 3, [["p", ravi]]);
  const [winner, loser] = [one, two].sort((a, b) => a.id.localeCompare(b.id));
  const a = await relay({ stored: loser });
  const b = await relay({ stored: winner, delay: 15 });
  setMyRelays([config(a.url), config(b.url)]);
  expect((await fetchFollowList(keys.pubkeyHex, "cli")).id).toBe(winner.id);
  expect((await change("d".repeat(64))).event.tags.slice(0, 1)).toEqual(winner.tags);
});

it.each([null, "false"])("does not turn a silent relay or nonboolean OK (%s) into a rejection", async (ack) => {
  const a = await relay({ ack });
  const event = signNostrEvent(keys.secretHex, "test transport");
  const [result] = await publish({ client: "inspector", event, relays: [a.url], timeoutMs: 150 });
  expect(a.published()).toHaveLength(1);
  expect(result).toEqual({ relay: a.url, ok: false, delivery: "unknown", message: "no answer from relay" });
});

it("captures an explicit OK false with the original event id", async () => {
  const a = await relay({ ack: false });
  const event = signNostrEvent(keys.secretHex, "test refusal");
  const [result] = await publish({ client: "inspector", event, relays: [a.url] });
  expect(result.ack).toEqual(["OK", event.id, false, "blocked: test rejection"]);
});
