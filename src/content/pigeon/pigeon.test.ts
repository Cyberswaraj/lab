import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import * as openpgp from "openpgp";
import { describe, expect, it } from "vitest";
import * as P from "./index";

const enc = new TextEncoder();
const hex = (d: Uint8Array | string) => bytesToHex(sha256(typeof d === "string" ? enc.encode(d) : d));

async function verify(data: string, armoredSig: string) {
  const key = await openpgp.readKey({ armoredKey: P.PIGEON_PUBLIC_KEY });
  const signature = await openpgp.readSignature({ armoredSignature: armoredSig });
  const res = await openpgp.verify({ message: await openpgp.createMessage({ binary: enc.encode(data) }), signature, verificationKeys: key });
  return res.signatures[0].verified.then(() => true).catch(() => false);
}

describe("pigeon release fixtures", () => {
  it("SHA256SUMS lists the real sha256 of the release files", () => {
    expect(P.APK_SHA256).toBe("6553950d558bab3125d38cc5ac0ccbaff0ea9098a1e436fc20d90bf5fb5cd7ec");
    expect(P.EXE_SHA256).toBe("c57697742e7f8056ecd46e6408981104dfb4ceeb7913139655a1971465afdfc8");
    expect(hex(P.pigeonFiles.apk.data())).toBe(P.APK_SHA256);
    expect(hex(P.pigeonFiles.exe.data())).toBe(P.EXE_SHA256);
    expect(P.SHA256SUMS).toBe(`${P.APK_SHA256}  pigeon-2.4.1.apk\n${P.EXE_SHA256}  pigeon-2.4.1-setup.exe\n`);
    expect(P.pigeonFiles.apk.size).toBe(P.pigeonFiles.apk.data().length);
  });

  it("the mirror's apk is different, and its own sums match its bad file", () => {
    expect(new TextDecoder().decode(P.mirrorFiles.apk.data()).includes("http://collect.fastmirror.swaraj/c")).toBe(true);
    expect(hex(P.mirrorFiles.apk.data())).toBe(P.MIRROR_APK_SHA256);
    expect(P.MIRROR_APK_SHA256).not.toBe(P.APK_SHA256);
    expect(P.MIRROR_SHA256SUMS).toContain(`${P.MIRROR_APK_SHA256}  ${P.mirrorFiles.apk.name}`);
  });

  it("the developer key has the published fingerprint", async () => {
    const key = await openpgp.readKey({ armoredKey: P.PIGEON_PUBLIC_KEY });
    expect(key.getFingerprint().toUpperCase()).toBe(P.PIGEON_KEY_FINGERPRINT);
    expect(key.getUserIDs()[0]).toBe(P.PIGEON_KEY_USERID);
    expect(key.getUserIDs()[0]).toBe("Pigeon Release Signing Key <releases@pigeon.swaraj>");
    expect(key.isPrivate()).toBe(false);
  });

  it("SHA256SUMS.asc verifies with the developer key; the mirror's does not", async () => {
    expect(await verify(P.SHA256SUMS, P.SHA256SUMS_ASC)).toBe(true);
    expect(await verify(P.MIRROR_SHA256SUMS, P.MIRROR_SHA256SUMS_ASC)).toBe(false);
  });
});
