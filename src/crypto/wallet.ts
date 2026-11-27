import { secp256k1, schnorr } from "@noble/curves/secp256k1.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { base58check as mkBase58check, base64, bech32 } from "@scure/base";
import { HDKey } from "@scure/bip32";
import { entropyToMnemonic, generateMnemonic, mnemonicToEntropy, mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

/*
 * Bitcoin wallet maths for the lab: BIP39 seed words, BIP32 key derivation, BIP84 native SegWit (P2WPKH)
 * addresses, WIF private keys and BIP-137 "Bitcoin Signed Message" signatures. Plus Nostr keys (NIP-06/NIP-19)
 * for lesson 11. Everything is real and matches other wallets (Sparrow, Electrum, Bitcoin Core descriptors);
 * the lab just never talks to a network. No UI and no OS calls in here.
 */

export { wordlist };
const b58c = mkBase58check(sha256);

export const hash160 = (data: Uint8Array) => ripemd160(sha256(data));
export const sha256d = (data: Uint8Array) => sha256(sha256(data));
export const toHex = bytesToHex;
export const fromHex = hexToBytes;

/* ---------------- BIP39 ---------------- */

export const newMnemonic = (words: 12 | 24 = 12) => generateMnemonic(wordlist, words === 12 ? 128 : 256);

/** Lower-case, single spaces. */
export const normaliseMnemonic = (m: string) => m.trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");

export const isValidMnemonic = (m: string) => validateMnemonic(normaliseMnemonic(m), wordlist);

export const isWord = (w: string) => wordlist.includes(w.trim().toLowerCase());

/** Why a phrase is not valid, in plain English, or undefined if it is. */
export function mnemonicProblem(m: string): string | undefined {
  const words = normaliseMnemonic(m).split(" ").filter(Boolean);
  if (words.length !== 12 && words.length !== 24) return `A seed has 12 or 24 words; this has ${words.length}.`;
  const unknown = words.map((w, i) => [w, i] as const).filter(([w]) => !wordlist.includes(w));
  if (unknown.length)
    return `Not in the word list: ${unknown.map(([w, i]) => `#${i + 1} "${w}"`).join(", ")}.`;
  if (!validateMnemonic(words.join(" "), wordlist))
    return "All words are real, but the checksum does not match. Probably a word is wrong or two are swapped.";
  return undefined;
}

export const entropyHexToMnemonic = (hex: string) => entropyToMnemonic(hexToBytes(hex), wordlist);

/** Each word is just an 11-bit number (0-2047). The last word also carries a checksum. */
export function mnemonicBreakdown(m: string) {
  const words = normaliseMnemonic(m).split(" ");
  const entropy = mnemonicToEntropy(words.join(" "), wordlist);
  return {
    entropyHex: bytesToHex(entropy),
    entropyBits: entropy.length * 8,
    checksumBits: (entropy.length * 8) / 32,
    words: words.map((w) => {
      const index = wordlist.indexOf(w);
      return { word: w, index, bits: index.toString(2).padStart(11, "0") };
    }),
  };
}

/** BIP39 seed (64 bytes, PBKDF2-HMAC-SHA512, 2048 rounds). */
export const seedFromMnemonic = (m: string, passphrase = "") => mnemonicToSeedSync(normaliseMnemonic(m), passphrase);

/* ---------------- Addresses and keys ---------------- */

/** Native SegWit v0 address for a compressed public key (bc1q...). */
export function p2wpkhAddress(pubkey: Uint8Array, hrp: "bc" | "tb" = "bc"): string {
  const words = bech32.toWords(hash160(pubkey));
  return bech32.encode(hrp, [0, ...words]);
}

/** Legacy P2PKH address (1...). Only used to verify old-style signed messages. */
export const p2pkhAddress = (pubkey: Uint8Array) => b58c.encode(concatBytes(Uint8Array.of(0x00), hash160(pubkey)));

/** Wallet Import Format for a mainnet compressed private key (K... / L...). */
export const toWif = (priv: Uint8Array) => b58c.encode(concatBytes(Uint8Array.of(0x80), priv, Uint8Array.of(0x01)));

export function fromWif(wif: string): Uint8Array {
  const raw = b58c.decode(wif);
  if (raw[0] !== 0x80) throw new Error("not a mainnet WIF");
  return raw.slice(1, 33);
}

export const fingerprintHex = (fp: number) => fp.toString(16).padStart(8, "0");

export const ACCOUNT_PATH = "m/84'/0'/0'";
export const receivePath = (i: number) => `${ACCOUNT_PATH}/0/${i}`;

export interface DerivedAddress {
  index: number;
  path: string;
  address: string;
  publicKeyHex: string;
  privateKeyHex: string;
  wif: string;
}

export interface WalletKeys {
  mnemonic: string;
  seedHex: string;
  /** Master key fingerprint, 8 hex chars, as shown by Sparrow / in descriptors. */
  fingerprint: string;
  masterXprv: string;
  accountXpub: string;
  addresses: DerivedAddress[];
}

export function deriveWallet(mnemonic: string, count = 5, passphrase = ""): WalletKeys {
  const m = normaliseMnemonic(mnemonic);
  if (!isValidMnemonic(m)) throw new Error(mnemonicProblem(m) ?? "invalid seed words");
  const seed = seedFromMnemonic(m, passphrase);
  const root = HDKey.fromMasterSeed(seed);
  const account = root.derive(ACCOUNT_PATH);
  const addresses: DerivedAddress[] = [];
  for (let i = 0; i < count; i++) {
    const k = account.deriveChild(0).deriveChild(i);
    addresses.push({
      index: i,
      path: receivePath(i),
      address: p2wpkhAddress(k.publicKey!),
      publicKeyHex: bytesToHex(k.publicKey!),
      privateKeyHex: bytesToHex(k.privateKey!),
      wif: toWif(k.privateKey!),
    });
  }
  return {
    mnemonic: m,
    seedHex: bytesToHex(seed),
    fingerprint: fingerprintHex(root.fingerprint),
    masterXprv: root.privateExtendedKey,
    accountXpub: account.publicExtendedKey,
    addresses,
  };
}

/* ---------------- BIP-137 signed messages ---------------- */

const MAGIC = "Bitcoin Signed Message:\n";

function varint(n: number): Uint8Array {
  if (n < 0xfd) return Uint8Array.of(n);
  if (n <= 0xffff) return Uint8Array.of(0xfd, n & 0xff, n >> 8);
  return Uint8Array.of(0xfe, n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff);
}

/** The digest that gets signed: sha256d(varint || "Bitcoin Signed Message:\n" || varint || message). */
export function messageHash(message: string): Uint8Array {
  const magic = utf8ToBytes(MAGIC);
  const msg = utf8ToBytes(message);
  return sha256d(concatBytes(varint(magic.length), magic, varint(msg.length), msg));
}

/**
 * Sign like Electrum/Sparrow/Trezor (BIP-137): 65-byte compact recoverable ECDSA signature, base64.
 * Header byte 39-42 marks a native SegWit (P2WPKH) address.
 */
export function signMessage(message: string, privateKey: Uint8Array): string {
  const rec = secp256k1.sign(messageHash(message), privateKey, { prehash: false, format: "recovered" });
  const recid = rec[0];
  const out = concatBytes(Uint8Array.of(39 + recid), rec.subarray(1));
  return base64.encode(out);
}

export interface VerifyResult {
  ok: boolean;
  reason?: string;
  /** The public key recovered from the signature (hex), if any. */
  recoveredPubkey?: string;
  recoveredAddress?: string;
}

export function verifyMessage(address: string, message: string, signatureB64: string): VerifyResult {
  let sig: Uint8Array;
  try {
    sig = base64.decode(signatureB64.trim());
  } catch {
    return { ok: false, reason: "The signature is not valid base64." };
  }
  if (sig.length !== 65) return { ok: false, reason: "A signed-message signature is 65 bytes long." };
  const header = sig[0];
  if (header < 27 || header > 42) return { ok: false, reason: "Unknown signature header byte." };
  const recid = (header - 27) & 3;
  const compressed = header >= 31;
  let pub: Uint8Array;
  try {
    const recovered = concatBytes(Uint8Array.of(recid), sig.subarray(1));
    pub = secp256k1.recoverPublicKey(recovered, messageHash(message), { prehash: false });
    if (!compressed) pub = secp256k1.Point.fromBytes(pub).toBytes(false);
  } catch {
    return { ok: false, reason: "No public key can be recovered from this signature." };
  }
  const a = address.trim();
  let derived: string;
  if (/^(bc1q|tb1q)/i.test(a)) derived = p2wpkhAddress(pub, a.toLowerCase().startsWith("tb") ? "tb" : "bc");
  else if (a.startsWith("1")) derived = p2pkhAddress(pub);
  else return { ok: false, reason: "Only bc1q… and 1… addresses are supported here." };
  const ok = derived.toLowerCase() === a.toLowerCase();
  return {
    ok,
    reason: ok ? undefined : "The signature belongs to a different key than this address (or the message was changed).",
    recoveredPubkey: bytesToHex(pub),
    recoveredAddress: derived,
  };
}

/* ---------------- Nostr (lesson 11) ---------------- */

export const NOSTR_PATH = "m/44'/1237'/0'/0/0";

export interface NostrKeys {
  secretHex: string;
  pubkeyHex: string; // 32-byte x-only (BIP-340)
  nsec: string;
  npub: string;
}

const encode = (hrp: "npub" | "nsec", bytes: Uint8Array) => bech32.encode(hrp, bech32.toWords(bytes), 1000);

export function nostrKeysFromSecret(secret: Uint8Array): NostrKeys {
  const pub = schnorr.getPublicKey(secret);
  return { secretHex: bytesToHex(secret), pubkeyHex: bytesToHex(pub), nsec: encode("nsec", secret), npub: encode("npub", pub) };
}

export const newNostrKeys = () => nostrKeysFromSecret(secp256k1.utils.randomSecretKey());

/** NIP-06: Nostr key from BIP39 seed words, path m/44'/1237'/0'/0/0. */
export function nostrKeysFromMnemonic(mnemonic: string, passphrase = ""): NostrKeys {
  const root = HDKey.fromMasterSeed(seedFromMnemonic(mnemonic, passphrase));
  return nostrKeysFromSecret(root.derive(NOSTR_PATH).privateKey!);
}

/** Decode npub/nsec back to hex. */
export function decodeNip19(s: string): { type: "npub" | "nsec"; hex: string } {
  const { prefix, words } = bech32.decode(s as `${string}1${string}`, 1000);
  if (prefix !== "npub" && prefix !== "nsec") throw new Error(`unsupported prefix ${prefix}`);
  return { type: prefix, hex: bytesToHex(bech32.fromWords(words)) };
}

export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

/** NIP-01 event id + BIP-340 Schnorr signature. */
export function signNostrEvent(
  secretHex: string,
  content: string,
  createdAt = Math.floor(Date.now() / 1000),
  kind = 1,
  tags: string[][] = [],
): NostrEvent {
  const secret = hexToBytes(secretHex);
  const pubkey = bytesToHex(schnorr.getPublicKey(secret));
  const serialised = JSON.stringify([0, pubkey, createdAt, kind, tags, content]);
  const id = sha256(utf8ToBytes(serialised));
  const sig = schnorr.sign(id, secret);
  return { id: bytesToHex(id), pubkey, created_at: createdAt, kind, tags, content, sig: bytesToHex(sig) };
}

export function verifyNostrEvent(ev: NostrEvent): boolean {
  const serialised = JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]);
  const id = bytesToHex(sha256(utf8ToBytes(serialised)));
  if (id !== ev.id) return false;
  try {
    return schnorr.verify(hexToBytes(ev.sig), hexToBytes(ev.id), hexToBytes(ev.pubkey));
  } catch {
    return false;
  }
}
