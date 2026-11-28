#!/usr/bin/env node
// Minimal in-memory Nostr relay (NIP-01) for developing and testing the lab's Nostr clients offline.
//   node scripts/dev-relay.mjs [port]      → ws://localhost:7777
// Verifies ids and signatures, stores events in memory (replaceable kinds 0, 3, 10000-19999 keep the newest),
// answers REQ with stored events then EOSE, and forwards new events to live subscriptions. Not for production.

import { WebSocketServer } from "ws";
import { schnorr } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

const port = Number(process.argv[2] ?? 7777);
const events = new Map();
const subs = new Map(); // ws -> Map<subId, filters[]>

const replaceable = (k) => k === 0 || k === 3 || (k >= 10000 && k < 20000);

function valid(ev) {
  try {
    const id = bytesToHex(sha256(utf8ToBytes(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))));
    return id === ev.id && schnorr.verify(hexToBytes(ev.sig), hexToBytes(ev.id), hexToBytes(ev.pubkey));
  } catch {
    return false;
  }
}

function matches(f, ev) {
  if (f.ids && !f.ids.some((x) => ev.id.startsWith(x))) return false;
  if (f.authors && !f.authors.some((x) => ev.pubkey.startsWith(x))) return false;
  if (f.kinds && !f.kinds.includes(ev.kind)) return false;
  if (f.since !== undefined && ev.created_at < f.since) return false;
  if (f.until !== undefined && ev.created_at > f.until) return false;
  for (const [k, vals] of Object.entries(f)) {
    if (k.startsWith("#") && Array.isArray(vals) && !ev.tags.some((t) => t[0] === k.slice(1) && vals.includes(t[1]))) return false;
  }
  return true;
}

const wss = new WebSocketServer({ port });
wss.on("connection", (ws) => {
  subs.set(ws, new Map());
  ws.on("close", () => subs.delete(ws));
  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return ws.send(JSON.stringify(["NOTICE", "invalid JSON"]));
    }
    const [type, ...rest] = msg;
    if (type === "EVENT") {
      const ev = rest[0];
      if (!ev || !valid(ev)) return ws.send(JSON.stringify(["OK", ev?.id ?? "", false, "invalid: bad id or signature"]));
      if (replaceable(ev.kind)) {
        for (const [id, old] of events) {
          if (old.kind === ev.kind && old.pubkey === ev.pubkey) {
            if (old.created_at > ev.created_at) return ws.send(JSON.stringify(["OK", ev.id, true, "duplicate: have a newer one"]));
            events.delete(id);
          }
        }
      }
      const dup = events.has(ev.id);
      events.set(ev.id, ev);
      ws.send(JSON.stringify(["OK", ev.id, true, dup ? "duplicate:" : ""]));
      if (!dup)
        for (const [client, s] of subs)
          for (const [id, filters] of s) if (filters.some((f) => matches(f, ev))) client.send(JSON.stringify(["EVENT", id, ev]));
    } else if (type === "REQ") {
      const [id, ...filters] = rest;
      subs.get(ws).set(id, filters);
      const out = new Map();
      for (const f of filters) {
        const hits = [...events.values()].filter((ev) => matches(f, ev)).sort((a, b) => b.created_at - a.created_at);
        for (const ev of hits.slice(0, f.limit ?? 500)) out.set(ev.id, ev);
      }
      for (const ev of out.values()) ws.send(JSON.stringify(["EVENT", id, ev]));
      ws.send(JSON.stringify(["EOSE", id]));
    } else if (type === "CLOSE") {
      subs.get(ws).delete(rest[0]);
    } else {
      ws.send(JSON.stringify(["NOTICE", `unknown message ${type}`]));
    }
  });
});
console.log(`dev relay on ws://localhost:${port}`);
