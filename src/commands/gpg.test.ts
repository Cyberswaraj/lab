// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

// No IndexedDB in node: keep persisted stores in memory, and avoid loading the plug-in registry.
vi.mock("../os/persist", () => ({
  idbStorage: () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }),
}));
vi.mock("../os/api", async () => {
  const { vfs } = await import("../os/vfs");
  const { bus } = await import("../os/bus");
  return { os: { fs: vfs, emit: bus.emit, on: bus.on, openFile: () => {}, notify: () => {} } };
});

import type { CommandManifest, OsEvent, Profile } from "../os/types";
import { runLine } from "../apps/terminal/shell";
import { bus } from "../os/bus";
import { useSystem } from "../os/store";
import { vfs } from "../os/vfs";
import coreutils from "./coreutils";
import gpg from "./gpg";
import sums from "./sha256sum";

const all: CommandManifest[] = [...coreutils, ...sums, gpg];
const events: OsEvent[] = [];
bus.on((e) => void events.push(e));

function user(id: string): Profile {
  return { id, name: id[0].toUpperCase() + id.slice(1), email: `${id}@mail.swaraj`, colour: "" };
}

/** Run a line as `id`, answering prompts from `answers`. Returns exit code and everything shown. */
async function sh(id: string, line: string, answers: string[] = []) {
  useSystem.setState({ profile: id });
  if (!vfs.exists(`/home/${id}`)) vfs.mkdir(`/home/${id}`);
  let out = "";
  const host = {
    cwd: `/home/${id}`,
    setCwd() {},
    profile: user(id),
    write: (_k: string, c: string | Uint8Array) => void (out += typeof c === "string" ? c : new TextDecoder().decode(c)),
    prompt: async (q: string) => {
      out += q;
      const a = answers.shift();
      if (a === undefined) throw new Error(`unexpected prompt: ${q}`);
      return a;
    },
    clear() {},
  };
  const code = await runLine(line, host, { fs: vfs, findCommand: (n) => all.find((c) => c.name === n), emit: bus.emit });
  return { code, out };
}

describe("gpg in the lab terminal", () => {
  it("generates a key pair interactively and lists it", async () => {
    const r = await sh("alice", "gpg --full-generate-key", ["", "", "", "y", "Alice Example", "alice@mail.swaraj", "", "O"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("public and secret key created and signed.");
    expect(r.out).toMatch(/pub {3}ed25519 \d{4}-\d\d-\d\d \[SC\]/);
    expect(r.out).toContain("sub   cv25519");
    const k = await sh("alice", "gpg -K");
    expect(k.out).toContain("sec   ed25519");
    expect(k.out).toContain("[ultimate] Alice Example <alice@mail.swaraj>");
    expect(events.some((e) => e.type === "gpg:keygen")).toBe(true);
  }, 30000);

  it("encrypts with a passphrase and decrypts", async () => {
    await sh("alice", "echo 'meet at noon' > note.txt");
    const c = await sh("alice", "gpg -c note.txt", ["pw1", "pw1"]);
    expect(c.code).toBe(0);
    expect(vfs.exists("/home/alice/note.txt.gpg")).toBe(true);
    const bad = await sh("alice", "gpg -d note.txt.gpg", ["nope"]);
    expect(bad.code).toBe(2);
    expect(bad.out).toContain("decryption failed: Bad session key");
    const d = await sh("alice", "gpg -d note.txt.gpg", ["pw1"]);
    expect(d.code).toBe(0);
    expect(d.out).toContain("gpg: encrypted with 1 passphrase");
    expect(d.out).toContain("meet at noon");
    const a = await sh("alice", "gpg -c -a --passphrase x -o note.asc note.txt");
    expect(a.code).toBe(0);
    expect(vfs.readText("/home/alice/note.asc")).toContain("-----BEGIN PGP MESSAGE-----");
  }, 30000);

  it("signs, verifies, and detects a changed file", async () => {
    expect((await sh("alice", "gpg -b note.txt")).code).toBe(0);
    const ok = await sh("alice", "gpg --verify note.txt.sig");
    expect(ok.out).toContain("assuming signed data in 'note.txt'");
    expect(ok.out).toContain('Good signature from "Alice Example <alice@mail.swaraj>" [ultimate]');
    expect((await sh("alice", "gpg --clearsign note.txt")).code).toBe(0);
    expect((await sh("alice", "gpg --verify note.txt.asc")).out).toContain("Good signature");
    await sh("alice", "echo 'meet at one' > note.txt");
    const bad = await sh("alice", "gpg --verify note.txt.sig note.txt");
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("BAD signature");
  }, 30000);

  it("exports, imports and encrypts to someone else's key", async () => {
    await sh("alice", "gpg --export --armor alice@mail.swaraj > alice.asc");
    const pub = vfs.readText("/home/alice/alice.asc");
    expect(pub).toContain("-----BEGIN PGP PUBLIC KEY BLOCK-----");
    vfs.mkdir("/home/bob");
    vfs.write("/home/bob/alice.asc", pub);
    vfs.write("/home/bob/hi.txt", "hi alice\n");
    const nokey = await sh("bob", "gpg --verify /home/alice/note.txt.asc");
    expect(nokey.code).toBe(2);
    expect(nokey.out).toContain("Can't check signature: No public key");
    const imp = await sh("bob", "gpg --import alice.asc");
    expect(imp.out).toMatch(/key [0-9A-F]{16}: public key "Alice Example <alice@mail.swaraj>" imported/);
    expect(imp.out).toContain("imported: 1");
    expect((await sh("bob", "gpg -k")).out).toContain("[ unknown] Alice Example");
    const e = await sh("bob", "gpg -e -r alice@mail.swaraj -a hi.txt", ["y"]);
    expect(e.out).toContain("It is NOT certain that the key belongs to the person named");
    expect(e.code).toBe(0);
    vfs.write("/home/alice/hi.txt.asc", vfs.read("/home/bob/hi.txt.asc"));
    const d = await sh("alice", "gpg -d hi.txt.asc");
    expect(d.code).toBe(0);
    expect(d.out).toContain("hi alice");
    expect(d.out).toMatch(/encrypted with cv25519 key, ID [0-9A-F]{16}/);
    const nosec = await sh("bob", "gpg -d hi.txt.asc");
    expect(nosec.out).toContain("decryption failed: No secret key");
  }, 30000);

  it("sha256sum -c reports OK and FAILED", async () => {
    await sh("alice", "echo abc > a.txt && sha256sum a.txt > SUMS");
    expect((await sh("alice", "sha256sum -c SUMS")).out).toContain("a.txt: OK");
    await sh("alice", "echo abd > a.txt");
    const r = await sh("alice", "sha256sum -c SUMS");
    expect(r.code).toBe(1);
    expect(r.out).toContain("a.txt: FAILED");
  });
});
