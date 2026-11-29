import { mirrorFiles, PIGEON_KEY_FINGERPRINT, pigeonFiles, type ServedFile } from "../../content/pigeon";
import { formatFingerprint, pgp } from "../../crypto/pgp";
import { useProfile } from "../../os/api";
import { Callout, CommandBlock, Hash, OpenApp, Verdict } from "../../os/ui/kit";
import type { Lesson, OsEvent, Path } from "../../os/types";

const APK = pigeonFiles.apk.name;
const KEYFILE = pigeonFiles.key.name; // pigeon-release-key.asc
const NOTE = "promise.txt";

const verifiedLocal = (ok: boolean) => (e: OsEvent) =>
  e.type === "gpg:verified" && e.ok === ok && !!e.signerFingerprint && e.signerFingerprint !== PIGEON_KEY_FINGERPRINT;

function matchesArtifact(path: Path | undefined, data: Uint8Array, file: ServedFile) {
  if (path?.split("/").at(-1) !== file.name) return false;
  const fixture = file.data();
  const expected = typeof fixture === "string" ? new TextEncoder().encode(fixture) : fixture;
  return data.length === expected.length && data.every((byte, index) => byte === expected[index]);
}

const verifiedRelease = (ok: boolean, files: { sums: ServedFile; sig: ServedFile }) => (e: OsEvent) => {
  // Use the inputs GPG actually checked, not terminal output or a later read of the files.
  return e.type === "gpg:verified" && e.ok === ok && e.signerFingerprint === PIGEON_KEY_FINGERPRINT && !!e.detached &&
    matchesArtifact(e.path, e.detached.data, files.sums) && matchesArtifact(e.detached.signaturePath, e.detached.signature, files.sig);
};

function MyKey() {
  const me = useProfile();
  const mine = pgp.list(me.id).filter((k) => k.privateArmored);
  if (mine.length)
    return (
      <Verdict ok detail={<code>{formatFingerprint(mine[0].fingerprint)}</code>}>
        You have a key pair: {mine[0].userId}
      </Verdict>
    );
  return (
    <Callout tone="warn" title="You don't have a key pair yet">
      Make one in the Terminal (lesson 7 explains it), then come back:
      <CommandBlock>gpg --gen-key</CommandBlock>
    </Callout>
  );
}

const lesson: Lesson = {
  id: "09-signatures",
  order: 9,
  title: "Signatures",
  summary: "Sign a file with your private key, check it with the public key, and use this to trust a download.",
  steps: [
    {
      title: "What is a signature?",
      body: () => (
        <>
          <p>
            A digital signature is made with your <strong>private key</strong> and checked with your{" "}
            <strong>public key</strong>. It proves two things:
          </p>
          <ul>
            <li>
              <strong>Who</strong>: only the holder of the private key could have made it.
            </li>
            <li>
              <strong>What</strong>: the file hasn’t changed by a single byte since it was signed.
            </li>
          </ul>
          <p>Under the hood, gpg hashes the file with SHA-256 and signs that hash. You need a key pair for this lesson:</p>
          <MyKey />
        </>
      ),
    },
    {
      title: "Sign your own file",
      body: () => (
        <>
          <OpenApp app="terminal">Open Terminal</OpenApp>
          <p>Write a small promise into a file:</p>
          <CommandBlock>{`echo "I will bring samosas on Sunday" > ${NOTE}`}</CommandBlock>
          <p>
            Sign it. This makes a separate signature file, <code>{NOTE}.asc</code> (a <em>detached</em> signature):
          </p>
          <CommandBlock>{`gpg --armor --detach-sign ${NOTE}`}</CommandBlock>
          <p>Now check the signature against the file:</p>
          <CommandBlock>{`gpg --verify ${NOTE}.asc ${NOTE}`}</CommandBlock>
          <p>
            You should see <strong>Good signature</strong> with your name.
          </p>
        </>
      ),
      tasks: [
        { id: "sign", text: <>Sign <code>{NOTE}</code></>, done: (e) => e.type === "gpg:signed" },
        { id: "verify", text: "Verify it: Good signature", done: verifiedLocal(true) },
      ],
    },
    {
      title: "Change one thing",
      body: () => (
        <>
          <p>Someone edits your promise after you signed it:</p>
          <CommandBlock>{`echo "I will bring nothing on Sunday" > ${NOTE}`}</CommandBlock>
          <p>(Or open the file in the Text Editor and change a single letter.) Check the old signature again:</p>
          <CommandBlock>{`gpg --verify ${NOTE}.asc ${NOTE}`}</CommandBlock>
          <p>
            <strong>BAD signature</strong>. The file’s hash changed, so the signature doesn’t match it any more. Nobody can
            make a new good signature without your private key.
          </p>
        </>
      ),
      tasks: [{ id: "bad", text: "See verification fail after editing the file", done: verifiedLocal(false) }],
      quiz: {
        question: "Someone changes a signed file and keeps the old signature. What happens?",
        options: ["gpg says Good signature", "gpg says BAD signature", "The file changes back by itself"],
        answer: 1,
        explain: "The signature belongs to the exact bytes that were signed. Any change, even one letter, breaks it.",
      },
    },
    {
      title: "Get Pigeon's public key",
      body: () => (
        <>
          <p>
            Back to Pigeon. In lesson 5 a mirror served a changed app <em>with a matching checksum</em>. The fix: Pigeon
            signs its <code>SHA256SUMS</code> file with the <strong>Pigeon Release Signing Key</strong>.
          </p>
          <p>
            Download the developer’s public key from <code>pigeon.swaraj</code> (or find it on <code>keys.swaraj</code>), along with{" "}
            <code>SHA256SUMS.asc</code>, the signature file.
          </p>
          <OpenApp app="browser" args={{ url: "http://pigeon.swaraj/download#verify" }}>
            Open pigeon.swaraj
          </OpenApp>
          <p>Import the key into your keyring:</p>
          <CommandBlock>cd ~/Downloads</CommandBlock>
          <CommandBlock>{`gpg --import ${KEYFILE}`}</CommandBlock>
          <p>The key’s fingerprint should be:</p>
          <Hash value={PIGEON_KEY_FINGERPRINT} group={4} copy={false} label="Pigeon Release Signing Key" />
          <p>If you have files from an older key, move them out of Downloads before downloading the current key and signature.</p>
          <Callout title="Why compare fingerprints?">
            Anyone can make a key called “Pigeon”. Real projects print the fingerprint in many places (their site, talks,
            social media) so you can check you got the right one.
          </Callout>
        </>
      ),
      tasks: [
        { id: "sig", text: <>Download <code>SHA256SUMS.asc</code></>, done: (e) => e.type === "download:completed" && e.path.endsWith("/SHA256SUMS.asc") },
        {
          id: "import",
          text: "Import the Pigeon Release Signing Key",
          done: (e) => e.type === "gpg:imported" && e.fingerprint.toUpperCase() === PIGEON_KEY_FINGERPRINT,
        },
      ],
    },
    {
      title: "Verify the release",
      body: () => (
        <>
          <p>First check that the checksums really come from Pigeon:</p>
          <CommandBlock>gpg --verify SHA256SUMS.asc SHA256SUMS</CommandBlock>
          <p>
            <strong>Good signature from “Pigeon Release Signing Key”</strong>. gpg may also warn that the key is “not
            certified with a trusted signature”: that only means you haven’t told gpg how much you trust this key. You
            checked the fingerprint yourself, so that’s fine.
          </p>
          <p>Now the checksums are trustworthy, so check the app against them:</p>
          <CommandBlock>sha256sum -c --ignore-missing SHA256SUMS</CommandBlock>
          <p>
            <code>{APK}: OK</code>. Signature good + hash OK = this is the app Pigeon released.
          </p>
        </>
      ),
      tasks: [
        { id: "good", text: <>Verify <code>SHA256SUMS.asc</code>: Good signature from Pigeon</>, done: verifiedRelease(true, pigeonFiles) },
        {
          id: "sums",
          text: <>Check the app with <code>sha256sum -c</code></>,
          done: (e) => e.type === "terminal:command" && e.cmd === "sha256sum" && e.args.includes("-c") && e.args.includes("SHA256SUMS") && e.output.includes(`${APK}: OK`),
        },
      ],
    },
    {
      title: "The mirror, one last time",
      body: () => (
        <>
          <p>
            fastmirror.swaraj copied Pigeon’s real signature next to its own edited checksums. Download{" "}
            <code>{mirrorFiles.sums.name}</code> and <code>{mirrorFiles.sig.name}</code> from the mirror and verify:
          </p>
          <OpenApp app="browser" args={{ url: "http://fastmirror.swaraj/" }}>
            Open fastmirror.swaraj
          </OpenApp>
          <CommandBlock>{`gpg --verify ${mirrorFiles.sig.name} ${mirrorFiles.sums.name}`}</CommandBlock>
          <p>
            <strong>BAD signature</strong>. The mirror can change files and recompute hashes, but it can’t sign them as
            Pigeon: it doesn’t have Pigeon’s private key.
          </p>
          <Callout tone="ok" title="What you learned">
            Hash = did the file change? Signature = who vouches for it? Check the signature on the checksums with a key
            you trust, then check the file’s hash against those checksums.
          </Callout>
        </>
      ),
      tasks: [{ id: "mirror-bad", text: "See the mirror's checksums fail verification", done: verifiedRelease(false, mirrorFiles) }],
      quiz: {
        question: "Why can't the mirror make a good signature for its changed checksums?",
        options: [
          "Signatures are hard to copy",
          "It doesn't have Pigeon's private key",
          "gpg refuses to sign files from mirrors",
        ],
        answer: 1,
        explain: "Only the private key can make a signature that verifies with Pigeon's public key. The mirror can copy the old signature, but it no longer matches the changed file.",
      },
    },
  ],
};

export default lesson;
