import { HDKey } from "@scure/bip32";
import { describe, expect, it } from "vitest";
import {
  decodeNip19,
  deriveWallet,
  entropyHexToMnemonic,
  fromWif,
  isValidMnemonic,
  mnemonicBreakdown,
  mnemonicProblem,
  newMnemonic,
  nostrKeysFromMnemonic,
  nostrKeysFromSecret,
  fromHex,
  seedFromMnemonic,
  signMessage,
  signNostrEvent,
  toHex,
  verifyMessage,
  verifyNostrEvent,
} from "./wallet";

// Official BIP39 vectors (trezor/python-mnemonic vectors.json, passphrase "TREZOR").
const BIP39: [string, string, string][] = [
  [
    "00000000000000000000000000000000",
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
    "c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04",
  ],
  [
    "7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f",
    "legal winner thank year wave sausage worth useful legal winner thank yellow",
    "2e8905819b8723fe2c1d161860e5ee1830318dbf49a83bd451cfb8440c28bd6fa457fe1296106559a3c80937a1c1069be3a3a5bd381ee6260e8d9739fce1f607",
  ],
  [
    "80808080808080808080808080808080",
    "letter advice cage absurd amount doctor acoustic avoid letter advice cage above",
    "d71de856f81a8acc65e6fc851a38d4d7ec216fd0796d0a6827a3ad6ed5511a30fa280f12eb2e47ed2ac03b5c462a0358d18d69fe4f985ec81778c1b370b652a8",
  ],
  [
    "ffffffffffffffffffffffffffffffff",
    "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong",
    "ac27495480225222079d7be181583751e86f571027b0497b5b5d11218e0a8a13332572917f0f8e5a589620c6f15b11c61dee327651a14c34e18231052e48c069",
  ],
  [
    "9e885d952ad362caeb4efe34a8e91bd2",
    "ozone drill grab fiber curtain grace pudding thank cruise elder eight picnic",
    "274ddc525802f7c828d8ef7ddbcdc5304e87ac3535913611fbbfa986d0c9e5476c91689f9c8a54fd55bd38606aa6a8595ad213d4c9c9f9aca3fb217069a41028",
  ],
  [
    "0000000000000000000000000000000000000000000000000000000000000000",
    "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art",
    "bda85446c68413707090a52022edd26a1c9462295029f2e60cd7c4f2bbd3097170af7a4d73245cafa9c3cca8d561a7c3de6f5d4a10be8ed2a5e608d68f92fcc8",
  ],
];

describe("BIP39", () => {
  it.each(BIP39)("entropy %s", (entropy, mnemonic, seed) => {
    expect(entropyHexToMnemonic(entropy)).toBe(mnemonic);
    expect(isValidMnemonic(mnemonic)).toBe(true);
    expect(toHex(seedFromMnemonic(mnemonic, "TREZOR"))).toBe(seed);
    expect(mnemonicBreakdown(mnemonic).entropyHex).toBe(entropy);
  });

  it("generates valid 12-word phrases", () => {
    const m = newMnemonic();
    expect(m.split(" ")).toHaveLength(12);
    expect(isValidMnemonic(m)).toBe(true);
  });

  it("explains invalid phrases", () => {
    expect(mnemonicProblem("abandon abandon")).toMatch(/12 or 24/);
    expect(mnemonicProblem(BIP39[0][1].replace("about", "bitcoinz"))).toMatch(/#12/);
    expect(mnemonicProblem(BIP39[0][1].replace("about", "abandon"))).toMatch(/checksum/);
    expect(mnemonicProblem("  ABANDON " + BIP39[0][1].split(" ").slice(1).join("  "))).toBeUndefined();
  });

  it("breaks words into 11-bit numbers", () => {
    const b = mnemonicBreakdown(BIP39[3][1]);
    expect(b.words[0]).toEqual({ word: "zoo", index: 2047, bits: "11111111111" });
    expect(b.checksumBits).toBe(4);
  });
});

describe("BIP32 test vector 1", () => {
  const root = HDKey.fromMasterSeed(fromHex("000102030405060708090a0b0c0d0e0f"));
  it("master", () => {
    expect(root.publicExtendedKey).toBe(
      "xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8",
    );
    expect(root.privateExtendedKey).toBe(
      "xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi",
    );
  });
  it("m/0'/1/2'/2/1000000000", () => {
    const k = root.derive("m/0'/1/2'/2/1000000000");
    expect(k.publicExtendedKey).toBe(
      "xpub6H1LXWLaKsWFhvm6RVpEL9P4KfRZSW7abD2ttkWP3SSQvnyA8FSVqNTEcYFgJS2UaFcxupHiYkro49S8yGasTvXEYBVPamhGW6cFJodrTHy",
    );
  });
});

describe("BIP84 (official vector, 'abandon ... about')", () => {
  const w = deriveWallet(BIP39[0][1]);
  it("fingerprint and account xpub", () => {
    expect(w.fingerprint).toBe("73c5da0a");
    expect(w.accountXpub).toBe(
      "xpub6CatWdiZiodmUeTDp8LT5or8nmbKNcuyvz7WyksVFkKB4RHwCD3XyuvPEbvqAQY3rAPshWcMLoP2fMFMKHPJ4ZeZXYVUhLv1VMrjPC7PW6V",
    );
  });
  it("first receive address", () => {
    const a = w.addresses[0];
    expect(a.path).toBe("m/84'/0'/0'/0/0");
    expect(a.address).toBe("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
    expect(a.publicKeyHex).toBe("0330d54fd0dd420a6e5f8d3624f5f3482cae350f79d5f0753bf5beef9c2d91af3c");
    expect(a.wif).toBe("KyZpNDKnfs94vbrwhJneDi77V6jF64PWPF8x5cdJb8ifgg2DUc9d");
    expect(toHex(fromWif(a.wif))).toBe(a.privateKeyHex);
  });
  it("second receive address", () => {
    expect(w.addresses[1].address).toBe("bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g");
  });
  it("same words, same wallet", () => {
    expect(deriveWallet(BIP39[0][1].toUpperCase()).addresses).toEqual(w.addresses);
  });
});

describe("BIP-137 signed messages", () => {
  const w = deriveWallet(BIP39[0][1]);
  const a = w.addresses[0];
  it("sign and verify", () => {
    const sig = signMessage("Hello Cyberswaraj", fromHex(a.privateKeyHex));
    expect(sig).toHaveLength(88);
    const r = verifyMessage(a.address, "Hello Cyberswaraj", sig);
    expect(r.ok).toBe(true);
    expect(r.recoveredPubkey).toBe(a.publicKeyHex);
    // deterministic (RFC 6979)
    expect(signMessage("Hello Cyberswaraj", fromHex(a.privateKeyHex))).toBe(sig);
  });
  it("fails for a changed message or another address", () => {
    const sig = signMessage("Pay 1 BTC", fromHex(a.privateKeyHex));
    expect(verifyMessage(a.address, "Pay 9 BTC", sig).ok).toBe(false);
    expect(verifyMessage(w.addresses[1].address, "Pay 1 BTC", sig).ok).toBe(false);
    expect(verifyMessage(a.address, "Pay 1 BTC", "nonsense").ok).toBe(false);
  });
});

describe("Nostr", () => {
  it("NIP-06 vector", () => {
    const k = nostrKeysFromMnemonic("leader monkey parrot ring guide accident before fence cannon height naive bean");
    expect(k.secretHex).toBe("7f7ff03d123792d6ac594bfa67bf6d0c0ab55b6b1fdb6249303fe861f1ccba9a");
    expect(k.pubkeyHex).toBe("17162c921dc4d2518f9a101db33695df1afb56ab82f5ff3e5da6eec3ca5cd917");
    expect(k.nsec).toBe("nsec10allq0gjx7fddtzef0ax00mdps9t2kmtrldkyjfs8l5xruwvh2dq0lhhkp");
    expect(k.npub).toBe("npub1zutzeysacnf9rru6zqwmxd54mud0k44tst6l70ja5mhv8jjumytsd2x7nu");
  });
  it("NIP-19 vector", () => {
    const k = nostrKeysFromSecret(fromHex("67dea2ed018072d675f5415ecfaed7d2597555e202d85b3d65ea4e58d2d92ffa"));
    expect(k.nsec).toBe("nsec1vl029mgpspedva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5");
    expect(decodeNip19("npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6").hex).toBe(
      "3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d",
    );
  });
  it("signs and verifies an event", () => {
    const k = nostrKeysFromSecret(fromHex("67dea2ed018072d675f5415ecfaed7d2597555e202d85b3d65ea4e58d2d92ffa"));
    const ev = signNostrEvent(k.secretHex, "gm", 1700000000);
    expect(verifyNostrEvent(ev)).toBe(true);
    expect(verifyNostrEvent({ ...ev, content: "gn" })).toBe(false);
  });
});
