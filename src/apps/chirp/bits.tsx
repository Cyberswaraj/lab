import { useEffect, useState, type ReactNode } from "react";
import { isLabUrl } from "../../hosting/namespace";
import { displayName, useProfileMeta } from "../../nostr/events";
import { nip19Decode, shortNpub } from "../../nostr/nip19";
import type { PublishResult } from "../../nostr/pool";
import { useChirp } from "./state";

/* Small shared pieces: avatar, name, linkified content, per-relay publish results. */

const TONES = ["accent", "highlight", "ok", "bad", "strong"] as const;

export function Avatar({ pubkey, size = 40 }: { pubkey: string; size?: number }) {
  const meta = useProfileMeta(pubkey);
  const [broken, setBroken] = useState(false);
  const pic = meta?.picture?.trim();
  useEffect(() => {
    setBroken(false);
  }, [pic]);
  const tone = TONES[parseInt(pubkey.slice(0, 2), 16) % TONES.length];
  const letter = (displayName(meta, "").trim()[0] ?? pubkey[0] ?? "?").toUpperCase();
  const style = { width: size, height: size, fontSize: size * 0.42 };
  if (pic && /^https?:\/\//.test(pic) && !isLabUrl(pic) && !broken)
    return <img className="chirp-avatar" style={style} src={pic} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  return (
    <span className={`chirp-avatar is-${tone}`} style={style} aria-hidden="true">
      {letter}
    </span>
  );
}

/** Display name of a pubkey (falls back to the short npub). */
export function useName(pubkey: string) {
  const meta = useProfileMeta(pubkey);
  return displayName(meta, shortNpub(pubkey));
}

export function NameLink({ pubkey, className }: { pubkey: string; className?: string }) {
  const { open } = useChirp();
  const name = useName(pubkey);
  return (
    <button type="button" className={`chirp-namelink ${className ?? ""}`} onClick={() => open({ type: "profile", pubkey })}>
      {name}
    </button>
  );
}

function Mention({ pubkey }: { pubkey: string }) {
  const { open } = useChirp();
  const name = useName(pubkey);
  return (
    <button type="button" className="chirp-mention" onClick={() => open({ type: "profile", pubkey })}>
      @{name}
    </button>
  );
}

const TOKEN = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])|nostr:((?:npub|nprofile|note|nevent)1[02-9ac-hj-np-z]+)/gi;

/** Note text with links and nostr: mentions. */
export function Content({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    if (m[1] && isLabUrl(m[1])) {
      out.push(m[1]); // lab-only hostnames are not native navigation targets
    } else if (m[1]) {
      out.push(
        <a key={i} href={m[1]} target="_blank" rel="noreferrer noopener" className="chirp-link">
          {m[1].replace(/^https?:\/\//, "").slice(0, 60)}
        </a>,
      );
    } else {
      let node: ReactNode = <code key={i}>{m[0].slice(0, 24)}…</code>;
      try {
        const d = nip19Decode(m[2]);
        if (d.type === "npub" || d.type === "nprofile") node = <Mention key={i} pubkey={d.hex} />;
      } catch {
        /* leave as code */
      }
      out.push(node);
    }
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <div className="chirp-content">{out}</div>;
}

/** Which relays accepted an event; hides itself after a while. */
export function PublishResults({ results, onDone, sticky }: { results: PublishResult[]; onDone?(): void; sticky?: boolean }) {
  useEffect(() => {
    if (sticky) return;
    const t = setTimeout(() => onDone?.(), 7000);
    return () => clearTimeout(t);
  }, [results, onDone, sticky]);
  const ok = results.filter((r) => r.ok).length;
  return (
    <div className="chirp-results" role="status">
      <strong className={ok ? "is-ok" : "is-bad"}>
        {results.length === 0 ? "No write relays: add one in Settings." : `Accepted by ${ok} of ${results.length} relay${results.length === 1 ? "" : "s"}`}
      </strong>
      <ul>
        {results.map((r) => (
          <li key={r.relay} className={r.ok ? "is-ok" : "is-bad"}>
            <span>{r.ok ? "✓" : "✕"}</span>
            <code>{r.relay.replace(/^wss?:\/\//, "")}</code>
            {r.message && <em>{r.message}</em>}
          </li>
        ))}
      </ul>
    </div>
  );
}
