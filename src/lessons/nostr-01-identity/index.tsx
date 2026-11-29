import { useMyKeys } from "../../nostr/identity";
import { IdentitySetup, MyNpub } from "../../nostr/ui";
import type { Lesson } from "../../os/types";
import { Callout, Code } from "../../os/ui/kit";

/** Your identity if you have one, else the setup form (the same one every Nostr app in the lab shows). */
function MyIdentity() {
  const keys = useMyKeys();
  if (!keys) return <IdentitySetup client="the lessons" />;
  return (
    <Callout tone="ok" title="You have a Nostr identity">
      <p>Your public key, as an npub:</p>
      <MyNpub />
      <p>Chirp, flock.swaraj, the Relay Inspector and the terminal all use this same key pair.</p>
    </Callout>
  );
}

function MyHex() {
  const keys = useMyKeys();
  if (!keys) return <p className="nostrui-muted">Make your identity in the previous step first.</p>;
  return (
    <ul>
      <li>
        npub: <Code>{keys.npub}</Code>
      </li>
      <li>
        hex: <Code>{keys.pubkeyHex}</Code>
      </li>
    </ul>
  );
}

const lesson: Lesson = {
  id: "nostr-01-identity",
  course: "nostr-101",
  order: 1,
  title: "Your Nostr identity",
  summary: "On Nostr you are a key pair. Make yours, and learn the difference between npub and nsec.",
  steps: [
    {
      title: "No accounts, just keys",
      body: () => (
        <>
          <p>
            On most apps your account lives on the company's server: they can lock it, delete it or sell it. On{" "}
            <strong>Nostr</strong> there are no accounts. You are a <strong>key pair</strong>, like the ones you made in
            Cryptography 101:
          </p>
          <ul>
            <li>
              your <strong>public key</strong> is your name: people follow it;
            </li>
            <li>
              your <strong>private key</strong> signs everything you post, so anyone can check it was you.
            </li>
          </ul>
          <p>
            Nostr stands for “Notes and Other Stuff Transmitted by Relays”. Relays are simple servers that store signed
            notes. More on them in the next lesson.
          </p>
        </>
      ),
      quiz: {
        question: "Who can take your Nostr identity away?",
        options: ["Whoever gets your private key", "The app, if it bans your account", "The relays, by deleting your profile"],
        answer: 0,
        explain: "Apps and relays only show and store your signed notes. Your identity is the key pair, and it lives with you.",
      },
    },
    {
      title: "Make your identity",
      body: () => (
        <>
          <p>Pick one way to get a key pair:</p>
          <ul>
            <li>
              <strong>Create a new key pair</strong>: random, like <Code>gpg --gen-key</Code>.
            </li>
            <li>
              <strong>Use my wallet's 12 words</strong> (if you made a wallet in lesson 10): the same words give the same
              Nostr key on any app that supports NIP-06 (a Nostr standard).
            </li>
            <li>
              <strong>Import</strong> an nsec you already have. Only a test key, please: never your real one.
            </li>
          </ul>
          <MyIdentity />
        </>
      ),
      tasks: [
        {
          id: "identity",
          text: "Create or import your Nostr identity",
          done: (e) => e.type === "nostr:identity",
          hint: "Made one already in Chirp or the terminal? Keep it and press Next: the task only ticks when a key is made or imported.",
        },
      ],
    },
    {
      title: "npub and nsec",
      body: () => (
        <>
          <p>A key is just 32 bytes. Apps can write it two ways:</p>
          <MyHex />
          <p>
            Both lines are the <em>same</em> public key. The <Code>npub1…</Code> form uses bech32 (like Bitcoin's{" "}
            <Code>bc1…</Code> addresses): a label in front and a checksum that catches typos.
          </p>
          <ul>
            <li>
              <Code>npub1…</Code> public key: share it everywhere.
            </li>
            <li>
              <Code>nsec1…</Code> private key: never share it. Whoever has it <em>is</em> you, and it can't be changed.
            </li>
          </ul>
          <Callout tone="warn">
            Your nsec is kept in this browser only. In real apps, back it up like seed words, and prefer a signer app or
            browser extension that keeps it safe instead of pasting it into websites.
          </Callout>
        </>
      ),
      quiz: {
        question: "A friend asks how to follow you. What do you send?",
        options: ["My nsec", "My npub", "Both, to be safe"],
        answer: 1,
        explain: "The npub is public, like a phone number. The nsec is your signature pen: keep it to yourself.",
      },
    },
  ],
};

export default lesson;
