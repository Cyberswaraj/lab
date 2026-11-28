import { useEffect, useMemo, useState } from "react";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { verifyNostrEvent, type NostrEvent } from "../../crypto/wallet";
import { kindName, serialiseForId } from "../../nostr/events";
import { signAsMe, useMyKeys } from "../../nostr/identity";
import { publish, type PublishResult } from "../../nostr/pool";
import { Json } from "../../nostr/ui";
import { os } from "../../os/api";
import { Badge, Button, Callout, Hash, Input, TextArea, Verdict } from "../../os/ui/kit";
import { CLIENT, useRelayChoice } from "./state";

/*
 * Publish: write a raw event, see the unsigned event and its id (SHA-256 of the serialised array), sign it,
 * send it and read each relay's OK. "Tamper" changes one character after signing so relays reject it.
 */

const sha = (s: string) => bytesToHex(sha256(utf8ToBytes(s)));

function parseTags(text: string): { tags: string[][]; error: string } {
  try {
    const v = JSON.parse(text || "[]");
    if (!Array.isArray(v) || !v.every((t) => Array.isArray(t) && t.length > 0 && t.every((x) => typeof x === "string")))
      return { tags: [], error: 'Tags are a list of lists of strings, like [["t", "nostr"], ["p", "<hex pubkey>"]]' };
    return { tags: v, error: "" };
  } catch (e) {
    return { tags: [], error: `Not valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Change one character in the middle of the content (or add one if it's empty). */
export function tamper(ev: NostrEvent): NostrEvent {
  const c = ev.content;
  if (!c) return { ...ev, content: "!" };
  const i = Math.floor(c.length / 2);
  const ch = c[i] === "x" ? "y" : "x";
  return { ...ev, content: c.slice(0, i) + ch + c.slice(i + 1) };
}

function Results({ results }: { results: PublishResult[] | null }) {
  if (!results) return null;
  if (!results.length) return <Callout tone="warn">No relay ticked on the left.</Callout>;
  return (
    <div className="inspector-okays">
      {results.map((r) => (
        <Verdict key={r.relay} ok={r.ok} detail={r.ack ? <code>{JSON.stringify(r.ack)}</code> : "No OK frame was received."}>
          {r.relay.replace(/^wss?:\/\//, "")}: {r.ack ? (r.ok ? "accepted" : "rejected") : "no acknowledgement"}
          {r.message ? ` (${r.message})` : ""}
        </Verdict>
      ))}
    </div>
  );
}

export function PublishPanel() {
  const keys = useMyKeys()!;
  const { selected } = useRelayChoice();
  const [kind, setKind] = useState("1");
  const [content, setContent] = useState("Hello from the Relay Inspector!");
  const [tagsText, setTagsText] = useState('[["t", "lab"]]');
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [signed, setSigned] = useState<NostrEvent | null>(null);
  const [tampered, setTampered] = useState<NostrEvent | null>(null);
  const [sent, setSent] = useState<PublishResult[] | null>(null);
  const [sentBad, setSentBad] = useState<PublishResult[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (signed) return;
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, [signed]);

  const { tags, error: tagError } = useMemo(() => parseTags(tagsText), [tagsText]);
  const kindNum = /^\d+$/.test(kind) ? Number(kind) : NaN;
  const kindOk = Number.isInteger(kindNum) && kindNum >= 0 && kindNum <= 65535;
  const unsigned = { pubkey: keys.pubkeyHex, created_at: now, kind: kindOk ? kindNum : 0, tags, content };
  const serialised = serialiseForId(unsigned);

  const edit = (fn: () => void) => {
    fn();
    setSigned(null);
    setTampered(null);
    setSent(null);
    setSentBad(null);
  };

  const sign = () => {
    const ev = signAsMe(kindNum, content, tags);
    setSigned(ev);
    setTampered(null);
    setSent(null);
    setSentBad(null);
  };

  const send = async (ev: NostrEvent, bad: boolean) => {
    setBusy(true);
    try {
      const res = await publish({ client: CLIENT, event: ev, relays: selected });
      (bad ? setSentBad : setSent)(res);
      if (bad && res.some((r) => r.ack?.[2] === false)) os.emit({ type: "nostr:tamper-rejected", pubkey: ev.pubkey });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inspector-publish">
      <section className="inspector-step">
        <h3>
          <span className="inspector-stepno">1</span> Write the event
        </h3>
        <div className="inspector-grid2 is-narrowfirst">
          <label className="inspector-field">
            <span className="inspector-label">kind</span>
            <Input mono type="number" min={0} value={kind} onChange={(e) => edit(() => setKind(e.target.value))} />
            <span className="inspector-muted">{kindOk ? kindName(kindNum) : "a whole number 0-65535"}</span>
          </label>
          <label className="inspector-field">
            <span className="inspector-label">tags (JSON)</span>
            <Input mono value={tagsText} onChange={(e) => edit(() => setTagsText(e.target.value))} />
            {tagError ? <span className="inspector-error">{tagError}</span> : <span className="inspector-muted">{tags.length} tag(s)</span>}
          </label>
        </div>
        <label className="inspector-field">
          <span className="inspector-label">content</span>
          <TextArea value={content} rows={3} onChange={(e) => edit(() => setContent(e.target.value))} />
        </label>
        {(kindNum === 0 || kindNum === 3) && (
          <Callout tone="warn">
            Kind {kindNum} replaces your whole {kindNum === 0 ? "profile" : "follow list"} in every app. Sending this overwrites it.
          </Callout>
        )}
      </section>

      <section className="inspector-step">
        <h3>
          <span className="inspector-stepno">2</span> The unsigned event and its id
        </h3>
        <p className="inspector-muted">The id is the SHA-256 of this exact text (NIP-01):</p>
        <pre className="inspector-pre">{signed ? serialiseForId(signed) : serialised}</pre>
        <Hash label="id" value={signed ? signed.id : sha(serialised)} />
        {!signed && (
          <Button variant="primary" disabled={!kindOk || !!tagError} onClick={sign}>
            Sign with my key
          </Button>
        )}
      </section>

      {signed && (
        <section className="inspector-step">
          <h3>
            <span className="inspector-stepno">3</span> Signed
          </h3>
          <Verdict ok={sha(serialiseForId(signed)) === signed.id} detail="Recomputed just now from the fields above.">
            id = sha256(serialised event)
          </Verdict>
          <Hash label="sig" value={signed.sig} group={16} />
          <p className="inspector-muted">The signature is a Schnorr signature of the id, made with your private key. Anyone can check it with your pubkey.</p>
          <Json value={signed} />
          <div className="inspector-row">
            <Button variant="primary" disabled={busy} onClick={() => void send(signed, false)}>
              Send to {selected.length} relay{selected.length === 1 ? "" : "s"}
            </Button>
            <Button variant="danger" disabled={!!tampered} onClick={() => setTampered(tamper(signed))}>
              Tamper
            </Button>
            <Button variant="ghost" onClick={() => edit(() => setNow(Math.floor(Date.now() / 1000)))}>
              Start over
            </Button>
          </div>
          <Results results={sent} />
        </section>
      )}

      {signed && tampered && (
        <section className="inspector-step is-bad">
          <h3>
            <span className="inspector-stepno">4</span> Tampered copy <Badge tone="bad">one character changed</Badge>
          </h3>
          <p className="inspector-muted">
            Content was <code>{JSON.stringify(signed.content)}</code>, now <code>{JSON.stringify(tampered.content)}</code>. The id and signature were not changed.
          </p>
          <Hash label="sha256 now" value={sha(serialiseForId(tampered))} compare={tampered.id} tone="bad" />
          <Verdict ok={verifyNostrEvent(tampered)}>{verifyNostrEvent(tampered) ? "Still valid?!" : "The id no longer matches the content, so the signature doesn't cover it"}</Verdict>
          <Button variant="danger" disabled={busy} onClick={() => void send(tampered, true)}>
            Send the tampered event anyway
          </Button>
          <Results results={sentBad} />
          {sentBad?.some((r) => r.ack?.[2] === false) && <Callout tone="ok">The changed event failed the local id check, and a relay replied that it did not accept it.</Callout>}
        </section>
      )}
    </div>
  );
}
