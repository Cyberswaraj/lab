import * as openpgp from "openpgp";
import { pgp, isArmored, useKeyring, type StoredKey } from "../crypto/pgp";
import { os } from "../os/api";
import type { CommandIO, CommandManifest, Path } from "../os/types";
import { ext, info, isText, printBytes, stdinBytes } from "./lib/io";

/*
 * A subset of GnuPG 2.4 on top of src/crypto/pgp.ts (real OpenPGP, keyring per lab user).
 * Output imitates real gpg closely so what attendees learn here works on their own machines.
 * "gpg: ..." status lines go to the screen only (like gpg's stderr); data goes to stdout / files.
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

type Cmd =
  | "symmetric" | "encrypt" | "decrypt" | "sign" | "detach" | "clearsign" | "verify"
  | "list" | "listsecret" | "fingerprint" | "export" | "exportsecret" | "import"
  | "fullgen" | "gen" | "quickgen" | "delete" | "deletesecret" | "version" | "help";

const LONG: Record<string, Cmd> = {
  "--symmetric": "symmetric", "--encrypt": "encrypt", "--decrypt": "decrypt", "--sign": "sign",
  "--detach-sign": "detach", "--clearsign": "clearsign", "--clear-sign": "clearsign", "--verify": "verify",
  "--list-keys": "list", "--list-public-keys": "list", "--list-secret-keys": "listsecret", "--fingerprint": "fingerprint",
  "--export": "export", "--export-secret-keys": "exportsecret", "--import": "import",
  "--full-generate-key": "fullgen", "--full-gen-key": "fullgen", "--gen-key": "gen", "--generate-key": "gen",
  "--quick-gen-key": "quickgen", "--quick-generate-key": "quickgen",
  "--delete-keys": "delete", "--delete-key": "delete", "--delete-secret-keys": "deletesecret",
  "--delete-secret-and-public-key": "deletesecret", "--version": "version", "--help": "help",
};
const SHORT: Record<string, Cmd> = { c: "symmetric", e: "encrypt", d: "decrypt", s: "sign", b: "detach", k: "list", K: "listsecret", h: "help" };
const IGNORED = new Set(["--batch", "--no-tty", "--quiet", "--verbose", "--no-verbose", "--with-fingerprint", "--keyid-format", "--always-trust"]);
const WITH_VALUE = new Set(["--recipient", "--output", "--local-user", "--passphrase", "--default-key", "--trust-model", "--pinentry-mode", "--cipher-algo", "--homedir", "--keyid-format"]);

interface Opts {
  cmds: Cmd[];
  armor: boolean;
  recipients: string[];
  output?: string;
  localUser?: string;
  passphrase?: string;
  yes: boolean;
  trustAll: boolean;
  operands: string[];
}

class GpgError extends Error {
  constructor(message: string, public code = 2) {
    super(message);
  }
}

export function parseArgs(args: string[]): Opts {
  const o: Opts = { cmds: [], armor: false, recipients: [], yes: false, trustAll: false, operands: [] };
  const value = (name: string, v: string) => {
    if (name === "--recipient") o.recipients.push(v);
    else if (name === "--output") o.output = v;
    else if (name === "--local-user" || name === "--default-key") o.localUser = v;
    else if (name === "--passphrase") o.passphrase = v;
    else if (name === "--trust-model") o.trustAll = v === "always";
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      o.operands.push(...args.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      const [name, inline] = a.includes("=") ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a, undefined];
      if (LONG[name]) o.cmds.push(LONG[name]);
      else if (name === "--armor") o.armor = true;
      else if (name === "--yes") o.yes = true;
      else if (name === "--always-trust") o.trustAll = true;
      else if (WITH_VALUE.has(name)) {
        const v = inline ?? args[++i];
        if (v === undefined) throw new GpgError(`missing argument for option "${name}"`);
        value(name, v);
      } else if (IGNORED.has(name)) continue;
      else throw new GpgError(`invalid option "${a}"`);
    } else if (a.startsWith("-") && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        const c = a[j];
        if (SHORT[c]) o.cmds.push(SHORT[c]);
        else if (c === "a") o.armor = true;
        else if (c === "v" || c === "q") continue;
        else if (c === "r" || c === "o" || c === "u") {
          const v = j + 1 < a.length ? a.slice(j + 1) : args[++i];
          if (v === undefined) throw new GpgError(`missing argument for option "-${c}"`);
          value(c === "r" ? "--recipient" : c === "o" ? "--output" : "--local-user", v);
          break;
        } else throw new GpgError(`invalid option "-${c}"`);
      }
    } else o.operands.push(a);
  }
  return o;
}

/* ------------------------------------------------------------------ */
/* Key descriptions (algorithm names, subkeys) like gpg prints them    */
/* ------------------------------------------------------------------ */

interface SubDesc { algo: string; keyId: string; fingerprint: string; created: Date; usage: string; expires?: Date }
interface KeyDesc extends SubDesc { stored: StoredKey; userIds: string[]; subs: SubDesc[] }

function algoName(i: { algorithm: string; bits?: number; curve?: string }): string {
  const a = i.algorithm;
  if (a === "eddsaLegacy" || a === "ed25519") return "ed25519";
  if (a === "ed448") return "ed448";
  if (a === "x25519") return "cv25519";
  if (a === "x448") return "cv448";
  if (a === "ecdh" || a === "ecdsa") return /25519/i.test(i.curve ?? "") ? "cv25519" : (i.curve ?? "ecc").toLowerCase();
  if (a.startsWith("rsa")) return `rsa${i.bits ?? ""}`;
  if (a === "dsa") return `dsa${i.bits ?? ""}`;
  if (a === "elgamal") return `elg${i.bits ?? ""}`;
  return a;
}
const encrypts = (a: string) => /^(ecdh|x25519|x448|elgamal|rsaEncrypt)$/.test(a) || a === "rsaEncryptSign";

const descCache = new Map<string, KeyDesc>();
async function describe(k: StoredKey): Promise<KeyDesc> {
  const cacheKey = k.fingerprint + k.publicArmored.length;
  const hit = descCache.get(cacheKey);
  if (hit) return { ...hit, stored: k };
  const key = await openpgp.readKey({ armoredKey: k.publicArmored });
  const exp = await key.getExpirationTime().catch(() => null);
  const subs: SubDesc[] = [];
  for (const s of key.getSubkeys()) {
    const info = s.getAlgorithmInfo() as { algorithm: string; bits?: number; curve?: string };
    const sexp = await s.getExpirationTime().catch(() => null);
    subs.push({
      algo: algoName(info),
      keyId: s.getKeyID().toHex().toUpperCase(),
      fingerprint: s.getFingerprint().toUpperCase(),
      created: s.getCreationTime(),
      usage: encrypts(info.algorithm) ? "E" : "S",
      expires: sexp instanceof Date ? sexp : undefined,
    });
  }
  const pinfo = key.getAlgorithmInfo() as { algorithm: string; bits?: number; curve?: string };
  const d: KeyDesc = {
    stored: k,
    algo: algoName(pinfo),
    keyId: k.keyId,
    fingerprint: k.fingerprint,
    created: key.getCreationTime(),
    usage: pinfo.algorithm.startsWith("rsa") && !subs.length ? "SCE" : "SC",
    expires: exp instanceof Date ? exp : undefined,
    userIds: key.getUserIDs(),
    subs,
  };
  descCache.set(cacheKey, d);
  return d;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const expTag = (d?: Date) => (d ? ` [expires: ${ymd(d)}]` : "");
const trust = (k: StoredKey) => (k.privateArmored ? "ultimate" : "unknown");
/** "AAAA BBBB CCCC DDDD EEEE  FFFF 0000 1111 2222 3333", like gpg's "Primary key fingerprint". */
export const spacedFingerprint = (fp: string) => {
  const g = fp.match(/.{1,4}/g) ?? [];
  return g.slice(0, 5).join(" ") + (g.length > 5 ? "  " + g.slice(5).join(" ") : "");
};

function sigDate(d: Date): string {
  const day = d.toLocaleDateString("en-GB", { weekday: "short" });
  const mon = d.toLocaleDateString("en-GB", { month: "short" });
  const time = d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
  const tz = d.toLocaleTimeString("en-US", { timeZoneName: "short" }).split(" ").pop();
  return `${day} ${String(d.getDate()).padStart(2, "0")} ${mon} ${d.getFullYear()} ${time} ${tz}`;
}

function formatKey(d: KeyDesc, secret: boolean, opts: { fingerprint?: boolean; showTrust?: boolean } = {}): string {
  const fp = opts.fingerprint ? spacedFingerprint(d.fingerprint) : d.fingerprint;
  let s = `${secret ? "sec" : "pub"}   ${d.algo} ${ymd(d.created)} [${d.usage}]${expTag(d.expires)}\n      ${fp}\n`;
  for (const uid of d.userIds)
    s += opts.showTrust === false ? `uid                      ${uid}\n` : `uid           [${trust(d.stored).padStart(8)}] ${uid}\n`;
  for (const sub of d.subs) s += `${secret ? "ssb" : "sub"}   ${sub.algo} ${ymd(sub.created)} [${sub.usage}]${expTag(sub.expires)}\n`;
  return s + "\n";
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const hint = (io: CommandIO, text: string) => info(io, `hint: ${text}`);
const say = (io: CommandIO, text: string) => info(io, `gpg: ${text}`);
const yes = (answer: string) => /^y(es)?$/i.test(answer.trim());

interface Input { data: Uint8Array; path?: Path; name: string }

function readInput(io: CommandIO, file: string | undefined, what: string): Input {
  if (file === undefined || file === "-") {
    const data = stdinBytes(io);
    if (data === undefined)
      throw new GpgError(`${what}: no input file given\nhint: give a file name, for example: gpg ${what === "verify" ? "--verify" : "-c"} notes.txt`);
    return { data, name: "-" };
  }
  const path = os.fs.resolve(file, io.cwd);
  const st = os.fs.stat(path);
  if (!st) throw new GpgError(`can't open '${file}': No such file or directory`);
  if (st.kind === "dir") throw new GpgError(`read error: '${file}': Is a directory`);
  return { data: os.fs.read(path), path, name: file };
}

/** Write to -o FILE, to the default file name, or to stdout. Asks before overwriting (unless --yes). */
async function writeOut(io: CommandIO, o: Opts, out: Uint8Array | string, defaultName?: string): Promise<Path | undefined> {
  const target = o.output ?? defaultName;
  if (!target || target === "-") {
    if (typeof out === "string") io.print(out);
    else printBytes(io, out);
    return undefined;
  }
  const path = os.fs.resolve(target, io.cwd);
  if (os.fs.exists(path) && !o.yes) {
    const a = await io.prompt(`File '${target}' exists. Overwrite? (y/N) `);
    if (!yes(a)) throw new GpgError(`'${target}' not overwritten (use --yes to overwrite without asking)`);
  }
  os.fs.write(path, out);
  return path;
}

function profileId(io: CommandIO) {
  return io.profile.id;
}

function signingKey(io: CommandIO, o: Opts): StoredKey {
  const keys = o.localUser ? pgp.find(o.localUser, profileId(io), { secret: true }) : pgp.list(profileId(io)).filter((k) => k.privateArmored);
  if (!keys.length) {
    if (o.localUser) throw new GpgError(`skipped "${o.localUser}": No secret key\ngpg: signing failed: No secret key`);
    throw new GpgError(`no default secret key: No secret key\ngpg: signing failed: No secret key\nhint: make your own key first: gpg --full-generate-key`);
  }
  return keys[0];
}

async function askPassphrase(io: CommandIO, o: Opts, twice: boolean): Promise<string> {
  if (o.passphrase !== undefined) return o.passphrase;
  for (let tries = 0; tries < 3; tries++) {
    const p = await io.prompt("Enter passphrase: ", { secret: true });
    if (!p) {
      info(io, "You have not entered a passphrase. Please type one (nothing is shown while you type).");
      continue;
    }
    if (!twice) return p;
    const r = await io.prompt("Repeat passphrase: ", { secret: true });
    if (r === p) return p;
    info(io, "Passphrases do not match. Please try again.");
  }
  throw new GpgError("error creating passphrase: Operation cancelled");
}

/** For a key ID from an encrypted message or a signature: the keyring key (primary or subkey) that matches. */
async function ownerOf(io: CommandIO, keyId: string): Promise<{ desc: KeyDesc; sub?: SubDesc } | undefined> {
  for (const k of pgp.list(profileId(io))) {
    const d = await describe(k);
    if (d.fingerprint.endsWith(keyId)) return { desc: d };
    const sub = d.subs.find((s) => s.keyId === keyId || s.fingerprint.endsWith(keyId));
    if (sub) return { desc: d, sub };
  }
  return undefined;
}

const SIG_ALGO: Record<number, string> = { 1: "RSA", 3: "RSA", 17: "DSA", 19: "ECDSA", 22: "EDDSA", 27: "EDDSA", 28: "EDDSA" };

interface SigMeta { created?: Date; algo: string; keyId: string; issuerFp?: string }
function sigMeta(packets: Iterable<unknown>): SigMeta {
  for (const p of packets as Iterable<{ constructor: { tag?: number }; created?: Date; publicKeyAlgorithm?: number; issuerKeyID?: { toHex(): string }; issuerFingerprint?: Uint8Array }>) {
    if (p.constructor.tag !== openpgp.enums.packet.signature) continue;
    return {
      created: p.created ?? undefined,
      algo: SIG_ALGO[p.publicKeyAlgorithm ?? 0] ?? "unknown",
      keyId: p.issuerKeyID?.toHex().toUpperCase() ?? "",
      issuerFp: p.issuerFingerprint ? Array.from(p.issuerFingerprint, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase() : undefined,
    };
  }
  return { algo: "unknown", keyId: "" };
}

async function clearSigMeta(text: string): Promise<SigMeta> {
  const block = /-----BEGIN PGP SIGNATURE-----[\s\S]*?-----END PGP SIGNATURE-----/.exec(text)?.[0];
  if (!block) return { algo: "unknown", keyId: "" };
  return sigMeta((await openpgp.readSignature({ armoredSignature: block })).packets);
}

/** gpg's verification report. Returns the exit code (0 good, 1 bad, 2 no key). */
async function reportSignature(io: CommandIO, meta: SigMeta, result: { ok: boolean; signer?: string; reason?: string }): Promise<number> {
  const owner = await ownerOf(io, meta.keyId);
  if (meta.created) say(io, `Signature made ${sigDate(meta.created)}`);
  say(io, `               using ${meta.algo} key ${owner?.desc.fingerprint ?? meta.issuerFp ?? meta.keyId}`);
  if (result.reason === "No public key" || !owner) {
    say(io, "Can't check signature: No public key");
    hint(io, "you need the signer's public key in your keyring first: gpg --import THEIR-KEY.asc");
    return 2;
  }
  const t = trust(owner.desc.stored);
  if (!result.ok) {
    say(io, `BAD signature from "${result.signer}" [${t}]`);
    hint(io, "the file was changed after it was signed, or the signature belongs to a different file.");
    return 1;
  }
  say(io, `Good signature from "${result.signer}" [${t}]`);
  if (t !== "ultimate") {
    say(io, "WARNING: This key is not certified with a trusted signature!");
    say(io, "         There is no indication that the signature belongs to the owner.");
    info(io, `Primary key fingerprint: ${spacedFingerprint(owner.desc.fingerprint)}`);
  }
  return 0;
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

const HEADER = `gpg (GnuPG) 2.4.4; Copyright (C) 2024 g10 Code GmbH
This is free software: you are free to change and redistribute it.
There is NO WARRANTY, to the extent permitted by law.
`;

const parseUid = (uid: string) => {
  const m = /^(.*?)\s*(?:\((.*)\))?\s*<([^>]*)>\s*$/.exec(uid);
  return m ? { name: m[1].trim(), comment: m[2]?.trim() ?? "", email: m[3].trim() } : { name: uid.trim(), comment: "", email: "" };
};
const makeUid = (n: string, c: string, e: string) => `${n}${c ? ` (${c})` : ""}${e ? ` <${e}>` : ""}`;
const validEmail = (e: string) => /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(e);

async function generate(io: CommandIO, name: string, email: string, comment: string, quick: boolean): Promise<number> {
  const uid = makeUid(name, comment, email);
  const profile = profileId(io);
  if (pgp.list(profile).some((k) => k.userId === uid && k.privateArmored)) {
    const a = await io.prompt(`A key for "${uid}" already exists\nCreate anyway? (y/N) `);
    if (!yes(a)) throw new GpgError("Key generation canceled.");
  }
  if (!quick) {
    info(io, "We need to generate a lot of random bytes. It is a good idea to perform\nsome other action (type on the keyboard, move the mouse, utilize the\ndisks) during the prime generation; this gives the random number\ngenerator a better chance to gain enough entropy.");
  }
  hint(io, "on a real computer gpg now asks for a passphrase to protect your private key. In this lab the key is kept in your browser without one.");
  const firstSecret = !pgp.list(profile).some((k) => k.privateArmored);
  const k = await pgp.generate(name, email, profile, { comment: comment || undefined });
  const home = os.fs.home(profile);
  if (firstSecret) say(io, `${home}/.gnupg/trustdb.gpg: trustdb created`);
  say(io, `directory '${home}/.gnupg/openpgp-revocs.d' created`);
  say(io, `revocation certificate stored as '${home}/.gnupg/openpgp-revocs.d/${k.fingerprint}.rev'`);
  io.println("public and secret key created and signed.\n");
  io.print(formatKey(await describe(k), false, { showTrust: false }));
  return 0;
}

async function askName(io: CommandIO): Promise<string> {
  for (;;) {
    const n = (await io.prompt("Real name: ")).trim();
    if (!n) info(io, "Please type your name (it becomes part of your key's user ID).");
    else if (/[<>()@]/.test(n)) info(io, "Invalid character in name\nThe characters '<', '>', '(', ')' and '@' may not be used.");
    else return n;
  }
}
async function askEmail(io: CommandIO): Promise<string> {
  for (;;) {
    const e = (await io.prompt("Email address: ")).trim();
    if (validEmail(e)) return e;
    info(io, `Not a valid email address. In the lab yours is ${io.profile.email}`);
  }
}

async function cmdGen(io: CommandIO, full: boolean): Promise<number> {
  info(io, HEADER);
  if (full) {
    for (;;) {
      info(io, "Please select what kind of key you want:\n   (1) RSA and RSA\n   (2) DSA and Elgamal\n   (3) DSA (sign only)\n   (4) RSA (sign only)\n   (9) ECC (sign and encrypt) *default*\n  (10) ECC (sign only)\n  (14) Existing key from card");
      const a = (await io.prompt("Your selection? ")).trim();
      if (a === "" || a === "9") break;
      hint(io, "in this lab only (9) ECC is available. Just press Enter for the default.");
    }
    for (;;) {
      info(io, "Please select which elliptic curve you want:\n   (1) Curve 25519 *default*\n   (4) NIST P-384\n   (6) Brainpool P-256");
      const a = (await io.prompt("Your selection? ")).trim();
      if (a === "" || a === "1") break;
      hint(io, "in this lab only (1) Curve 25519 is available. Just press Enter for the default.");
    }
    for (;;) {
      info(io, "Please specify how long the key should be valid.\n         0 = key does not expire\n      <n>  = key expires in n days\n      <n>w = key expires in n weeks\n      <n>m = key expires in n months\n      <n>y = key expires in n years");
      const a = (await io.prompt("Key is valid for? (0) ")).trim();
      if (a !== "" && a !== "0") hint(io, "in this lab keys don't expire, so we use 0.");
      info(io, "Key does not expire at all");
      if (yes(await io.prompt("Is this correct? (y/N) "))) break;
    }
  } else {
    info(io, 'Note: Use "gpg --full-generate-key" for a full featured key generation dialog.');
  }
  info(io, "\nGnuPG needs to construct a user ID to identify your key.\n");
  let name = await askName(io);
  let email = await askEmail(io);
  let comment = full ? (await io.prompt("Comment: ")).trim() : "";
  for (;;) {
    info(io, `You selected this USER-ID:\n    "${makeUid(name, comment, email)}"\n`);
    const a = (await io.prompt(full ? "Change (N)ame, (C)omment, (E)mail or (O)kay/(Q)uit? " : "Change (N)ame, (E)mail, or (O)kay/(Q)uit? ")).trim().toLowerCase();
    if (a === "o") break;
    if (a === "q") throw new GpgError("Key generation canceled.");
    if (a === "n") name = await askName(io);
    else if (a === "e") email = await askEmail(io);
    else if (a === "c" && full) comment = (await io.prompt("Comment: ")).trim();
    else hint(io, "type O and press Enter to continue.");
  }
  return generate(io, name, email, comment, false);
}

async function cmdQuickGen(io: CommandIO, o: Opts): Promise<number> {
  const uidArg = o.operands[0];
  if (!uidArg) throw new GpgError(`usage: gpg --quick-gen-key "Your Name <${io.profile.email}>"`);
  const { name, comment, email } = parseUid(uidArg);
  if (!email) throw new GpgError(`please include an email address: gpg --quick-gen-key "${name} <${io.profile.email}>"`);
  if (!o.yes) {
    info(io, `About to create a key for:\n    "${makeUid(name, comment, email)}"\n`);
    const a = (await io.prompt("Continue? (Y/n) ")).trim();
    if (a && !yes(a)) throw new GpgError("Key generation canceled.");
  }
  return generate(io, name, email, comment, true);
}

async function cmdList(io: CommandIO, o: Opts, secret: boolean, fingerprint: boolean): Promise<number> {
  const profile = profileId(io);
  let keys = pgp.list(profile).filter((k) => !secret || k.privateArmored);
  if (o.operands.length) {
    const hits = new Set(o.operands.flatMap((q) => pgp.find(q, profile, { secret }).map((k) => k.fingerprint)));
    keys = keys.filter((k) => hits.has(k.fingerprint));
    if (!keys.length) {
      say(io, `error reading key: No ${secret ? "secret" : "public"} key`);
      return 2;
    }
  }
  if (!keys.length) {
    hint(io, secret ? "you have no private keys yet. Make one: gpg --full-generate-key" : "your keyring is empty. Make a key: gpg --full-generate-key, or import one: gpg --import FILE");
    return 0;
  }
  const file = `${os.fs.home(profile)}/.gnupg/pubring.kbx`;
  io.println(file);
  io.println("-".repeat(file.length));
  for (const k of keys) io.print(formatKey(await describe(k), secret, { fingerprint }));
  return 0;
}

async function cmdExport(io: CommandIO, o: Opts, secret: boolean): Promise<number> {
  const profile = profileId(io);
  const all = pgp.list(profile).filter((k) => !secret || k.privateArmored);
  const keys = o.operands.length ? all.filter((k) => o.operands.some((q) => pgp.find(q, profile, { secret }).some((h) => h.fingerprint === k.fingerprint))) : all;
  if (!keys.length) {
    say(io, "WARNING: nothing exported");
    if (o.operands.length) hint(io, `no ${secret ? "secret" : ""} key matches "${o.operands.join(" ")}". See your keys with: gpg --list-keys`);
    return 0;
  }
  const armoredBlocks = keys.map((k) => pgp.exportKey(k, secret));
  let out: Uint8Array | string;
  if (o.armor && keys.length === 1) out = armoredBlocks[0];
  else {
    const parts: Uint8Array[] = [];
    for (const a of armoredBlocks) {
      const key = secret ? await openpgp.readPrivateKey({ armoredKey: a }) : await openpgp.readKey({ armoredKey: a });
      parts.push(key.write() as Uint8Array);
    }
    const bytes = concat(parts);
    out = o.armor ? openpgp.armor(secret ? openpgp.enums.armor.privateKey : openpgp.enums.armor.publicKey, bytes) : bytes;
  }
  await writeOut(io, o, out);
  if (!o.armor && !o.output && ext(io).isTTY) hint(io, "that was binary. Add --armor (-a) to get text you can read and copy.");
  return 0;
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

async function cmdImport(io: CommandIO, o: Opts): Promise<number> {
  const files = o.operands.length ? o.operands : [undefined];
  const profile = profileId(io);
  const n = { processed: 0, imported: 0, unchanged: 0, secretRead: 0, secretImported: 0, secretUnchanged: 0 };
  let failed = false;
  for (const f of files) {
    const input = readInput(io, f, "import");
    let keys: openpgp.Key[] = [];
    try {
      if (isArmored(input.data) || isText(input.data)) {
        const text = dec.decode(input.data);
        const blocks = text.match(/-----BEGIN PGP (PUBLIC|PRIVATE) KEY BLOCK-----[\s\S]*?-----END PGP \1 KEY BLOCK-----/g) ?? [];
        for (const b of blocks) keys.push(...(await openpgp.readKeys({ armoredKeys: b })));
      } else keys = await openpgp.readKeys({ binaryKeys: input.data });
    } catch {
      keys = [];
    }
    if (!keys.length) {
      say(io, "no valid OpenPGP data found.");
      if (/BEGIN PGP (SIGNATURE|MESSAGE|SIGNED)/.test(dec.decode(input.data.slice(0, 200))))
        hint(io, `${input.name} is a signature or a message, not a key. To check a signature use gpg --verify.`);
      failed = true;
      continue;
    }
    for (const key of keys) {
      n.processed++;
      const fp = key.getFingerprint().toUpperCase();
      const kid = fp.slice(-16);
      const uid = key.getUserIDs()[0] ?? "(no user id)";
      const before = pgp.list(profile).find((k) => k.fingerprint === fp);
      await pgp.importArmored(key.armor(), profile);
      if (!before) {
        say(io, `key ${kid}: public key "${uid}" imported`);
        n.imported++;
      } else if (!key.isPrivate()) {
        say(io, `key ${kid}: "${uid}" not changed`);
        n.unchanged++;
      }
      if (key.isPrivate()) {
        n.secretRead++;
        if (before?.privateArmored) {
          say(io, `key ${kid}: secret key imported`);
          n.secretUnchanged++;
        } else {
          say(io, `key ${kid}: secret key imported`);
          n.secretImported++;
        }
      }
    }
  }
  say(io, `Total number processed: ${n.processed}`);
  if (n.imported) say(io, `              imported: ${n.imported}`);
  if (n.unchanged) say(io, `             unchanged: ${n.unchanged}`);
  if (n.secretRead) say(io, `      secret keys read: ${n.secretRead}`);
  if (n.secretImported) say(io, `  secret keys imported: ${n.secretImported}`);
  if (n.secretUnchanged) say(io, ` secret keys unchanged: ${n.secretUnchanged}`);
  if (n.imported) hint(io, "see it with: gpg --list-keys");
  return failed ? 2 : 0;
}

async function cmdDelete(io: CommandIO, o: Opts, secret: boolean): Promise<number> {
  const profile = profileId(io);
  if (!o.operands.length) throw new GpgError(`usage: gpg ${secret ? "--delete-secret-keys" : "--delete-keys"} NAME`);
  for (const q of o.operands) {
    const k = pgp.find(q, profile, { secret })[0];
    if (!k) throw new GpgError(`key "${q}" not found: Not found\ngpg: ${q}: delete key failed: Not found`);
    if (!secret && k.privateArmored) {
      say(io, `there is a secret key for public key "${q}"!`);
      say(io, 'use option "--delete-secret-keys" to delete it first.');
      return 2;
    }
    const d = await describe(k);
    info(io, `${HEADER}\n${secret ? "sec" : "pub"}  ${d.algo}/${d.keyId} ${ymd(d.created)} ${k.userId}\n`);
    if (!o.yes) {
      if (!yes(await io.prompt("Delete this key from the keyring? (y/N) "))) return 0;
      if (secret && !yes(await io.prompt("This is a secret key! - really delete? (y/N) "))) return 0;
    }
    const store = useKeyring.getState();
    store.remove(profile, k.fingerprint);
    if (secret) store.put(profile, { ...k, privateArmored: undefined });
  }
  return 0;
}

async function cmdSymmetric(io: CommandIO, o: Opts): Promise<number> {
  const input = readInput(io, o.operands[0], "symmetric");
  let pass: string;
  try {
    pass = await askPassphrase(io, o, true);
  } catch (e) {
    throw new GpgError(`${(e as Error).message}\ngpg: symmetric encryption of '${input.name}' failed: Operation cancelled`);
  }
  const outName = input.path ? `${o.operands[0]}${o.armor ? ".asc" : ".gpg"}` : undefined;
  const target = o.output ?? outName;
  const outPath = target && target !== "-" ? os.fs.resolve(target, io.cwd) : undefined;
  const out = await pgp.encryptSymmetric(input.data, pass, o.armor, outPath);
  const written = await writeOut(io, o, out, outName);
  if (written && ext(io).isTTY) hint(io, `encrypted copy saved as ${target}. The original ${input.name} is still there.`);
  return 0;
}

async function chooseRecipients(io: CommandIO, o: Opts): Promise<StoredKey[]> {
  const profile = profileId(io);
  let wanted = o.recipients;
  if (!wanted.length) {
    info(io, 'You did not specify a user ID. (you may use "-r")\n\nCurrent recipients:\n');
    const a = (await io.prompt("Enter the user ID.  End with an empty line: ")).trim();
    if (!a) throw new GpgError("no valid addressees");
    wanted = [a];
  }
  const out: StoredKey[] = [];
  for (const q of wanted) {
    const k = pgp.find(q, profile)[0];
    if (!k) {
      say(io, `${q}: skipped: No public key`);
      hint(io, `import ${q}'s public key first (gpg --import FILE), then try again.`);
      throw new GpgError("encryption failed: No public key");
    }
    if (!k.privateArmored && !o.trustAll && !o.yes) {
      const d = await describe(k);
      const sub = d.subs.find((s) => s.usage === "E");
      say(io, `${sub?.keyId ?? d.keyId}: There is no assurance this key belongs to the named user\n`);
      info(io, `sub  ${sub?.algo ?? d.algo}/${sub?.keyId ?? d.keyId} ${ymd(d.created)} ${k.userId}\n Primary key fingerprint: ${spacedFingerprint(d.fingerprint)}\n${sub ? `      Subkey fingerprint: ${spacedFingerprint(sub.fingerprint)}\n` : ""}\nIt is NOT certain that the key belongs to the person named\nin the user ID.  If you *really* know what you are doing,\nyou may answer the next question with yes.\n`);
      if (!yes(await io.prompt("Use this key anyway? (y/N) "))) throw new GpgError(`${q}: skipped: Unusable public key\ngpg: encryption failed: Unusable public key`);
    }
    out.push(k);
  }
  return out;
}

async function cmdEncrypt(io: CommandIO, o: Opts, alsoSign: boolean): Promise<number> {
  const input = readInput(io, o.operands[0], "encrypt");
  const recipients = await chooseRecipients(io, o);
  const signWith = alsoSign ? signingKey(io, o) : undefined;
  const outName = input.path ? `${o.operands[0]}${o.armor ? ".asc" : ".gpg"}` : undefined;
  const target = o.output ?? outName;
  const outPath = target && target !== "-" ? os.fs.resolve(target, io.cwd) : undefined;
  const out = await pgp.encryptTo(input.data, recipients, { armor: o.armor, signWith, path: outPath });
  await writeOut(io, o, out, outName);
  return 0;
}

async function cmdSign(io: CommandIO, o: Opts, mode: "inline" | "detach" | "clear"): Promise<number> {
  const input = readInput(io, o.operands[0], "sign");
  const key = signingKey(io, o);
  const ext_ = mode === "clear" ? ".asc" : mode === "detach" ? (o.armor ? ".asc" : ".sig") : o.armor ? ".asc" : ".gpg";
  const outName = input.path ? `${o.operands[0]}${ext_}` : undefined;
  let out: Uint8Array | string;
  if (mode === "clear") {
    if (!isText(input.data)) throw new GpgError("--clearsign works on text files. For other files use --detach-sign.");
    out = await pgp.clearsign(dec.decode(input.data), key, input.path);
  } else if (mode === "detach") out = await pgp.signDetached(input.data, key, o.armor, input.path);
  else out = await pgp.signInline(input.data, key, o.armor, input.path);
  const written = await writeOut(io, o, out, outName);
  if (written && ext(io).isTTY) hint(io, `signature saved as ${o.output ?? outName}, signed by ${key.userId}`);
  return 0;
}

type Kind = "clearsigned" | "detached" | "inline" | "encrypted" | "unknown";
async function classify(data: Uint8Array): Promise<Kind> {
  const head = dec.decode(data.slice(0, 100));
  if (head.includes("-----BEGIN PGP SIGNED MESSAGE-----")) return "clearsigned";
  if (head.includes("-----BEGIN PGP SIGNATURE-----")) return "detached";
  try {
    const msg = isArmored(data) ? await openpgp.readMessage({ armoredMessage: dec.decode(data) }) : await openpgp.readMessage({ binaryMessage: data });
    if (msg.getEncryptionKeyIDs().length || msg.packets.findPacket(openpgp.SymEncryptedSessionKeyPacket.tag)) return "encrypted";
    if (msg.packets.findPacket(openpgp.LiteralDataPacket.tag) || msg.packets.findPacket(openpgp.CompressedDataPacket.tag)) return "inline";
    if (msg.packets.findPacket(openpgp.SignaturePacket.tag)) return "detached";
  } catch {
    /* not OpenPGP */
  }
  return "unknown";
}

async function cmdVerify(io: CommandIO, o: Opts): Promise<number> {
  const sigInput = readInput(io, o.operands[0], "verify");
  const kind = await classify(sigInput.data);
  const profile = profileId(io);
  if (kind === "clearsigned") {
    const text = dec.decode(sigInput.data);
    const r = await pgp.verifyClearsigned(text, profile, sigInput.path);
    return reportSignature(io, await clearSigMeta(text), r);
  }
  if (kind === "inline") {
    const msg = isArmored(sigInput.data) ? await openpgp.readMessage({ armoredMessage: dec.decode(sigInput.data) }) : await openpgp.readMessage({ binaryMessage: sigInput.data });
    const r = await pgp.verifyInline(sigInput.data, profile, sigInput.path);
    return reportSignature(io, sigMeta(msg.packets), r);
  }
  if (kind !== "detached") {
    say(io, "no valid OpenPGP data found.");
    say(io, "the signature could not be verified.");
    if (kind === "encrypted") hint(io, "that file is encrypted, not signed. Use gpg -d to decrypt it.");
    return 2;
  }
  let dataFile = o.operands[1];
  if (!dataFile) {
    if (sigInput.path && /\.(sig|asc|sign)$/.test(sigInput.name)) {
      const guess = sigInput.name.replace(/\.(sig|asc|sign)$/, "");
      if (os.fs.exists(os.fs.resolve(guess, io.cwd))) {
        say(io, `assuming signed data in '${guess}'`);
        dataFile = guess;
      }
    }
    if (!dataFile) {
      say(io, "no signed data");
      say(io, "can't hash datafile: No data");
      hint(io, "give the signed file too: gpg --verify FILE.sig FILE");
      return 2;
    }
  }
  const data = readInput(io, dataFile, "verify");
  const sig = isArmored(sigInput.data) ? await openpgp.readSignature({ armoredSignature: dec.decode(sigInput.data) }) : await openpgp.readSignature({ binarySignature: sigInput.data });
  const r = await pgp.verifyDetached(data.data, sigInput.data, profile, data.path, sigInput.path);
  return reportSignature(io, sigMeta(sig.packets), r);
}

async function cmdDecrypt(io: CommandIO, o: Opts, auto: boolean): Promise<number> {
  const input = readInput(io, o.operands[0], "decrypt");
  const kind = await classify(input.data);
  const profile = profileId(io);
  if (auto && (kind === "detached" || kind === "clearsigned")) return cmdVerify(io, o);
  // `gpg FILE.gpg` without a command writes FILE, like real gpg.
  const autoOut = auto && input.path && /\.(gpg|asc|pgp)$/.test(input.name) ? input.name.replace(/\.(gpg|asc|pgp)$/, "") : undefined;
  const target = o.output ?? autoOut;
  const outPath = target && target !== "-" ? os.fs.resolve(target, io.cwd) : undefined;
  let plain: Uint8Array;
  if (kind === "inline" || kind === "clearsigned") {
    if (kind === "clearsigned") {
      const text = dec.decode(input.data);
      const r = await pgp.verifyClearsigned(text, profile, input.path);
      await emitPlain(io, o, enc.encode(r.text), target);
      return reportSignature(io, await clearSigMeta(text), r);
    }
    const msg = isArmored(input.data) ? await openpgp.readMessage({ armoredMessage: dec.decode(input.data) }) : await openpgp.readMessage({ binaryMessage: input.data });
    const r = await pgp.verifyInline(input.data, profile, input.path);
    await emitPlain(io, o, r.data, target);
    return reportSignature(io, sigMeta(msg.packets), r);
  }
  if (kind !== "encrypted") {
    say(io, "no valid OpenPGP data found.");
    say(io, "decrypt_message failed: Unknown system error");
    if (kind === "detached") hint(io, "that is a signature. Check it with gpg --verify.");
    return 2;
  }
  const what = await pgp.inspect(input.data);
  let passphrase: string | undefined;
  if (what.kind === "symmetric") {
    say(io, "AES256.CFB encrypted data");
    passphrase = await askPassphrase(io, o, false);
    say(io, "encrypted with 1 passphrase");
  } else {
    for (const kid of what.keyIds) {
      const owner = await ownerOf(io, kid);
      if (owner) {
        say(io, `encrypted with ${owner.sub?.algo ?? owner.desc.algo} key, ID ${kid}, created ${ymd(owner.sub?.created ?? owner.desc.created)}`);
        info(io, `      "${owner.desc.stored.userId}"`);
      } else say(io, `encrypted with ECDH key, ID ${kid}`);
    }
  }
  try {
    const r = await pgp.decrypt(input.data, { passphrase, profile, path: outPath ?? input.path });
    plain = r.data;
    await emitPlain(io, o, plain, target);
    if (r.signer) {
      const msgKid = r.signer;
      if (r.signatureOk) say(io, `Good signature from "${msgKid}"`);
      else say(io, `BAD signature from "${msgKid}"`);
    }
    return 0;
  } catch (e) {
    const m = (e as Error).message;
    if (/passphrase/.test(m)) {
      say(io, "decryption failed: Bad session key");
      hint(io, "wrong passphrase. Run the command again and type it carefully (nothing is shown while you type).");
    } else if (/no secret key/i.test(m)) {
      say(io, "decryption failed: No secret key");
      hint(io, "this was encrypted to someone else's public key. Only their private key can open it.");
    } else say(io, m);
    return 2;
  }
}

async function emitPlain(io: CommandIO, o: Opts, plain: Uint8Array, target: string | undefined) {
  if (target && target !== "-") {
    await writeOut(io, { ...o, output: target }, plain);
    if (ext(io).isTTY) hint(io, `decrypted file saved as ${target}`);
    return;
  }
  if (ext(io).isTTY && !isText(plain)) {
    hint(io, `the decrypted data is binary (${plain.length} bytes). Save it to a file instead: gpg -d FILE -o OUTPUT`);
    return;
  }
  printBytes(io, plain);
}

const USAGE = `gpg [OPTIONS] [FILES]   (a subset of GnuPG 2.4)

Keys
  gpg --full-generate-key            make your key pair (asks questions)
  gpg --quick-gen-key "Name <email>" make a key pair in one line
  gpg -k / --list-keys               list public keys in your keyring
  gpg -K / --list-secret-keys        list your private keys
  gpg --fingerprint [NAME]           list keys with spaced fingerprints
  gpg --export -a NAME               print a public key (-o FILE to save)
  gpg --export-secret-keys -a NAME   print a PRIVATE key (never share it!)
  gpg --import FILE                  add keys from a file to your keyring
  gpg --delete-keys NAME             remove a public key

Encrypt and decrypt
  gpg -c FILE                        encrypt with a passphrase -> FILE.gpg
  gpg -e -r NAME FILE                encrypt to NAME's public key
  gpg -d FILE [-o OUT]               decrypt (prints text to the screen)

Sign and verify
  gpg --sign FILE / -b FILE          sign (inline -> .gpg, detached -> .sig)
  gpg --clearsign FILE               readable text with signature -> .asc
  gpg --verify SIG [FILE]            check a signature

Options: -a/--armor (text output, .asc), -o/--output FILE, -r/--recipient NAME,
         -u/--local-user NAME, --yes`;

const gpg: CommandManifest = {
  name: "gpg",
  summary: "GnuPG: make keys, encrypt, decrypt, sign and verify (try: help gpg)",
  usage: USAGE,
  async run(args, io) {
    try {
      const o = parseArgs(args);
      const has = (c: Cmd) => o.cmds.includes(c);
      if (has("help")) {
        io.println(USAGE);
        return 0;
      }
      if (has("version")) {
        io.println(`gpg (GnuPG) 2.4.4 (Swaraj Lab, real OpenPGP via OpenPGP.js)\nHome: ${os.fs.home(profileId(io))}/.gnupg\nSupported algorithms:\nPubkey: RSA, ECDH, ECDSA, EDDSA\nCipher: AES, AES192, AES256\nHash: SHA1, SHA256, SHA384, SHA512\nCompression: Uncompressed, ZIP, ZLIB`);
        return 0;
      }
      if (has("fullgen")) return await cmdGen(io, true);
      if (has("gen")) return await cmdGen(io, false);
      if (has("quickgen")) return await cmdQuickGen(io, o);
      if (has("listsecret")) return await cmdList(io, o, true, has("fingerprint"));
      if (has("list") || has("fingerprint")) return await cmdList(io, o, false, has("fingerprint"));
      if (has("exportsecret")) return await cmdExport(io, o, true);
      if (has("export")) return await cmdExport(io, o, false);
      if (has("import")) return await cmdImport(io, o);
      if (has("deletesecret")) return await cmdDelete(io, o, true);
      if (has("delete")) return await cmdDelete(io, o, false);
      if (has("verify")) return await cmdVerify(io, o);
      if (has("decrypt")) return await cmdDecrypt(io, o, false);
      if (has("encrypt")) return await cmdEncrypt(io, o, has("sign"));
      if (has("symmetric")) return await cmdSymmetric(io, o);
      if (has("clearsign")) return await cmdSign(io, o, "clear");
      if (has("detach")) return await cmdSign(io, o, "detach");
      if (has("sign")) return await cmdSign(io, o, "inline");
      if (o.operands.length) return await cmdDecrypt(io, o, true);
      say(io, "no command given");
      hint(io, "try: help gpg   (or gpg --help)");
      return 2;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
      const msg = (e as Error).message ?? String(e);
      for (const line of msg.split("\n")) info(io, line.startsWith("gpg: ") || line.startsWith("hint: ") ? line : `gpg: ${line}`);
      return e instanceof GpgError ? e.code : 2;
    }
  },
};

export default gpg;
