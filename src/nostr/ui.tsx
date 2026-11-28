import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { useWallet } from "../apps/wallet/store";
import { verifyNostrEvent, type NostrEvent } from "../crypto/wallet";
import { os, useProfile } from "../os/api";
import { Badge, Button, Callout, CopyButton, Field, Input, Verdict } from "../os/ui/kit";
import { SUGGESTED_RELAYS } from "./config";
import { kindName, serialiseForId } from "./events";
import { generateIdentity, identityFromSeed, importIdentity, setMyRelays, useMyKeys, useMyRelays } from "./identity";
import { parseRelayAddress, RELAY_ADDRESS_HELP } from "./relay-address";
import { useRelayLog, type Frame } from "./pool";
import "./ui.css";

/*
 * Building blocks shared by the Nostr clients (Chirp, flock.lab, Relay Inspector): identity setup, relay list,
 * raw event JSON with id/signature checks, and the live frame log. Same identity and relays in every client.
 */

/** Shown by a client when the user has no Nostr identity yet: generate, import an nsec, or derive from seed words. */
export function IdentitySetup({ client }: { client: string }) {
  const me = useProfile();
  const wallet = useWallet((s) => s.wallets[me.id]);
  const [nsec, setNsec] = useState("");
  const [error, setError] = useState("");
  const done = (npub: string) => os.notify(`Nostr identity ready: ${npub.slice(0, 16)}…`, { kind: "success" });
  return (
    <div className="nostrui-setup">
      <h3>Your Nostr identity</h3>
      <p>
        On Nostr you are a key pair. Every app ({client} included) uses the same keys, so whatever you set up here
        works in all the Nostr apps in this lab.
      </p>
      <div className="nostrui-row">
        <Button variant="primary" onClick={() => done(generateIdentity().npub)}>
          Create a new key pair
        </Button>
        {wallet && <Button onClick={() => done(identityFromSeed(wallet.mnemonic).npub)}>Use my wallet's 12 words</Button>}
      </div>
      <Field label="…or import a private key (nsec)" error={error}>
        <div className="nostrui-row">
          <Input mono type="password" placeholder="nsec1…" value={nsec} onChange={(e) => setNsec(e.target.value)} />
          <Button
            onClick={() => {
              try {
                done(importIdentity(nsec).npub);
                setNsec("");
                setError("");
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            Import
          </Button>
        </div>
      </Field>
      <Callout tone="warn">These keys live in this browser only. Don't import a key you use for real.</Callout>
    </div>
  );
}

/** Your npub with copy, for profile pages and settings. */
export function MyNpub() {
  const keys = useMyKeys();
  if (!keys) return null;
  return (
    <div className="nostrui-npub">
      <code>{keys.npub}</code>
      <CopyButton text={keys.npub} />
    </div>
  );
}

const statusTone = { open: "ok", connecting: "highlight", closed: "neutral", error: "bad" } as const;

/** Edit the user's relay list (shared by all clients). */
export function RelayEditor() {
  const relays = useMyRelays();
  const status = useRelayLog((s) => s.status);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const add = (u: string) => {
    const address = parseRelayAddress(u);
    if (!address) return setError(RELAY_ADDRESS_HELP);
    if (relays.some((r) => r.url === address)) return setError("That relay is already in your list.");
    setMyRelays([...relays, { url: address, read: true, write: true }]);
    setUrl("");
    setError("");
  };
  return (
    <div className="nostrui-relays">
      <table>
        <thead>
          <tr>
            <th>Relay</th>
            <th>Read</th>
            <th>Write</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {relays.map((r, i) => {
            const st = status[r.url];
            const update = (patch: Partial<typeof r>) => setMyRelays(relays.map((x, j) => (j === i ? { ...x, ...patch } : x)));
            return (
              <tr key={r.url}>
                <td className="nostrui-mono">{r.url}</td>
                <td>
                  <input type="checkbox" checked={r.read} onChange={(e) => update({ read: e.target.checked })} />
                </td>
                <td>
                  <input type="checkbox" checked={r.write} onChange={(e) => update({ write: e.target.checked })} />
                </td>
                <td>{st ? <Badge tone={statusTone[st]}>{st}</Badge> : <Badge>not used yet</Badge>}</td>
                <td>
                  <Button size="sm" variant="ghost" onClick={() => setMyRelays(relays.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="nostrui-row">
        <Input mono placeholder="wss://relay.example.com" value={url} aria-invalid={!!error} onChange={(e) => { setUrl(e.target.value); setError(""); }} onKeyDown={(e) => e.key === "Enter" && add(url)} />
        <Button onClick={() => add(url)}>Add relay</Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p className="nostrui-muted">
        Suggestions:{" "}
        {SUGGESTED_RELAYS.filter((s) => !relays.some((r) => r.url === s)).map((s) => (
          <button key={s} className="nostrui-link" onClick={() => add(s)}>
            {s.replace("wss://", "")}
          </button>
        ))}
      </p>
    </div>
  );
}

/** Pretty JSON with keys coloured; long hex values wrap. */
export function Json({ value }: { value: unknown }) {
  const text = useMemo(() => JSON.stringify(value, null, 2), [value]);
  const html = useMemo(
    () =>
      text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/("(?:\\.|[^"\\])*")(\s*:)?|\b(-?\d+(?:\.\d+)?)\b|\b(true|false|null)\b/g, (m, str, colon, num, lit) => {
          if (str) return colon ? `<span class="nostrui-jkey">${str}</span>${colon}` : `<span class="nostrui-jstr">${str}</span>`;
          if (num) return `<span class="nostrui-jnum">${num}</span>`;
          if (lit) return `<span class="nostrui-jlit">${lit}</span>`;
          return m;
        }),
    [text],
  );
  return <pre className="nostrui-json" dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * The raw event as relays store it, with a "check it yourself" panel: recompute the id (SHA-256 of the
 * serialised array) and verify the Schnorr signature against the pubkey.
 */
export function EventJson({ event, client }: { event: NostrEvent; client: string }) {
  const [check, setCheck] = useState<{ serialised: string; id: string; idOk: boolean; sigOk: boolean } | null>(null);
  useEffect(() => {
    os.emit({ type: "nostr:viewed", client, what: "json", pubkey: event.pubkey, mine: false });
  }, [event.id, client, event.pubkey]);
  const run = () => {
    const serialised = serialiseForId(event);
    const id = bytesToHex(sha256(utf8ToBytes(serialised)));
    const sigOk = verifyNostrEvent(event);
    setCheck({ serialised, id, idOk: id === event.id, sigOk });
    os.emit({ type: "nostr:verified", client, id: event.id, ok: id === event.id && sigOk });
  };
  return (
    <div className="nostrui-event">
      <div className="nostrui-row">
        <Badge tone="highlight">kind {event.kind}</Badge>
        <span className="nostrui-muted">{kindName(event.kind)}</span>
        <span className="kit-grow" />
        <CopyButton text={JSON.stringify(event)} label="Copy JSON" />
        <Button size="sm" onClick={run}>
          Check id and signature
        </Button>
      </div>
      <Json value={event} />
      {check && (
        <div className="nostrui-check">
          <p className="nostrui-muted">id = SHA-256 of this exact text:</p>
          <pre className="nostrui-json">{check.serialised}</pre>
          <Verdict ok={check.idOk} detail={<code>{check.id}</code>}>
            {check.idOk ? "The id matches: the content wasn't changed" : "The id does NOT match the content"}
          </Verdict>
          <Verdict ok={check.sigOk}>
            {check.sigOk ? "Signature valid: only the owner of this pubkey could have made it" : "Signature invalid"}
          </Verdict>
        </div>
      )}
    </div>
  );
}

const frameLabel = (f: Frame) => String(f.data[0]);

/** Live log of NIP-01 frames over the WebSocket(s). Optionally only one client's frames. */
export function FrameLog({ client, height = 260 }: { client?: string; height?: number }) {
  const frames = useRelayLog((s) => s.frames);
  const shown = useMemo(() => frames.filter((f) => !client || f.client === client || f.data[0] === "NOTICE").slice(-300), [frames, client]);
  const [open, setOpen] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [shown.length]);
  return (
    <div className="nostrui-frames" style={{ height }} ref={box}>
      {shown.length === 0 && <p className="nostrui-muted">Nothing sent yet. Messages to and from relays will show up here.</p>}
      {shown.map((f) => (
        <div key={f.seq} className={`nostrui-frame is-${f.dir}`} onClick={() => setOpen(open === f.seq ? null : f.seq)}>
          <span className="nostrui-frame-dir">{f.dir === "out" ? "→" : "←"}</span>
          <span className={`nostrui-frame-type is-${frameLabel(f).toLowerCase()}`}>{frameLabel(f)}</span>
          <span className="nostrui-frame-relay">{f.relay.replace(/^wss?:\/\//, "")}</span>
          <span className="nostrui-frame-body">{open === f.seq ? null : JSON.stringify(f.data.slice(1)).slice(0, 160)}</span>
          {open === f.seq && (
            <div className="nostrui-frame-open" onClick={(e) => e.stopPropagation()}>
              <Json value={f.data} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Small "Advanced" switch clients put in their toolbar; emits nostr:advanced. */
export function AdvancedToggle({ client, on, onChange }: { client: string; on: boolean; onChange(on: boolean): void }) {
  return (
    <label className="nostrui-advanced" title="Show what happens underneath: filters, raw events, relay messages">
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          onChange(e.target.checked);
          os.emit({ type: "nostr:advanced", client, on: e.target.checked });
        }}
      />
      <span>Advanced</span>
    </label>
  );
}

/** Wraps a client: shows IdentitySetup until the user has keys. */
export function NeedsIdentity({ client, children }: { client: string; children: ReactNode }) {
  const keys = useMyKeys();
  return keys ? <>{children}</> : <IdentitySetup client={client} />;
}
