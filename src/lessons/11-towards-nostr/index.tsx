import { useState, type ReactNode } from "react";
import { useWallet } from "../../apps/wallet/store";
import { newNostrKeys, nostrKeysFromMnemonic, signNostrEvent, verifyNostrEvent, type NostrEvent, type NostrKeys } from "../../crypto/wallet";
import { os, useProfile } from "../../os/api";
import type { Lesson } from "../../os/types";
import { Button, Verdict } from "../../os/ui/kit";
import "./nostr.css";

/** Show "npub1..." with the human-readable part highlighted. */
const Bech = ({ s }: { s: string }) => (
  <>
    <span className="nostrlesson-hrp">{s.slice(0, 4)}</span>
    {s.slice(4)}
  </>
);

function Row({ label, children, cls = "", extra }: { label: ReactNode; children: ReactNode; cls?: string; extra?: ReactNode }) {
  return (
    <div className="nostrlesson-row">
      <span className="nostrlesson-label">
        {label}
        {extra}
      </span>
      <div className={`nostrlesson-val ${cls}`}>{children}</div>
    </div>
  );
}

/** Generate a throwaway Nostr key pair and show hex and bech32 side by side. */
function KeyPairDemo() {
  const me = useProfile();
  const wallet = useWallet((s) => s.wallets[me.id]);
  const [keys, setKeys] = useState<NostrKeys | null>(null);
  const [source, setSource] = useState("");
  const [showSecret, setShowSecret] = useState(false);

  const make = (k: NostrKeys, from: string) => {
    setKeys(k);
    setSource(from);
    setShowSecret(false);
    os.emit({ type: "custom", name: "nostr:keygen", data: { npub: k.npub, from } });
  };

  return (
    <div className="nostrlesson-box">
      <div className="nostrlesson-actions">
        <Button variant="primary" size="sm" onClick={() => make(newNostrKeys(), "random")}>
          {keys ? "Make another key pair" : "Make a key pair"}
        </Button>
        {wallet && (
          <Button size="sm" onClick={() => make(nostrKeysFromMnemonic(wallet.mnemonic), "seed")}>
            From my 12 seed words
          </Button>
        )}
      </div>
      {keys && (
        <>
          {source === "seed" && (
            <p className="wallet-muted wallet-small">Derived from your wallet words with path m/44'/1237'/0'/0/0 (NIP-06).</p>
          )}
          <Row
            label="Private key (hex, 32 bytes)"
            cls={showSecret ? "is-secret" : "is-hidden"}
            extra={
              <button className="nostrlesson-link" onClick={() => setShowSecret(!showSecret)}>
                {showSecret ? "hide" : "show"}
              </button>
            }
          >
            {showSecret ? keys.secretHex : "hidden: click show"}
          </Row>
          <Row label="nsec: the same private key in bech32" cls={showSecret ? "is-secret" : "is-hidden"}>
            {showSecret ? <Bech s={keys.nsec} /> : "hidden"}
          </Row>
          <div className="nostrlesson-arrow">↓ private key × G on secp256k1 (one way only) ↓</div>
          <Row label="Public key (hex, 32 bytes)">{keys.pubkeyHex}</Row>
          <Row label="npub: the same public key in bech32">
            <Bech s={keys.npub} />
          </Row>
        </>
      )}
    </div>
  );
}

/** Sign a tiny Nostr note (NIP-01 event) with a fresh key, then tamper with it. */
function NoteDemo() {
  const [keys] = useState(newNostrKeys);
  const [text, setText] = useState("Hello Nostr, from the Cyberswaraj lab!");
  const [ev, setEv] = useState<NostrEvent | null>(null);
  const [result, setResult] = useState<boolean | null>(null);

  const sign = () => {
    setEv(signNostrEvent(keys.secretHex, text));
    setResult(null);
    os.emit({ type: "custom", name: "nostr:signed" });
  };
  const verify = (e: NostrEvent) => {
    const ok = verifyNostrEvent(e);
    setResult(ok);
    os.emit({ type: "custom", name: "nostr:verified", data: { ok } });
  };
  const tamper = () => {
    if (!ev) return;
    const changed = { ...ev, content: ev.content.replace(/.$/, (c) => (c === "!" ? "?" : "!")) };
    setEv(changed);
    setResult(null);
  };

  return (
    <div className="nostrlesson-box">
      <textarea className="kit-input" rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label="Note text" />
      <div className="nostrlesson-actions">
        <Button variant="primary" size="sm" onClick={sign} disabled={!text}>
          Sign the note
        </Button>
        {ev && (
          <>
            <Button size="sm" onClick={() => verify(ev)}>
              Verify
            </Button>
            <Button size="sm" variant="ghost" onClick={tamper}>
              Change the last letter
            </Button>
          </>
        )}
      </div>
      {ev && <pre className="nostrlesson-event">{JSON.stringify(ev, null, 1)}</pre>}
      {result !== null &&
        (result ? (
          <Verdict ok detail="The id is the SHA-256 of the note, and the Schnorr signature over it matches the pubkey.">
            Valid note
          </Verdict>
        ) : (
          <Verdict ok={false} detail="The content no longer hashes to the signed id.">
            Invalid: the note was changed after signing
          </Verdict>
        ))}
    </div>
  );
}

const lesson: Lesson = {
  id: "11-towards-nostr",
  order: 11,
  title: "Towards Nostr",
  summary: "Your key pair is your identity. npub and nsec are just a way to write those keys.",
  steps: [
    {
      title: "Keys are identity",
      body: () => (
        <>
          <p>Look back at what you did today:</p>
          <ul>
            <li>A hash is a fingerprint of data (lessons 2 to 5).</li>
            <li>A public key lets people send you secrets and check your signatures (lessons 7 to 9).</li>
            <li>12 words can hold a private key (lesson 10).</li>
          </ul>
          <p>
            Put together: if people know your <strong>public key</strong>, and you sign everything you post, they know it was
            you. No company has to vouch for you, and no company can take your name away.
          </p>
          <p>
            That is the idea behind <strong>Nostr</strong>: there are no accounts, only key pairs. Servers (called relays) just
            store signed notes.
          </p>
        </>
      ),
      quiz: {
        question: "On Nostr, what decides that a post is yours?",
        options: ["The relay you posted it to", "A signature from your private key", "Your username and profile picture"],
        answer: 1,
        explain: "Names can be copied, relays can change. Only your private key can make your signature.",
      },
    },
    {
      title: "npub and nsec",
      body: () => (
        <>
          <p>
            A Nostr key pair is a secp256k1 key pair, the same curve as Bitcoin. Nostr apps show the keys in{" "}
            <strong>bech32</strong>, the same encoding as <code>bc1q…</code> addresses, with a prefix that says what it is:
          </p>
          <ul>
            <li>
              <code>npub1…</code> your public key. Share it: it is your identity.
            </li>
            <li>
              <code>nsec1…</code> your private key. Never share it: whoever has it <em>is</em> you.
            </li>
          </ul>
          <p>Make one and compare: hex and bech32 hold exactly the same 32 bytes.</p>
          <KeyPairDemo />
        </>
      ),
      tasks: [{ id: "keygen", text: "Make a Nostr key pair", done: (e) => e.type === "custom" && e.name === "nostr:keygen" }],
    },
    {
      title: "A signed note",
      body: () => (
        <>
          <p>
            A Nostr post is a small piece of JSON. Its <code>id</code> is the SHA-256 hash of the content, author and time;
            <code> sig</code> is a Schnorr signature of that id with the private key.
          </p>
          <p>Sign a note, verify it, then change one letter and verify again.</p>
          <NoteDemo />
        </>
      ),
      tasks: [
        { id: "sign", text: "Sign a note", done: (e) => e.type === "custom" && e.name === "nostr:signed" },
        {
          id: "bad",
          text: "See a changed note fail",
          done: (e) => e.type === "custom" && e.name === "nostr:verified" && (e.data as { ok: boolean }).ok === false,
        },
      ],
    },
    {
      title: "Now for real",
      body: () => (
        <>
          <p>
            Next comes real Nostr, inside the lab: pick <strong>Nostr 101</strong> in the lessons picker (click the lesson title
            at the top of this sidebar). Its apps use the same protocol with lab-hosted or real relays. Afterwards, the
            same works with Nostr apps on your own phone or laptop:
          </p>
          <ul>
            <li>An app makes your key pair for you. Back up the nsec (or the seed words) like a wallet seed.</li>
            <li>Only paste your nsec into apps you trust. Better: use a signer app or browser extension that keeps it.</li>
            <li>Share your npub freely, so people can follow you.</li>
          </ul>
          <p>Everything you saw today ran for real in your browser: the same maths runs in those apps.</p>
        </>
      ),
      quiz: {
        question: "A website asks for your nsec to “verify your account”. What do you do?",
        options: ["Paste it: it's only used to log you in", "Paste it, then change it afterwards", "Never: give the npub, or use a signer"],
        answer: 2,
        explain: "An nsec can't be changed or revoked. Whoever has it can post as you forever.",
      },
    },
  ],
};

export default lesson;
