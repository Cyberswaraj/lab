import { formatFingerprint, pgp, useKeyring, type StoredKey } from "../../crypto/pgp";
import { os } from "../../os/api";
import type { Profile } from "../../os/types";
import { sameAddress, type StoredMail } from "./store";

/* PGP glue for the Mail app. Everything goes through src/crypto/pgp.ts. */

const emailOf = (k: StoredKey) => /<([^>]+)>/.exec(k.userId)?.[1] ?? k.userId;
const newestFirst = (a: StoredKey, b: StoredKey) => b.created - a.created;

export const shortFp = (fp: string) => formatFingerprint(fp.slice(-16));

/** My own key pair (has a secret key). */
export function myKey(user: Profile, rings = useKeyring.getState().rings): StoredKey | undefined {
  return (rings[user.id] ?? []).filter((k) => k.privateArmored && sameAddress(emailOf(k), user.email)).sort(newestFirst)[0]
    ?? (rings[user.id] ?? []).filter((k) => k.privateArmored).sort(newestFirst)[0];
}

/** A public key for an address in my keyring. */
export function keyInRing(user: Profile, address: string, rings = useKeyring.getState().rings): StoredKey | undefined {
  return (rings[user.id] ?? []).filter((k) => sameAddress(emailOf(k), address)).sort(newestFirst)[0];
}

export function keyOnServer(address: string, server = useKeyring.getState().keyserver): StoredKey | undefined {
  return Object.values(server).filter((k) => sameAddress(emailOf(k), address)).sort(newestFirst)[0];
}

export const isPublished = (k: StoredKey, server = useKeyring.getState().keyserver) => !!server[k.fingerprint];

export async function createMyKey(user: Profile): Promise<StoredKey> {
  const key = await pgp.generate(user.name, user.email, user.id);
  pgp.publish(key);
  os.emit({ type: "custom", name: "mail:key-created", data: { fingerprint: key.fingerprint, profile: user.id } });
  os.emit({ type: "custom", name: "mail:key-published", data: { fingerprint: key.fingerprint, profile: user.id } });
  return key;
}

export function publishMyKey(user: Profile, key: StoredKey) {
  pgp.publish(key);
  os.emit({ type: "custom", name: "mail:key-published", data: { fingerprint: key.fingerprint, profile: user.id } });
}

/** Copy a public key from keys.swaraj into my keyring. */
export async function fetchFromServer(user: Profile, key: StoredKey): Promise<StoredKey> {
  const [imported] = await pgp.importArmored(key.publicArmored, user.id);
  os.emit({ type: "custom", name: "mail:key-fetched", data: { fingerprint: key.fingerprint, userId: key.userId } });
  return imported;
}

export async function encryptBody(text: string, recipients: StoredKey[], signWith?: StoredKey): Promise<string> {
  return (await pgp.encryptTo(new TextEncoder().encode(text), recipients, { armor: true, signWith })) as string;
}

export const clearsignBody = (text: string, key: StoredKey) => pgp.clearsign(text, key);

export type SigState =
  | { state: "none" }
  | { state: "good"; signer: string }
  | { state: "bad"; signer?: string }
  | { state: "unknown"; keyId: string };

export interface Opened {
  text: string;
  sig: SigState;
}

/** Decrypt and/or verify a stored mail as `user`. Throws a readable Error if decryption fails. */
export async function openMail(m: StoredMail, user: Profile): Promise<Opened> {
  if (m.kind === "encrypted") {
    const r = await pgp.decrypt(new TextEncoder().encode(m.body), { profile: user.id });
    const text = new TextDecoder().decode(r.data);
    let sig: SigState = { state: "none" };
    if (r.signer !== undefined) {
      const unknown = /^unknown key (\w+)/.exec(r.signer);
      sig = unknown ? { state: "unknown", keyId: unknown[1] } : r.signatureOk ? { state: "good", signer: r.signer } : { state: "bad", signer: r.signer };
    }
    return { text, sig };
  }
  if (m.kind === "signed") {
    const r = await pgp.verifyClearsigned(m.body, user.id);
    const sig: SigState =
      r.reason === "No public key" ? { state: "unknown", keyId: r.keyId } : r.ok ? { state: "good", signer: r.signer! } : { state: "bad", signer: r.signer };
    return { text: r.text, sig };
  }
  return { text: m.body, sig: { state: "none" } };
}

/** Key ids an encrypted message is addressed to, with names where we know them. */
export async function recipientsOf(m: StoredMail, user: Profile): Promise<string[]> {
  const { keyIds } = await pgp.inspect(new TextEncoder().encode(m.body));
  const all = [...(useKeyring.getState().rings[user.id] ?? []), ...Object.values(useKeyring.getState().keyserver)];
  return keyIds.map((id) => {
    // The message names the encryption *subkey*; match it by looking for a key whose armored form we hold.
    const k = all.find((x) => x.fingerprint.endsWith(id));
    return k ? `${k.userId} (${formatFingerprint(id)})` : formatFingerprint(id);
  });
}

export const keyForKeyId = (keyId: string) =>
  Object.values(useKeyring.getState().keyserver).find((k) => k.fingerprint.endsWith(keyId.toUpperCase()));
