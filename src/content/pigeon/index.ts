import * as F from "./fixtures";

export * from "./fixtures";

/*
 * Files served by pigeon.swaraj and fastmirror.swaraj. Binaries are decoded lazily (only when someone downloads them).
 */

const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const cache = new Map<string, Uint8Array>();
const bin = (key: string, b64: string) => () => {
  let v = cache.get(key);
  if (!v) cache.set(key, (v = fromB64(b64)));
  return v;
};

export interface ServedFile {
  name: string;
  /** Short human label for download lists. */
  label: string;
  size: number;
  data(): Uint8Array | string;
}

const text = (s: string) => () => s;
const b64Size = (b64: string) => Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);

export const pigeonFiles = {
  apk: { name: "pigeon-2.4.1.apk", label: "Android app", size: b64Size(F.APK_B64), data: bin("apk", F.APK_B64) },
  exe: { name: "pigeon-2.4.1-setup.exe", label: "Windows installer", size: b64Size(F.EXE_B64), data: bin("exe", F.EXE_B64) },
  sums: { name: "SHA256SUMS", label: "Checksums", size: F.SHA256SUMS.length, data: text(F.SHA256SUMS) },
  sig: { name: "SHA256SUMS.asc", label: "Signature of the checksums", size: F.SHA256SUMS_ASC.length, data: text(F.SHA256SUMS_ASC) },
  key: { name: "pigeon-release-key.asc", label: "Developer public key", size: F.PIGEON_PUBLIC_KEY.length, data: text(F.PIGEON_PUBLIC_KEY) },
} satisfies Record<string, ServedFile>;

export const mirrorFiles = {
  apk: {
    name: "Pigeon_v2.4.1_FastMirror.apk",
    label: "Pigeon for Android",
    size: b64Size(F.MIRROR_APK_B64),
    data: bin("mirror-apk", F.MIRROR_APK_B64),
  },
  sums: { name: "SHA256SUMS.txt", label: "Checksums", size: F.MIRROR_SHA256SUMS.length, data: text(F.MIRROR_SHA256SUMS) },
  sig: { name: "SHA256SUMS.txt.asc", label: "Signature", size: F.MIRROR_SHA256SUMS_ASC.length, data: text(F.MIRROR_SHA256SUMS_ASC) },
} satisfies Record<string, ServedFile>;

/** "24.0 KB" */
export const formatSize = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

/** "6553950d 558bab31 ..." groups of 8 for readability. */
export const groupHash = (h: string, size = 8) => h.match(new RegExp(`.{1,${size}}`, "g"))!.join(" ");
