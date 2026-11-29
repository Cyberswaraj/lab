import { hexToBytes } from "@noble/hashes/utils.js";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { newNostrKeys, nostrKeysFromMnemonic, nostrKeysFromSecret, signNostrEvent, type NostrEvent, type NostrKeys } from "../crypto/wallet";
import { os, useProfile } from "../os/api";
import { idbStorage } from "../os/persist";
import type { ProfileId } from "../os/types";
import { nip19Decode } from "./nip19";
import { normaliseRelay, parseRelayAddress } from "./relay-address";

/*
 * Each lab user has one Nostr identity (a key pair) and one relay list, shared by every client in the OS:
 * that is the point of the course (same identity and data, different apps). Keys are kept in the browser.
 */

export interface RelayEntry {
  url: string;
  read: boolean;
  write: boolean;
}

interface Saved {
  secretHex: string;
  source: "generated" | "imported" | "seed";
  created: number;
}

interface NostrState {
  identities: Record<ProfileId, Saved>;
  relays: Record<ProfileId, RelayEntry[]>;
  setIdentity(user: ProfileId, s: Saved): void;
  forgetIdentity(user: ProfileId): void;
  setRelays(user: ProfileId, relays: RelayEntry[]): void;
}

// Version 1 could persist these implicit defaults alongside user-added relays. Compare the
// complete canonical URL, not the hostname or a suffix: other paths/ports are separate relays.
const RETIRED_DEFAULTS = new Set(["wss://abc.relay.cyberswaraj.org", "wss://xyz.relay.cyberswaraj.org"]);

export const useNostr = create<NostrState>()(
  persist(
    (set) => ({
      identities: {},
      relays: {},
      setIdentity: (user, s) => set((st) => ({ identities: { ...st.identities, [user]: s } })),
      forgetIdentity: (user) =>
        set((st) => {
          const identities = { ...st.identities };
          delete identities[user];
          return { identities };
        }),
      setRelays: (user, relays) => set((st) => ({ relays: { ...st.relays, [user]: relays } })),
    }),
    {
      name: "lab:nostr",
      storage: idbStorage(),
      version: 2,
      migrate: (persisted, version) => {
        const state = persisted as NostrState;
        if (version !== 1) return state;
        const relays = Object.fromEntries(Object.entries(state.relays).map(([profile, entries]) => [
          profile, entries.filter(({ url }) => !RETIRED_DEFAULTS.has(parseRelayAddress(url) ?? "")),
        ]));
        return { ...state, relays };
      },
      partialize: (s) => ({ identities: s.identities, relays: s.relays }) as NostrState,
    },
  ),
);

function canonicalRelays(entries: RelayEntry[], parse: (input: string) => string | undefined): RelayEntry[] {
  const byUrl = new Map<string, RelayEntry>();
  for (const { url: input, read, write } of entries) {
    const url = parse(input);
    if (!url) continue;
    const prior = byUrl.get(url);
    byUrl.set(url, { url, read: read || !!prior?.read, write: write || !!prior?.write });
  }
  return [...byUrl.values()];
}

function restoredRelays(saved: RelayEntry[] | undefined): RelayEntry[] {
  // Older versions stored malformed URLs. Ignore them rather than connecting to them or blocking edits.
  return canonicalRelays(saved ?? [], parseRelayAddress);
}

/* ---------------- non-React accessors (commands, handlers) ---------------- */

export function myKeys(user = os.profile().id): NostrKeys | undefined {
  const s = useNostr.getState().identities[user];
  return s ? nostrKeysFromSecret(hexToBytes(s.secretHex)) : undefined;
}

export function myRelays(user = os.profile().id): RelayEntry[] {
  return restoredRelays(useNostr.getState().relays[user]);
}

export const readRelays = (user?: ProfileId) => myRelays(user).filter((r) => r.read).map((r) => r.url);
export const writeRelays = (user?: ProfileId) => myRelays(user).filter((r) => r.write).map((r) => r.url);

function saveIdentity(keys: NostrKeys, source: Saved["source"]) {
  useNostr.getState().setIdentity(os.profile().id, { secretHex: keys.secretHex, source, created: Date.now() });
  os.emit({ type: "nostr:identity", npub: keys.npub, source });
  return keys;
}

export const generateIdentity = () => saveIdentity(newNostrKeys(), "generated");
export const identityFromSeed = (mnemonic: string) => saveIdentity(nostrKeysFromMnemonic(mnemonic), "seed");

/** Import an nsec (or 64-char hex secret). Throws on anything else. */
export function importIdentity(nsecOrHex: string): NostrKeys {
  const t = nsecOrHex.trim();
  let hex: string;
  if (/^[0-9a-f]{64}$/i.test(t)) hex = t.toLowerCase();
  else {
    const d = nip19Decode(t);
    if (d.type !== "nsec") throw new Error("That is not an nsec (private key).");
    hex = d.hex;
  }
  return saveIdentity(nostrKeysFromSecret(hexToBytes(hex)), "imported");
}

export function setMyRelays(relays: RelayEntry[]) {
  const clean = canonicalRelays(relays, normaliseRelay);
  const user = os.profile().id;
  const previous = myRelays(user);
  if (JSON.stringify(clean) === JSON.stringify(previous)) return;
  const existing = new Set(previous.map((r) => r.url));
  const urls = clean.map((r) => r.url);
  useNostr.getState().setRelays(user, clean);
  os.emit({ type: "nostr:relays", relays: urls, added: urls.filter((url) => !existing.has(url)) });
}

/** Sign an event with the current user's key. Throws if they have no identity yet. */
export function signAsMe(kind: number, content: string, tags: string[][] = []): NostrEvent {
  const keys = myKeys();
  if (!keys) throw new Error("No Nostr identity yet: create one first.");
  return signNostrEvent(keys.secretHex, content, Math.floor(Date.now() / 1000), kind, tags);
}

/* ---------------- hooks ---------------- */

export function useMyKeys(): NostrKeys | undefined {
  const me = useProfile();
  const saved = useNostr((s) => s.identities[me.id]);
  return saved ? nostrKeysFromSecret(hexToBytes(saved.secretHex)) : undefined;
}

export function useMyRelays(): RelayEntry[] {
  const me = useProfile();
  const relays = useNostr((s) => s.relays[me.id]);
  return restoredRelays(relays);
}
