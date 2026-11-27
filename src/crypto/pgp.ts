import * as openpgp from "openpgp";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bus } from "../os/bus";
import { idbStorage } from "../os/persist";
import { useSystem } from "../os/store";
import type { ProfileId } from "../os/types";

/*
 * Real OpenPGP (openpgp.js), with one keyring per lab profile and a shared mock key server (keys.lab).
 * Output is compatible with GnuPG: keys are ECC curve25519, messages SEIPDv1 (no AEAD).
 * Used by the terminal's `gpg`, the Mail app and the key server site. Nothing here touches the network.
 */

export interface StoredKey {
  fingerprint: string; // upper-case hex, 40 chars
  keyId: string; // last 16 hex chars
  userId: string; // "Alice <alice@swaraj.lab>"
  created: number;
  publicArmored: string;
  privateArmored?: string; // present only for our own keys
}

interface KeyringState {
  rings: Partial<Record<ProfileId, StoredKey[]>>;
  /** Public keys published to the mock key server (keys.lab), by fingerprint. */
  keyserver: Record<string, StoredKey>;
  put(profile: ProfileId, key: StoredKey): void;
  remove(profile: ProfileId, fingerprint: string): void;
  publish(key: StoredKey): void;
}

export const useKeyring = create<KeyringState>()(
  persist(
    (set) => ({
      rings: {},
      keyserver: {},
      put: (profile, key) =>
        set((s) => {
          const ring = (s.rings[profile] ?? []).filter((k) => k.fingerprint !== key.fingerprint);
          const old = (s.rings[profile] ?? []).find((k) => k.fingerprint === key.fingerprint);
          return { rings: { ...s.rings, [profile]: [...ring, { ...key, privateArmored: key.privateArmored ?? old?.privateArmored }] } };
        }),
      remove: (profile, fingerprint) =>
        set((s) => ({ rings: { ...s.rings, [profile]: (s.rings[profile] ?? []).filter((k) => k.fingerprint !== fingerprint) } })),
      publish: (key) => set((s) => ({ keyserver: { ...s.keyserver, [key.fingerprint]: { ...key, privateArmored: undefined } } })),
    }),
    { name: "lab:keyring", storage: idbStorage(), version: 1 },
  ),
);

const current = (): ProfileId => useSystem.getState().profile;
const ring = (p: ProfileId) => useKeyring.getState().rings[p] ?? [];

async function toStored(key: openpgp.Key): Promise<StoredKey> {
  const fp = key.getFingerprint().toUpperCase();
  return {
    fingerprint: fp,
    keyId: fp.slice(-16),
    userId: key.getUserIDs()[0] ?? "(no user id)",
    created: key.getCreationTime().getTime(),
    publicArmored: key.toPublic().armor(),
    privateArmored: key.isPrivate() ? key.armor() : undefined,
  };
}

export const isArmored = (data: Uint8Array) =>
  new TextDecoder().decode(data.slice(0, 64)).includes("-----BEGIN PGP");

/** Group a fingerprint in blocks of 4 like gpg does. */
export const formatFingerprint = (fp: string) => fp.match(/.{1,4}/g)!.join(" ");

export const pgp = {
  /** Keys in a profile's keyring (default: current profile). */
  list(profile: ProfileId = current()): StoredKey[] {
    return ring(profile);
  },

  /** Find keys by email, name, fingerprint or key id (suffix match), like gpg's -r / --export arguments. */
  find(query: string, profile: ProfileId = current(), opts: { secret?: boolean } = {}): StoredKey[] {
    const q = query.replace(/^0x/i, "").replace(/\s/g, "").toLowerCase();
    return ring(profile).filter(
      (k) =>
        (!opts.secret || k.privateArmored) &&
        (k.userId.toLowerCase().includes(query.toLowerCase()) || (q.length >= 8 && k.fingerprint.toLowerCase().endsWith(q))),
    );
  },

  async generate(name: string, email: string, profile: ProfileId = current()): Promise<StoredKey> {
    const { privateKey } = await openpgp.generateKey({
      type: "ecc",
      curve: "curve25519Legacy",
      userIDs: [{ name, email }],
      format: "object",
    });
    const stored = await toStored(privateKey);
    useKeyring.getState().put(profile, stored);
    bus.emit({ type: "gpg:keygen", fingerprint: stored.fingerprint, userId: stored.userId });
    return stored;
  },

  /** Import every key in an armored block (public or private). */
  async importArmored(armored: string, profile: ProfileId = current()): Promise<StoredKey[]> {
    const keys = await openpgp.readKeys({ armoredKeys: armored });
    const out: StoredKey[] = [];
    for (const k of keys) {
      const stored = await toStored(k);
      useKeyring.getState().put(profile, stored);
      bus.emit({ type: "gpg:imported", fingerprint: stored.fingerprint, userId: stored.userId });
      out.push(stored);
    }
    return out;
  },

  exportKey(key: StoredKey, secret = false): string {
    if (secret && !key.privateArmored) throw new Error("no secret key");
    bus.emit({ type: "gpg:exported", fingerprint: key.fingerprint, secret });
    return secret ? key.privateArmored! : key.publicArmored;
  },

  publish(key: StoredKey) {
    useKeyring.getState().publish(key);
  },

  keyserver(): StoredKey[] {
    return Object.values(useKeyring.getState().keyserver);
  },

  async encryptSymmetric(data: Uint8Array, passphrase: string, armor = false): Promise<Uint8Array | string> {
    const message = await openpgp.createMessage({ binary: data });
    const out = armor
      ? await openpgp.encrypt({ message, passwords: [passphrase], format: "armored" })
      : await openpgp.encrypt({ message, passwords: [passphrase], format: "binary" });
    bus.emit({ type: "gpg:encrypted", mode: "symmetric" });
    return out as Uint8Array | string;
  },

  /** Encrypt to one or more public keys; optionally sign with the profile's own secret key. */
  async encryptTo(
    data: Uint8Array,
    recipients: StoredKey[],
    opts: { armor?: boolean; signWith?: StoredKey } = {},
  ): Promise<Uint8Array | string> {
    const message = await openpgp.createMessage({ binary: data });
    const encryptionKeys = await Promise.all(recipients.map((r) => openpgp.readKey({ armoredKey: r.publicArmored })));
    const signingKeys = opts.signWith?.privateArmored
      ? await openpgp.readPrivateKey({ armoredKey: opts.signWith.privateArmored })
      : undefined;
    const base = { message, encryptionKeys, signingKeys };
    const out = opts.armor
      ? await openpgp.encrypt({ ...base, format: "armored" })
      : await openpgp.encrypt({ ...base, format: "binary" });
    bus.emit({ type: "gpg:encrypted", mode: "public", recipients: recipients.map((r) => r.userId) });
    return out as Uint8Array | string;
  },

  /** Is this an encrypted message, and is it password- or key-encrypted? */
  async inspect(data: Uint8Array): Promise<{ kind: "symmetric" | "public" | "signed" | "unknown"; keyIds: string[] }> {
    try {
      const message = isArmored(data)
        ? await openpgp.readMessage({ armoredMessage: new TextDecoder().decode(data) })
        : await openpgp.readMessage({ binaryMessage: data });
      const keyIds = message.getEncryptionKeyIDs().map((k) => k.toHex().toUpperCase());
      if (keyIds.length) return { kind: "public", keyIds };
      if (message.packets.findPacket(openpgp.SymEncryptedSessionKeyPacket.tag)) return { kind: "symmetric", keyIds };
      return { kind: "signed", keyIds };
    } catch {
      return { kind: "unknown", keyIds: [] };
    }
  },

  /**
   * Decrypt with a passphrase (symmetric) or with the profile's secret keys (public-key).
   * Throws a readable Error when no key fits or the passphrase is wrong.
   */
  async decrypt(
    data: Uint8Array,
    opts: { passphrase?: string; profile?: ProfileId } = {},
  ): Promise<{ data: Uint8Array; mode: "symmetric" | "public"; signer?: string; signatureOk?: boolean }> {
    const profile = opts.profile ?? current();
    const message = isArmored(data)
      ? await openpgp.readMessage({ armoredMessage: new TextDecoder().decode(data) })
      : await openpgp.readMessage({ binaryMessage: data });
    const mode = message.getEncryptionKeyIDs().length ? "public" : "symmetric";
    try {
      const own = ring(profile).filter((k) => k.privateArmored);
      const decryptionKeys = await Promise.all(own.map((k) => openpgp.readPrivateKey({ armoredKey: k.privateArmored! })));
      const verificationKeys = await Promise.all(ring(profile).map((k) => openpgp.readKey({ armoredKey: k.publicArmored })));
      const result = await openpgp.decrypt({
        message,
        format: "binary",
        ...(mode === "symmetric" ? { passwords: [opts.passphrase ?? ""] } : { decryptionKeys }),
        verificationKeys,
      });
      let signer: string | undefined;
      let signatureOk: boolean | undefined;
      if (result.signatures.length) {
        const sig = result.signatures[0];
        const kid = sig.keyID.toHex().toUpperCase();
        signer = ring(profile).find((k) => k.fingerprint.endsWith(kid))?.userId ?? `unknown key ${kid}`;
        signatureOk = await sig.verified.then(() => true).catch(() => false);
      }
      bus.emit({ type: "gpg:decrypted", mode, ok: true });
      return { data: result.data as Uint8Array, mode, signer, signatureOk };
    } catch (e) {
      bus.emit({ type: "gpg:decrypted", mode, ok: false });
      const msg = String((e as Error).message ?? e);
      if (mode === "symmetric") throw new Error("decryption failed: bad passphrase");
      if (/no decryption key|Session key decryption failed|Error decrypting/i.test(msg))
        throw new Error("decryption failed: no secret key");
      throw new Error(`decryption failed: ${msg}`);
    }
  },

  async signDetached(data: Uint8Array, key: StoredKey, armor = true): Promise<Uint8Array | string> {
    const signingKeys = await openpgp.readPrivateKey({ armoredKey: key.privateArmored! });
    const message = await openpgp.createMessage({ binary: data });
    const out = armor
      ? await openpgp.sign({ message, signingKeys, detached: true, format: "armored" })
      : await openpgp.sign({ message, signingKeys, detached: true, format: "binary" });
    bus.emit({ type: "gpg:signed", detached: true });
    return out as Uint8Array | string;
  },

  async clearsign(text: string, key: StoredKey): Promise<string> {
    const signingKeys = await openpgp.readPrivateKey({ armoredKey: key.privateArmored! });
    const message = await openpgp.createCleartextMessage({ text });
    const out = await openpgp.sign({ message, signingKeys, format: "armored" });
    bus.emit({ type: "gpg:signed", detached: false });
    return out;
  },

  /** Verify a detached signature (armored or binary) over data with the keys in the profile's keyring. */
  async verifyDetached(
    data: Uint8Array,
    signature: Uint8Array,
    profile: ProfileId = current(),
  ): Promise<{ ok: boolean; signer?: string; keyId: string; reason?: string }> {
    const sig = isArmored(signature)
      ? await openpgp.readSignature({ armoredSignature: new TextDecoder().decode(signature) })
      : await openpgp.readSignature({ binarySignature: signature });
    const keyId = sig.getSigningKeyIDs()[0]?.toHex().toUpperCase() ?? "";
    const signerKey = ring(profile).find((k) => k.fingerprint.endsWith(keyId));
    if (!signerKey) {
      bus.emit({ type: "gpg:verified", ok: false });
      return { ok: false, keyId, reason: "No public key" };
    }
    const verificationKeys = await openpgp.readKey({ armoredKey: signerKey.publicArmored });
    const message = await openpgp.createMessage({ binary: data });
    const result = await openpgp.verify({ message, signature: sig, verificationKeys });
    const ok = await result.signatures[0].verified.then(() => true).catch(() => false);
    bus.emit({ type: "gpg:verified", ok, signer: signerKey.userId });
    return { ok, signer: signerKey.userId, keyId, reason: ok ? undefined : "BAD signature" };
  },

  /** Verify a clearsigned text. Returns the signed text too. */
  async verifyClearsigned(armored: string, profile: ProfileId = current()) {
    const message = await openpgp.readCleartextMessage({ cleartextMessage: armored });
    const keyId = message.getSigningKeyIDs()[0]?.toHex().toUpperCase() ?? "";
    const signerKey = ring(profile).find((k) => k.fingerprint.endsWith(keyId));
    if (!signerKey) return { ok: false, keyId, text: message.getText(), reason: "No public key" };
    const verificationKeys = await openpgp.readKey({ armoredKey: signerKey.publicArmored });
    const result = await openpgp.verify({ message, verificationKeys });
    const ok = await result.signatures[0].verified.then(() => true).catch(() => false);
    bus.emit({ type: "gpg:verified", ok, signer: signerKey.userId });
    return { ok, keyId, signer: signerKey.userId, text: message.getText(), reason: ok ? undefined : "BAD signature" };
  },
};
