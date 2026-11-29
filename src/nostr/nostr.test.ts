import { describe, expect, it } from "vitest";
import { signNostrEvent } from "../crypto/wallet";
import { matchFilter, serialiseForId } from "./events";
import { nip19Decode, noteEncode, nprofileEncode, npubEncode, toPubkeyHex } from "./nip19";

// NIP-19 test vector
const PUB = "3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d";
const NPUB = "npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6";

describe("nip19", () => {
  it("encodes and decodes npub (spec vector)", () => {
    expect(npubEncode(PUB)).toBe(NPUB);
    expect(nip19Decode(NPUB)).toEqual({ type: "npub", hex: PUB });
  });

  it("round-trips nprofile with relay hints", () => {
    const s = nprofileEncode(PUB, ["wss://r.swaraj", "wss://relay-two.swaraj"]);
    expect(s).toBe(
      "nprofile1qqsrhuxx8l9ex335q7he0f09aej04zpazpl0ne2cgukyawd24mayt8gppemhxue69uhhytnnwashyct2qyt8wumn8ghj7un9d3shjtt5wahjuumhv9exz6sje9pgf",
    );
    expect(nip19Decode(s)).toEqual({ type: "nprofile", hex: PUB, relays: ["wss://r.swaraj", "wss://relay-two.swaraj"] });
  });

  it("reads pubkeys from hex, npub, nprofile and nostr: links", () => {
    expect(toPubkeyHex(PUB)).toBe(PUB);
    expect(toPubkeyHex(`nostr:${NPUB}`)).toBe(PUB);
    expect(toPubkeyHex(nprofileEncode(PUB))).toBe(PUB);
    expect(toPubkeyHex("hello")).toBeUndefined();
    expect(nip19Decode(noteEncode(PUB)).type).toBe("note");
  });
});

describe("events", () => {
  const secret = "0000000000000000000000000000000000000000000000000000000000000003";
  const ev = signNostrEvent(secret, "hello #nostr", 1700000000, 1, [["t", "nostr"]]);

  it("serialises exactly what the id hashes", () => {
    expect(serialiseForId(ev)).toBe(`[0,"${ev.pubkey}",1700000000,1,[["t","nostr"]],"hello #nostr"]`);
  });

  it("matches NIP-01 filters", () => {
    expect(matchFilter({ kinds: [1] }, ev)).toBe(true);
    expect(matchFilter({ kinds: [0] }, ev)).toBe(false);
    expect(matchFilter({ authors: [ev.pubkey.slice(0, 8)] }, ev)).toBe(true);
    expect(matchFilter({ "#t": ["nostr"] }, ev)).toBe(true);
    expect(matchFilter({ "#t": ["bitcoin"] }, ev)).toBe(false);
    expect(matchFilter({ since: 1700000001 }, ev)).toBe(false);
    expect(matchFilter({ until: 1700000000, kinds: [1] }, ev)).toBe(true);
  });
});
