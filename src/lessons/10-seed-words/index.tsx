import { useState } from "react";
import { useWallet } from "../../apps/wallet/store";
import { PathExplainer, SeedPipeline, WordToNumber } from "../../apps/wallet/widgets";
import { useProfile, useProfiles } from "../../os/api";
import { checkWalletRecovery, chooseWalletRecoveryUser, useLessons, walletRecoveryTask } from "../../os/lessons";
import type { Lesson } from "../../os/types";
import { Button, OpenApp, Select } from "../../os/ui/kit";

function MyPipeline() {
  const me = useProfile();
  const w = useWallet((s) => s.wallets[me.id]);
  if (!w) return <p className="wallet-muted">Create a wallet first, then this shows your own words turning into an address.</p>;
  return <SeedPipeline mnemonic={w.mnemonic} compact showSecrets={false} />;
}

function RecoveryCheck() {
  const me = useProfile();
  const users = useProfiles();
  const wallet = useWallet((s) => s.wallets[me.id]);
  const recovery = useLessons((s) => s.walletRecovery);
  const done = useLessons((s) => s.doneTasks[walletRecoveryTask]);
  const [failed, setFailed] = useState(false);
  if (!wallet) return <p>Create your original wallet first, then come back here to choose a recovery user.</p>;
  return (
    <>
      <label className="kit-field">
        <span className="kit-field-label">Recovery user</span>
        <Select value={recovery?.partner ?? ""} disabled={done} onChange={(e) => {
          chooseWalletRecoveryUser(e.target.value);
          setFailed(false);
        }}>
          <option value="">Choose another user</option>
          {users.filter((u) => u.id !== me.id).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.id})</option>)}
        </Select>
      </label>
      <Button disabled={!recovery || done} onClick={() => setFailed(!checkWalletRecovery())}>Check restore</Button>
      {failed && <p role="status">No matching restore yet. Restore your original words as the selected user, then return here.</p>}
    </>
  );
}

const lesson: Lesson = {
  id: "10-seed-words",
  course: "bitcoin-101",
  order: 1,
  apps: ["wallet"],
  title: "Seed words",
  summary: "12 words that are a private key: create a wallet, see its keys, restore it elsewhere, sign.",
  steps: [
    {
      title: "Words instead of numbers",
      body: () => (
        <>
          <p>
            A private key is a huge random number. Nobody can copy 78 digits onto paper without a mistake. So wallets write
            the randomness as <strong>12 words</strong> from a fixed list of 2048 (the BIP39 list).
          </p>
          <p>Each word stands for a number from 0 to 2047, which is 11 bits. Try a word:</p>
          <WordToNumber />
          <p>12 words × 11 bits = 132 bits: 128 random bits, plus a 4-bit checksum that catches typos.</p>
        </>
      ),
    },
    {
      title: "Create a wallet",
      body: () => (
        <>
          <p>
            Open <OpenApp app="wallet">Wallet</OpenApp> and press <strong>Create a new wallet</strong>. Write the 12 words
            down on paper, in order, then pass the quick check.
          </p>
          <p>
            This wallet uses real Bitcoin key math, but the lab can only send simulated coins. Never enter a real seed here.
            In real life, keep your seed offline and private.
          </p>
        </>
      ),
      tasks: [{ id: "create", text: "Create a wallet and pass the word check", done: (e) => e.type === "wallet:created" || e.type === "wallet:restored" }],
    },
    {
      title: "From words to addresses",
      body: () => (
        <>
          <p>Everything in the wallet is computed from the words, step by step:</p>
          <MyPipeline />
          <p>
            Each address comes from a <strong>path</strong>. Change the last number and you get the next address:
          </p>
          <PathExplainer index={0} />
          <p>
            In the wallet, open <strong>Addresses & keys</strong> to see the first 5 addresses with their public keys. Tick{" "}
            <strong>Show private keys</strong> to see the secrets.
          </p>
        </>
      ),
      quiz: {
        question: "You give someone your address. Can they work out your 12 words from it?",
        options: ["Yes, by running the hashes backwards", "Yes, given a fast enough computer", "No: every step only goes one way"],
        answer: 2,
        explain: "Hashing and multiplying on the curve are easy forwards and practically impossible backwards. Sharing an address is safe.",
      },
    },
    {
      title: "Restore on your second user",
      body: () => (
        <>
          <p>Lost your laptop? With the words you lose nothing. Let's prove it.</p>
          <ol>
            <li>Keep your paper with the 12 words.</li>
            <li>Choose a recovery user below before switching. Use a second user without a wallet (create one from the top bar if needed).</li>
            <li>
              Open <OpenApp app="wallet">Wallet</OpenApp>, pick <strong>I already have 12 words</strong> and type them.
            </li>
            <li>Compare the fingerprint and addresses, then return to your first user and press <strong>Check restore</strong>.</li>
          </ol>
          <RecoveryCheck />
          <p>
            Same fingerprint, same addresses, same keys. A compatible BIP39 wallet using the same derivation path would give
            the same result: the words are the wallet, the app is just a calculator.
          </p>
        </>
      ),
      tasks: [{ id: "restore", text: "Restore the wallet on another user" }],
    },
    {
      title: "Sign a message",
      body: () => (
        <>
          <p>
            A private key can do more than spend: it can <strong>sign</strong>. In the wallet, open <strong>Sign a message</strong>,
            sign the text with address #0, then press <strong>Verify</strong>.
          </p>
          <p>
            The check needs only the address, the message and the signature. Change one letter of the message and it fails.
            This is how people prove they own an address without moving any money.
          </p>
          <p className="wallet-muted">
            Scheme: ECDSA on the secp256k1 curve, in Bitcoin's “signed message” format. Nostr uses the same curve with Schnorr
            signatures. Next, use the wallet to send a payment on the lab chain.
          </p>
        </>
      ),
      tasks: [
        { id: "sign", text: "Sign a message with your wallet", done: (e) => e.type === "wallet:signed" },
        {
          id: "verify",
          text: "Verify it",
          done: (e) => e.type === "custom" && e.name === "wallet:verified" && (e.data as { ok?: boolean } | undefined)?.ok === true,
        },
      ],
      quiz: {
        question: "What are the 12 seed words?",
        options: ["Your private keys, in a form you can write down", "A password the wallet company can reset for you", "A backup of your address and payment history"],
        answer: 0,
        explain: "There is no company and no reset. Whoever has the words has every key.",
      },
    },
  ],
};

export default lesson;
