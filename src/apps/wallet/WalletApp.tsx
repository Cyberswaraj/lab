import { useEffect, useMemo, useState, type ClipboardEvent } from "react";
import {
  deriveWallet,
  fromHex,
  isValidMnemonic,
  mnemonicProblem,
  newMnemonic,
  normaliseMnemonic,
  signMessage,
  verifyMessage,
  wordlist,
  type WalletKeys,
} from "../../crypto/wallet";
import { os, useProfile } from "../../os/api";
import type { AppProps, Profile } from "../../os/types";
import { Button, Callout, CopyButton, dialog, Hash, Icon, Tabs, TextArea, Input, Verdict, Select } from "../../os/ui/kit";
import { BitcoinIcon } from "./icon";
import { LabPayments } from "./LabPayments";
import { sameWalletUsers, useWallet } from "./store";
import { AddressText, PathExplainer, SeedPipeline, WordGrid } from "./widgets";

type Tab = "addresses" | "pipeline" | "sign" | "words" | "payments";

export function WalletApp({ setTitle }: AppProps) {
  const me = useProfile();
  const saved = useWallet((s) => s.wallets[me.id]);
  const [mode, setMode] = useState<"start" | "create" | "restore">("start");

  // Depend on the text only: setTitle is a new function on every render of the window.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setTitle(`Wallet — ${me.name}`), [me.name]);

  if (saved) return <WalletHome me={me} mnemonic={saved.mnemonic} restored={saved.restored} />;
  if (mode === "create") return <CreateFlow me={me} onCancel={() => setMode("start")} />;
  if (mode === "restore") return <RestoreFlow me={me} onCancel={() => setMode("start")} />;
  return (
    <div className="wallet wallet-start">
      <div className="wallet-start-hero">
        <span className="wallet-logo">
          <BitcoinIcon />
        </span>
        <h1>{me.name}'s Bitcoin wallet</h1>
        <p>
          Learn how <strong>12 ordinary words</strong> create Bitcoin keys, then try payments on a browser-only simulation.
          No real coins or network. Never enter a real wallet's seed words.
        </p>
      </div>
      <div className="wallet-start-choices">
        <button className="wallet-choice is-primary" onClick={() => setMode("create")}>
          <Icon.sparkle />
          <strong>Create a new wallet</strong>
          <span>Get 12 fresh words</span>
        </button>
        <button className="wallet-choice" onClick={() => setMode("restore")}>
          <Icon.restore />
          <strong>I already have 12 words</strong>
          <span>Restore a wallet from them</span>
        </button>
      </div>
      <DemoNote />
    </div>
  );
}

const DemoNote = () => (
  <p className="wallet-demo-note">
    <Icon.info /> Demo only. Never put real bitcoin on words you made or typed on a shared computer.
  </p>
);

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

function pickPositions(): number[] {
  const all = Array.from({ length: 12 }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, 3).sort((a, b) => a - b);
}

function choicesFor(words: string[], pos: number): string[] {
  const set = new Set([words[pos]]);
  while (set.size < 4) set.add(wordlist[Math.floor(Math.random() * 2048)]);
  return [...set].sort();
}

function CreateFlow({ me, onCancel }: { me: Profile; onCancel(): void }) {
  const [mnemonic] = useState(() => newMnemonic());
  const words = mnemonic.split(" ");
  const [step, setStep] = useState<"show" | "check">("show");
  const [positions] = useState(pickPositions);
  const [choices] = useState(() => positions.map((p) => choicesFor(words, p)));
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const allRight = positions.every((p) => answers[p] === words[p]);

  const finish = () => {
    const w = deriveWallet(mnemonic, 1);
    useWallet.getState().save(me.id, { mnemonic, fingerprint: w.fingerprint, created: Date.now(), restored: false });
    os.emit({ type: "wallet:created", fingerprint: w.fingerprint });
    os.notify(`Wallet ${w.fingerprint} created`, { kind: "success" });
  };

  return (
    <div className="wallet wallet-flow">
      <header className="wallet-flow-head">
        <span className="wallet-steps">
          <span className={step === "show" ? "is-on" : "is-done"}>1 Write down</span>
          <span className={step === "check" ? "is-on" : ""}>2 Check</span>
        </span>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </header>
      {step === "show" ? (
        <>
          <h2>Your 12 seed words</h2>
          <div className="wallet-warning">
            <Icon.alert />
            <div>
              <strong>These 12 words are the wallet.</strong>
              <p>
                Anyone who sees them can take everything in it, from anywhere. Write them on paper, in order. Never type them
                into a website or a chat, never photograph them. Lose them and the money is gone.
              </p>
            </div>
          </div>
          <WordGrid mnemonic={mnemonic} />
          <p className="wallet-muted">Only show words you made for this lab. Lab payments have no value.</p>
          <footer className="wallet-flow-foot">
            <Button variant="primary" size="lg" onClick={() => setStep("check")} trailing={<Icon.arrowRight />}>
              I wrote them down
            </Button>
          </footer>
        </>
      ) : (
        <>
          <h2>Quick check</h2>
          <p className="wallet-muted">Pick the right word for each position, from your paper. (A real wallet does this too.)</p>
          <div className="wallet-quiz">
            {positions.map((p, i) => (
              <div key={p} className="wallet-quiz-row">
                <span className="wallet-quiz-n">Word #{p + 1}</span>
                <div className="wallet-quiz-opts">
                  {choices[i].map((c) => {
                    const chosen = answers[p] === c;
                    return (
                      <button
                        key={c}
                        className={`wallet-opt${chosen ? (c === words[p] ? " is-right" : " is-wrong") : ""}`}
                        onClick={() => setAnswers({ ...answers, [p]: c })}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <footer className="wallet-flow-foot">
            <Button variant="ghost" onClick={() => setStep("show")} icon={<Icon.back />}>
              Show the words again
            </Button>
            <Button variant="primary" size="lg" disabled={!allRight} onClick={finish}>
              Open my wallet
            </Button>
          </footer>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Restore                                                             */
/* ------------------------------------------------------------------ */

function RestoreFlow({ me, onCancel }: { me: Profile; onCancel(): void }) {
  const [words, setWords] = useState<string[]>(() => Array(12).fill(""));
  const phrase = normaliseMnemonic(words.join(" "));
  const filled = words.filter((w) => w.trim()).length;
  const problem = filled === 12 ? mnemonicProblem(phrase) : undefined;

  const setWord = (i: number, v: string) => {
    const parts = v.trim().split(/\s+/);
    if (parts.length > 1) {
      // Pasted several words: spread them over the boxes.
      const next = [...words];
      parts.forEach((p, k) => i + k < 12 && (next[i + k] = p.toLowerCase()));
      setWords(next);
    } else setWords(words.map((w, k) => (k === i ? v.toLowerCase().trim() : w)));
  };

  const onPaste = (i: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    const t = e.clipboardData.getData("text");
    if (/\s/.test(t.trim())) {
      e.preventDefault();
      setWord(i, t);
    }
  };

  const restore = () => {
    if (!isValidMnemonic(phrase)) return;
    const w = deriveWallet(phrase, 1);
    useWallet.getState().save(me.id, { mnemonic: phrase, fingerprint: w.fingerprint, created: Date.now(), restored: true });
    os.emit({ type: "wallet:restored", fingerprint: w.fingerprint });
    const twins = sameWalletUsers(w.fingerprint, me.id);
    os.notify(
      twins.length ? `Restored wallet ${w.fingerprint}: the same wallet as ${twins.join(", ")}` : `Restored wallet ${w.fingerprint}`,
      { kind: "success" },
    );
  };

  return (
    <div className="wallet wallet-flow">
      <header className="wallet-flow-head">
        <h2>Restore from 12 words</h2>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </header>
      <p className="wallet-muted">Use only words made for this lab, never a real seed. Type them in order or paste all 12 into the first box.</p>
      <datalist id="wallet-wordlist">
        {wordlist.map((w) => (
          <option key={w} value={w} />
        ))}
      </datalist>
      <ol className="wallet-restore-grid">
        {words.map((w, i) => {
          const bad = w && !wordlist.includes(w);
          return (
            <li key={i} className={bad ? "is-bad" : w ? "is-ok" : ""}>
              <span>{i + 1}</span>
              <input
                list="wallet-wordlist"
                value={w}
                onChange={(e) => setWord(i, e.target.value)}
                onPaste={onPaste(i)}
                spellCheck={false}
                autoComplete="off"
                aria-label={`Word ${i + 1}`}
              />
            </li>
          );
        })}
      </ol>
      {filled === 12 ? (
        problem ? (
          <Verdict ok={false} detail={problem}>
            These words don't form a valid seed
          </Verdict>
        ) : (
          <Verdict ok detail="The checksum in the last word matches.">
            Valid seed words
          </Verdict>
        )
      ) : (
        <p className="wallet-muted">{filled} of 12 words</p>
      )}
      <footer className="wallet-flow-foot">
        <span />
        <Button variant="primary" size="lg" disabled={filled !== 12 || !!problem} onClick={restore}>
          Restore wallet
        </Button>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The wallet                                                          */
/* ------------------------------------------------------------------ */

function WalletHome({ me, mnemonic, restored }: { me: Profile; mnemonic: string; restored: boolean }) {
  const keys = useMemo(() => deriveWallet(mnemonic, 5), [mnemonic]);
  const [tab, setTab] = useState<Tab>("addresses");
  const wallets = useWallet((s) => s.wallets);
  const twins = Object.entries(wallets)
    .filter(([u, w]) => u !== me.id && w.fingerprint === keys.fingerprint)
    .map(([u]) => u);

  return (
    <div className="wallet wallet-home">
      <header className="wallet-head">
        <span className="wallet-logo is-small">
          <BitcoinIcon />
        </span>
        <div className="wallet-head-main">
          <h2>{me.name}'s wallet</h2>
          <p>
            <span className="wallet-chip" title="Master key fingerprint">
              <Icon.fileKey /> {keys.fingerprint}
            </span>
            <span className="wallet-demo-badge">Demo · no network</span>
            {restored && <span className="wallet-muted">restored from words</span>}
          </p>
        </div>
      </header>
      {twins.length > 0 && (
        <div className="wallet-twins">
          <Icon.users /> Same words, same wallet: <strong>{twins.join(", ")}</strong> {twins.length === 1 ? "has" : "have"} the very
          same keys and addresses.
        </div>
      )}
      <Tabs<Tab>
        className="wallet-tabs"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "addresses", label: "Addresses & keys" },
          { id: "pipeline", label: "From words to address" },
          { id: "sign", label: "Sign a message" },
          { id: "words", label: "Seed words" },
          { id: "payments", label: "Lab payments" },
        ]}
      />
      <div className="wallet-body">
        {tab === "addresses" && <Addresses keys={keys} />}
        {tab === "pipeline" && <SeedPipeline mnemonic={mnemonic} />}
        {tab === "sign" && <SignTab keys={keys} />}
        {tab === "words" && <WordsTab me={me} keys={keys} />}
        {tab === "payments" && <LabPayments publicKey={keys.addresses[0].publicKeyHex} profile={me.id} />}
      </div>
    </div>
  );
}

function Addresses({ keys }: { keys: WalletKeys }) {
  const [open, setOpen] = useState<number | null>(0);
  const [reveal, setReveal] = useState(false);
  return (
    <div className="wallet-addresses">
      <p className="wallet-muted">
        Every address comes from the 12 words by following a path. Same words + same path = same key, in any wallet app.
      </p>
      <PathExplainer index={open ?? 0} />
      <div className="wallet-addr-toolbar">
        <h3>Receive addresses</h3>
        <label className="wallet-reveal">
          <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
          Show private keys
        </label>
      </div>
      {reveal && (
        <Callout tone="warn" title="Private keys on screen">
          Each private key alone can spend from its address. The 12 words can make all of them.
        </Callout>
      )}
      <ul className="wallet-addr-list">
        {keys.addresses.map((a) => (
          <li key={a.index} className={open === a.index ? "is-open" : ""}>
            <button className="wallet-addr-row" onClick={() => setOpen(open === a.index ? null : a.index)}>
              <span className="wallet-addr-i">#{a.index}</span>
              <AddressText address={a.address} />
              <code className="wallet-addr-path">{a.path}</code>
              <Icon.chevronDown />
            </button>
            {open === a.index && (
              <div className="wallet-addr-detail">
                <div className="wallet-addr-copy">
                  <span>Address</span>
                  <code>{a.address}</code>
                  <CopyButton text={a.address} />
                </div>
                <Hash label="Public key (safe to share)" value={a.publicKeyHex} />
                {reveal ? (
                  <>
                    <Hash label="Private key (hex)" value={a.privateKeyHex} tone="bad" />
                    <div className="wallet-addr-copy is-secret">
                      <span>Private key (WIF)</span>
                      <code>{a.wif}</code>
                      <CopyButton text={a.wif} />
                    </div>
                  </>
                ) : (
                  <button className="wallet-hidden-key" onClick={() => setReveal(true)}>
                    <Icon.lock /> Private key hidden. Click to show.
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SignTab({ keys }: { keys: WalletKeys }) {
  const [idx, setIdx] = useState(0);
  const [message, setMessage] = useState("I own this address. — Cyberswaraj, 29 Nov 2026");
  const [signature, setSignature] = useState("");
  const [v, setV] = useState({ address: "", message: "", signature: "" });
  const [result, setResult] = useState<ReturnType<typeof verifyMessage> | undefined>();
  const a = keys.addresses[idx];

  const updateVerifier = (patch: Partial<typeof v>) => {
    setV((current) => ({ ...current, ...patch }));
    setResult(undefined);
  };

  const sign = () => {
    const sig = signMessage(message, fromHex(a.privateKeyHex));
    setSignature(sig);
    updateVerifier({ address: a.address, message, signature: sig });
    os.emit({ type: "wallet:signed", address: a.address });
  };

  const verify = () => {
    const r = verifyMessage(v.address, v.message, v.signature);
    setResult(r);
    os.emit({ type: "custom", name: "wallet:verified", data: { ok: r.ok, address: v.address } });
  };

  return (
    <div className="wallet-sign">
      <section className="wallet-panel">
        <h3>
          <Icon.pencil /> Sign
        </h3>
        <label className="kit-field">
          <span className="kit-field-label">With the key of address</span>
          <Select value={idx} onChange={(e) => setIdx(Number(e.target.value))}>
            {keys.addresses.map((x) => (
              <option key={x.index} value={x.index}>
                #{x.index} {x.address.slice(0, 14)}…{x.address.slice(-6)}
              </option>
            ))}
          </Select>
        </label>
        <label className="kit-field">
          <span className="kit-field-label">Message</span>
          <TextArea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
        <Button variant="primary" onClick={sign} disabled={!message}>
          Sign with private key #{idx}
        </Button>
        {signature && (
          <div className="wallet-sig-out">
            <span className="kit-field-label">Signature (base64, 65 bytes)</span>
            <div className="wallet-addr-copy">
              <code>{signature}</code>
              <CopyButton text={signature} />
            </div>
          </div>
        )}
        <p className="wallet-muted wallet-small">
          Format: Bitcoin “signed message” (BIP-137), the one Electrum, Sparrow and hardware wallets use. ECDSA on the secp256k1
          curve, over a double SHA-256 of the message with a “Bitcoin Signed Message” prefix.
        </p>
      </section>
      <section className="wallet-panel">
        <h3>
          <Icon.shield /> Verify
        </h3>
        <p className="wallet-muted wallet-small">Anyone can check it with just the address: no private key needed. Try changing one letter.</p>
        <label className="kit-field">
          <span className="kit-field-label">Address</span>
          <Input mono value={v.address} onChange={(e) => updateVerifier({ address: e.target.value })} placeholder="bc1q…" />
        </label>
        <label className="kit-field">
          <span className="kit-field-label">Message</span>
          <TextArea rows={3} value={v.message} onChange={(e) => updateVerifier({ message: e.target.value })} />
        </label>
        <label className="kit-field">
          <span className="kit-field-label">Signature</span>
          <TextArea mono rows={2} value={v.signature} onChange={(e) => updateVerifier({ signature: e.target.value })} />
        </label>
        <Button onClick={verify} disabled={!v.address || !v.signature}>
          Verify
        </Button>
        {result &&
          (result.ok ? (
            <Verdict ok detail="The public key inside the signature hashes to this address.">
              Valid: signed by the owner of this address
            </Verdict>
          ) : (
            <Verdict ok={false} detail={result.reason}>
              Not valid
            </Verdict>
          ))}
      </section>
    </div>
  );
}

function WordsTab({ me, keys }: { me: Profile; keys: WalletKeys }) {
  const [show, setShow] = useState(false);
  const forget = async () => {
    const ok = await dialog.confirm({
      title: "Forget this wallet?",
      body: "The words are deleted from this user. With the words written down you can restore it any time.",
      confirmLabel: "Forget wallet",
      danger: true,
    });
    if (ok) useWallet.getState().forget(me.id);
  };
  return (
    <div className="wallet-wordstab">
      <div className="wallet-warning">
        <Icon.alert />
        <div>
          <strong>The 12 words are every key on the other tabs, in a form you can write down.</strong>
          <p>Restore them on another user (or in a real wallet app like Sparrow) and you get fingerprint {keys.fingerprint} and the same addresses.</p>
        </div>
      </div>
      <div className="wallet-words-wrap">
        <WordGrid mnemonic={keys.mnemonic} blur={!show} />
        {!show && (
          <button className="wallet-words-cover" onClick={() => setShow(true)}>
            <Icon.lock /> Click to show the words
          </button>
        )}
      </div>
      <div className="wallet-words-actions">
        {show && (
          <Button variant="ghost" onClick={() => setShow(false)}>
            Hide
          </Button>
        )}
        {show && <CopyButton text={keys.mnemonic} label="Copy words" />}
        <span className="kit-grow" />
        <Button variant="danger" onClick={forget} icon={<Icon.trash />}>
          Forget this wallet
        </Button>
      </div>
      <details className="wallet-advanced">
        <summary>Advanced: the account's extended public key</summary>
        <p className="wallet-muted wallet-small">
          The xpub of m/84'/0'/0' can make every address of the account, but no private key. Watch-only wallets use it.
        </p>
        <code className="wallet-xpub">{keys.accountXpub}</code>
      </details>
    </div>
  );
}
