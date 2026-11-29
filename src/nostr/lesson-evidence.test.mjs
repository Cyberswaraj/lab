import { once } from "node:events";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import { signNostrEvent } from "../crypto/wallet";
import { login, os } from "../os/api";
import { bus } from "../os/bus";
import { useLessons } from "../os/lessons";
import { lessons } from "../os/registry";
import { fetchFollowList, publishNote, publishReaction, publishRepost, reportFollowRead, setFollow } from "./events";
import { generateIdentity, myRelays, setMyRelays, useNostr } from "./identity";
import { subscribe } from "./pool";

vi.mock("../os/persist", () => ({
  idbStorage: () => ({ getItem: async (name) => disk.get(name) ?? null, setItem: async (name, value) => { disk.set(name, value); }, removeItem: async (name) => { disk.delete(name); } }),
}));
const { disk } = vi.hoisted(() => ({ disk: new Map() }));

const followsLesson = lessons.findIndex((lesson) => lesson.id === "nostr-08-follows");
const see = lessons[followsLesson].steps[1].tasks[0].done;
const [post, interact] = lessons.find((lesson) => lesson.id === "nostr-03-chirp").steps[2].tasks.map((task) => task.done);
const target = "b".repeat(64);
const servers = [];
let keys;

beforeAll(() => {
  os.createUser({ name: "Nostr Evidence", username: "evidence" });
  if (!login("evidence")) throw new Error("Could not log in test profile");
});

beforeEach(() => {
  vi.stubGlobal("WebSocket", class extends WebSocket {
    constructor(url) {
      if (new URL(url).hostname !== "127.0.0.1") throw new Error(`Non-loopback relay blocked: ${url}`);
      super(url);
    }
  });
  keys = generateIdentity();
  setMyRelays([]);
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => {
    for (const ws of server.clients) ws.close();
    return new Promise((resolve) => server.close(resolve));
  }));
  vi.unstubAllGlobals();
});

async function relay({ stored, accept = true, live = false } = {}) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  servers.push(server);
  await once(server, "listening");
  server.on("connection", (ws) => {
    const subscriptions = new Set();
    ws.on("message", (raw) => {
      const [type, item] = JSON.parse(raw);
      const send = (frame) => ws.send(JSON.stringify(frame));
      if (type === "REQ") {
        subscriptions.add(item);
        if (stored) send(["EVENT", item, stored]);
        send(["EOSE", item]);
      } else if (type === "CLOSE") {
        subscriptions.delete(item);
      } else if (type === "EVENT") {
        if (accept) {
          stored = item;
          if (live) for (const id of subscriptions) send(["EVENT", id, item]);
        }
        send(["OK", item.id, accept, accept ? "" : "blocked: test rejection"]);
      }
    });
  });
  return `ws://127.0.0.1:${server.address().port}`;
}

function track(busTypes, act) {
  const received = [];
  const stop = bus.on((event) => { if (busTypes.includes(event.type)) received.push(event); });
  return Promise.resolve().then(act).then(() => received).finally(stop);
}

it.each(["saved", "edited"])("merges complementary Read/Write settings for %s URL aliases", (source) => {
  const config = (url, read = true, write = true) => ({ url, read, write });
  const entries = [
    config("localhost:2817", true, false),
    config("ws://127.0.0.1:2818"),
    config("ws://LOCALHOST:2817/", false, true),
  ];
  const expected = [config("ws://localhost:2817"), config("ws://127.0.0.1:2818")];
  if (source === "saved") {
    useNostr.getState().setRelays("evidence", [...entries, config("https://invalid")]);
  } else {
    setMyRelays(entries);
    expect(useNostr.getState().relays.evidence).toEqual(expected);
  }
  expect(myRelays()).toEqual(expected);
});

it("starts without public relays and removes only the old built-ins from version 1 storage", async () => {
  const entry = (url, read = true, write = true) => ({ url, read, write });
  const identities = useNostr.getState().identities;
  const obsolete = "wss://abc.relay.cyberswaraj.org";
  const kept = [entry(`${obsolete}/nostr`, false, true), entry("wss://relay.damus.io", true, false)];
  expect(myRelays("new-profile")).toEqual([]);
  disk.set("lab:nostr", { version: 1, state: { identities, relays: {
    evidence: [entry("WSS://ABC.relay.cyberswaraj.org:443/"), ...kept, entry("wss://xyz.relay.cyberswaraj.org", true, false)],
    empty: [],
  } } });
  await useNostr.persist.rehydrate();
  expect(myRelays()).toEqual(kept);
  expect(myRelays("empty")).toEqual([]);
  expect(useNostr.getState().identities).toEqual(identities);
  expect(disk.get("lab:nostr")).toMatchObject({ version: 2, state: { relays: { evidence: kept, empty: [] } } });

  setMyRelays([...kept, entry(obsolete)]);
  await useNostr.persist.rehydrate();
  expect(myRelays()).toEqual([...kept, entry(obsolete)]);
});

it("rejects an older relay revision even when it has the same follow target", async () => {
  const older = signNostrEvent(keys.secretHex, "", 100, 3, [["p", target]]);
  const staleRelay = await relay({ stored: older });
  const writer = await relay({ stored: older });
  setMyRelays([{ url: writer, read: true, write: true }]);
  const { event: accepted } = await setFollow("cli", keys.pubkeyHex, target, true);
  expect(accepted.id).not.toBe(older.id);
  const credit = [];
  const stop = bus.on((event) => { if (event.type === "nostr:follow-list-read") credit.push(see(event)); });
  try {
    reportFollowRead("flock.swaraj", await fetchFollowList(keys.pubkeyHex, "flock.swaraj", [staleRelay]));
    reportFollowRead("cli", await fetchFollowList(keys.pubkeyHex, "cli"));
    reportFollowRead("flock.swaraj", await fetchFollowList(keys.pubkeyHex, "flock.swaraj"));
  } finally {
    stop();
  }
  expect(credit).toEqual([false, false, true]);
});

it.each(["chirp", "flock.swaraj"])("reconsiders a verified read already shown in %s on entry to step two", async (client) => {
  const writer = await relay({ live: true });
  setMyRelays([{ url: writer, read: true, write: true }]);
  useLessons.getState().go(followsLesson, 0);
  const { promise: opened, resolve } = Promise.withResolvers();
  const sub = subscribe({
    client, relays: [writer], filters: [{ kinds: [3], authors: [keys.pubkeyHex], limit: 1 }],
    onEvent: (list) => reportFollowRead(client, list), onEose: resolve,
  });
  try {
    await opened;
    const events = await track(["nostr:follow-list-read", "nostr:followed", "lesson:step"], async () => {
      await setFollow("cli", keys.pubkeyHex, target, true);
      expect(useLessons.getState().stepIdx).toBe(0);
      useLessons.getState().next();
    });
    expect(events.map((event) => event.type)).toEqual(["nostr:follow-list-read", "nostr:followed", "lesson:step"]);
    expect(useLessons.getState().stepIdx).toBe(1);
    expect(see(events[2])).toBe(true);
  } finally {
    sub.close();
  }
});

it("does not reconsider a previously shown revision after a newer list is read", async () => {
  const writer = await relay();
  setMyRelays([{ url: writer, read: true, write: true }]);
  const { event: accepted } = await setFollow("cli", keys.pubkeyHex, target, true);
  const newerRelay = await relay({ stored: signNostrEvent(keys.secretHex, "", accepted.created_at + 1, 3, []) });
  const read = await fetchFollowList(keys.pubkeyHex, "flock.swaraj");
  reportFollowRead("flock.swaraj", read);
  reportFollowRead("chirp", await fetchFollowList(keys.pubkeyHex, "chirp", [newerRelay]));
  const events = await track(["nostr:follow-list-read"], () => reportFollowRead("flock.swaraj", read));
  expect(events).toHaveLength(1);
  expect(see(events[0])).toBe(false);
});

it("does not mistake the renamed Flock website for a different client", async () => {
  const writer = await relay();
  setMyRelays([{ url: writer, read: true, write: true }]);
  const { event: accepted } = await setFollow("flock.lab", keys.pubkeyHex, target, true);
  const read = await fetchFollowList(keys.pubkeyHex, "flock.swaraj");
  const events = await track(["nostr:follow-list-read"], () => reportFollowRead("flock.swaraj", read));
  expect(events[0].eventId).toBe(accepted.id);
  expect(see(events[0])).toBe(false);
  const other = await track(["nostr:follow-list-read"], () => reportFollowRead("cli", read));
  expect(see(other[0])).toBe(true);
});

it.each([
  ["post", true, "chirp", false, true, false],
  ["reply", true, "chirp", false, false, true],
  ["like", true, "chirp", false, false, true],
  ["repost", true, "chirp", false, false, false],
  ["dislike", true, "chirp", false, false, false],
  ["reply", true, "chirp", true, false, false],
  ["like", true, "chirp", true, false, false],
  ["post", false, "chirp", false, false, false],
  ["reply", false, "chirp", false, false, false],
  ["like", false, "chirp", false, false, false],
  ["post", true, "flock.swaraj", false, false, false],
])("Lesson 03 credit for %s (accepted=%s, client=%s, self=%s)", async (action, accept, client, self, postCredit, interactionCredit) => {
  const url = await relay({ accept });
  setMyRelays([{ url, read: true, write: true }]);
  const note = signNostrEvent(self ? keys.secretHex : "0".repeat(63) + "3", "A note to interact with");
  const events = await track(["nostr:published", "nostr:note-action"], async () => {
    const { results } = await ({
      post: () => publishNote(client, "Hello #nostr"),
      reply: () => publishNote(client, "That's interesting", note),
      like: () => publishReaction(client, note),
      dislike: () => publishReaction(client, note, "-"),
      repost: () => publishRepost(client, note),
    })[action]();
    expect(results.map(({ ok }) => ok)).toEqual([accept]);
  });
  expect([events.some(post), events.some(interact)]).toEqual([postCredit, interactionCredit]);
});
