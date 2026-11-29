import { useKeyring } from "../../crypto/pgp";
import { os, useProfile } from "../../os/api";
import type { Lesson } from "../../os/types";
import { Badge, Callout, CommandBlock, OpenApp } from "../../os/ui/kit";
import "./lesson.css";

const NO_KEYS: never[] = [];

/** The current user's keyring, live: shows which keys have a private half. */
function MyKeys() {
  const profile = useProfile();
  const ring = useKeyring((s) => s.rings[profile.id]) ?? NO_KEYS;
  if (!ring.length) return <p className="lesson07-empty">Your keyring is empty so far.</p>;
  return (
    <ul className="lesson07-keys">
      {ring.map((k) => (
        <li key={k.fingerprint}>
          <div className="lesson07-uid">{k.userId}</div>
          <code className="lesson07-fp">{k.fingerprint.match(/.{1,4}/g)!.join(" ")}</code>
          <div className="lesson07-badges">
            <Badge tone="ok">public key</Badge>
            {k.privateArmored ? <Badge tone="accent">private key: yours</Badge> : <Badge>no private key</Badge>}
          </div>
        </li>
      ))}
    </ul>
  );
}

const Email = () => <code>{useProfile().email}</code>;
const Name = () => <>{useProfile().name}</>;
function MyCommand({ make }: { make: (email: string, name: string) => string }) {
  const p = useProfile();
  return <CommandBlock>{make(p.email, p.name)}</CommandBlock>;
}

const isGpg = (e: { type: string; cmd?: string }) => e.type === "terminal:command" && e.cmd === "gpg";

const lesson: Lesson = {
  id: "07-key-pairs",
  order: 7,
  title: "Key pairs",
  summary: "Make your own public and private key, publish the public one.",
  steps: [
    {
      title: "Two keys instead of one",
      body: () => (
        <>
          <p>
            With a <strong>key pair</strong> you get two keys that belong together, made at the same time:
          </p>
          <ul>
            <li>
              The <strong>public key</strong> is like an open padlock. Hand out copies to everyone. Anyone can use it to
              lock a message for you.
            </li>
            <li>
              The <strong>private key</strong> is the only key that opens those padlocks. It never leaves your computer.
            </li>
          </ul>
          <p>
            So a stranger can send you a secret without you ever meeting to agree on a passphrase. This is called{" "}
            <strong>public-key</strong> (or asymmetric) cryptography.
          </p>
        </>
      ),
    },
    {
      title: "Make your key pair",
      body: () => (
        <>
          <p>
            Open the <OpenApp app="terminal">Terminal</OpenApp> and run:
          </p>
          <CommandBlock>gpg --full-generate-key</CommandBlock>
          <p>gpg asks some questions. Answer like this:</p>
          <ol>
            <li>Kind of key: press Enter (ECC is the default).</li>
            <li>Curve: press Enter (Curve 25519).</li>
            <li>Valid for: press Enter (0, does not expire), then type y and Enter.</li>
            <li>
              Real name: <Name />
            </li>
            <li>
              Email address: <Email />
            </li>
            <li>Comment: just press Enter.</li>
            <li>Type O (for Okay) and press Enter.</li>
          </ol>
          <p>Short on time? This does the same in one line:</p>
          <MyCommand make={(email, name) => `gpg --quick-gen-key "${name} <${email}>"`} />
          <Callout title="Watch the projector">The presenter makes a key pair at the same time and shows every step.</Callout>
        </>
      ),
      tasks: [
        {
          id: "keygen",
          text: "Generate your key pair",
          done: (e) => e.type === "gpg:keygen",
          hint: "If you get stuck in the questions, press Ctrl+C and start again.",
        },
      ],
    },
    {
      title: "Look at your keyring",
      body: () => (
        <>
          <p>List the public keys you have, then your private (secret) keys:</p>
          <CommandBlock>gpg --list-keys</CommandBlock>
          <CommandBlock>gpg --list-secret-keys</CommandBlock>
          <ul>
            <li>
              <code>pub</code>/<code>sec</code> is the main key, used to sign (<code>[SC]</code>: sign and certify).
            </li>
            <li>
              <code>sub</code>/<code>ssb</code> is a sub-key used to encrypt (<code>[E]</code>).
            </li>
            <li>
              The long line of 40 letters and numbers is the <strong>fingerprint</strong>: a hash of your public key.
              Read out its last few characters to someone and they can check they have the right key.
            </li>
            <li>
              <code>[ultimate]</code> means gpg trusts it fully, because it is yours.
            </li>
          </ul>
          <p>Your keyring right now:</p>
          <MyKeys />
        </>
      ),
      tasks: [
        { id: "list", text: "List your public keys (gpg -k)", done: (e) => isGpg(e) && e.type === "terminal:command" && e.args.some((a) => a === "-k" || a === "--list-keys" || a === "--fingerprint") },
        { id: "list-secret", text: "List your secret keys (gpg -K)", done: (e) => isGpg(e) && e.type === "terminal:command" && e.args.some((a) => a === "-K" || a === "--list-secret-keys") },
      ],
    },
    {
      title: "Public key vs private key",
      body: () => (
        <>
          <p>Print your public key as text:</p>
          <MyCommand make={(email) => `gpg --export --armor ${email}`} />
          <p>Now print your private key, just to see it once:</p>
          <MyCommand make={(email) => `gpg --export-secret-keys --armor ${email}`} />
          <p>
            Both are long blocks of text. The private one is longer: it contains the secret numbers that the public key
            is made from. The presenter is showing their own on the projector, which is fine for a throwaway workshop
            key, and never fine for a real one.
          </p>
          <Callout tone="bad" title="Never share your private key">
            Anyone with it can read your messages and sign things as you. Don't paste it anywhere, don't upload it, don't
            send it in a chat.
          </Callout>
        </>
      ),
      tasks: [
        { id: "export-pub", text: "Show your public key", done: (e) => e.type === "gpg:exported" && !e.secret },
        { id: "export-sec", text: "Show your private key (once)", done: (e) => e.type === "gpg:exported" && e.secret },
      ],
    },
    {
      title: "Save your public key to a file",
      body: () => (
        <>
          <p>
            The <code>&gt;</code> sends what a command prints into a file instead of the screen:
          </p>
          <MyCommand make={(email) => `gpg --export --armor ${email} > mykey.asc`} />
          <CommandBlock>cat mykey.asc</CommandBlock>
          <p>
            <code>mykey.asc</code> now holds your public key. This is the file you give to people.
          </p>
        </>
      ),
      tasks: [
        {
          id: "export-file",
          text: "Write your public key into a .asc file",
          done: (e) => {
            if (e.type !== "fs:written" || !/\.asc$/i.test(e.path)) return false;
            try {
              return os.fs.readText(e.path).includes("PUBLIC KEY BLOCK");
            } catch {
              return false;
            }
          },
        },
      ],
    },
    {
      title: "Publish it on keys.swaraj",
      body: () => (
        <>
          <p>
            A <strong>key server</strong> is a public phone book of keys. Open the{" "}
            <OpenApp app="browser" args={{ url: "http://keys.swaraj" }}>
              Browser at keys.swaraj
            </OpenApp>{" "}
            and publish your key: use the “Publish” button for your key, or paste the contents of <code>mykey.asc</code>.
          </p>
          <p>Then search for your email on keys.swaraj and check the fingerprint matches the one in your terminal.</p>
        </>
      ),
      tasks: [
        { id: "visit", text: "Open keys.swaraj", done: (e) => e.type === "browser:navigated" && e.url.startsWith("http://keys.swaraj/") },
        { id: "publish", text: "Publish your public key", done: (e) => e.type === "custom" && e.name === "keyserver:published" },
      ],
    },
    {
      title: "Import someone else's key",
      body: () => (
        <>
          <p>
            On keys.swaraj, download the <strong>Pigeon Messenger release key</strong> (you will need it later to check
            downloads). It lands in your Downloads folder. Then import it:
          </p>
          <CommandBlock>cd ~/Downloads</CommandBlock>
          <CommandBlock>gpg --import pigeon-release-key.asc</CommandBlock>
          <CommandBlock>gpg --list-keys</CommandBlock>
          <p>
            The new key shows <code>[unknown]</code>: gpg has it, but you have not checked that it really belongs to that
            person. Compare the fingerprint with one you got another way (the developer's website, a slide, a friend).
          </p>
        </>
      ),
      tasks: [
        { id: "import", text: "Import a public key into your keyring", done: (e) => e.type === "gpg:imported" },
      ],
      quiz: {
        question: "Which key do you hand out to other people?",
        options: ["The private key", "The public key", "Both, so they can check each other"],
        answer: 1,
        explain: "The public key locks messages for you and checks your signatures. The private key stays with you, always.",
      },
    },
  ],
};

export default lesson;
