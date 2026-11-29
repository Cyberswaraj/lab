import { useState, type ReactNode } from "react";
import type { NostrEvent } from "../../crypto/wallet";
import { isLabUrl } from "../../hosting/namespace";
import { displayName, publishNote, setFollow, timeAgo, useProfileMeta, type ProfileMeta } from "../../nostr/events";
import { useMyKeys } from "../../nostr/identity";
import { nip19Decode, noteEncode, npubEncode, shortNpub } from "../../nostr/nip19";
import { EventJson } from "../../nostr/ui";
import { os } from "../../os/api";
import { CLIENT, countReplies, useFlock, useMyFollows, type ThreadNode } from "./data";

/* Building blocks of flock.swaraj: avatars, names, note text, posts, nested threads, person cards, compose. */

export const profileHref = (pubkey: string) => `/p/${npubEncode(pubkey)}`;
export const noteHref = (id: string) => `/e/${noteEncode(id)}`;

const HUES = [18, 42, 160, 200, 260, 320];
const hueOf = (pubkey: string) => HUES[parseInt(pubkey.slice(0, 2), 16) % HUES.length];

/** Profile picture, or a coloured initial when there is none (or it fails to load). */
export function Face({ pubkey, size = 40, meta }: { pubkey: string; size?: number; meta?: ProfileMeta }) {
  const cached = useProfileMeta(pubkey);
  const m = meta ?? cached;
  const [broken, setBroken] = useState<string | null>(null);
  const pic = m?.picture?.trim();
  const style = { width: size, height: size, fontSize: size * 0.42 };
  if (pic && broken !== pic && !isLabUrl(pic))
    return <img className="flock-face" style={style} src={pic} alt="" referrerPolicy="no-referrer" onError={() => setBroken(pic)} />;
  const name = displayName(m, "");
  return (
    <span className="flock-face is-letter" style={{ ...style, background: `hsl(${hueOf(pubkey)} 45% 82%)`, color: `hsl(${hueOf(pubkey)} 50% 28%)` }} aria-hidden="true">
      {(name[0] ?? npubEncode(pubkey)[5]).toUpperCase()}
    </span>
  );
}

export function Name({ pubkey, link = true }: { pubkey: string; link?: boolean }) {
  const meta = useProfileMeta(pubkey);
  const n = displayName(meta, shortNpub(pubkey));
  return link ? (
    <a className="flock-name" href={profileHref(pubkey)}>
      {n}
    </a>
  ) : (
    <span className="flock-name">{n}</span>
  );
}

/** Note text with nostr: mentions, #hashtags and links made clickable (inside the site). */
export function NoteText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const re = /(nostr:(?:npub|nprofile|note|nevent)1[02-9ac-hj-np-z]+)|(#[\p{L}\p{N}_]+)|(https?:\/\/[^\s]+)/gu;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) parts.push(text.slice(last, m.index));
    if (m[1]) {
      try {
        const d = nip19Decode(m[1].slice(6));
        if (d.type === "npub" || d.type === "nprofile")
          parts.push(
            <span key={i++} className="flock-mention">
              @<Name pubkey={d.hex} />
            </span>,
          );
        else if (d.type === "note" || d.type === "nevent")
          parts.push(
            <a key={i++} className="flock-link" href={noteHref(d.hex)}>
              {m[1].slice(6, 18)}…
            </a>,
          );
        else parts.push(m[1]);
      } catch {
        parts.push(m[1]);
      }
    } else if (m[2]) {
      parts.push(
        <a key={i++} className="flock-link" href={`/search?q=${encodeURIComponent(m[2])}`}>
          {m[2]}
        </a>,
      );
    } else if (m[3]) {
      parts.push(
        <span key={i++} className="flock-url" title="Links to the real web don't open inside the lab">
          {m[3]}
        </span>,
      );
    }
    last = m.index! + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <div className="flock-text">{parts}</div>;
}

/** One post. `compact` = inside a thread. */
export function Post({ ev, focus, onReply, children }: { ev: NostrEvent; focus?: boolean; onReply?(ev: NostrEvent): void; children?: ReactNode }) {
  const advanced = useFlock((s) => s.advanced);
  const [source, setSource] = useState(false);
  return (
    <article className={`flock-post${focus ? " is-focus" : ""}`}>
      <a href={profileHref(ev.pubkey)} className="flock-post-face">
        <Face pubkey={ev.pubkey} size={36} />
      </a>
      <div className="flock-post-main">
        <header className="flock-post-head">
          <Name pubkey={ev.pubkey} />
          <a className="flock-post-time" href={noteHref(ev.id)} title={new Date(ev.created_at * 1000).toLocaleString()}>
            {timeAgo(ev.created_at)}
          </a>
        </header>
        <NoteText text={ev.content} />
        <footer className="flock-post-actions">
          {onReply && (
            <button className="flock-act" onClick={() => onReply(ev)}>
              Reply
            </button>
          )}
          <a className="flock-act" href={noteHref(ev.id)}>
            Open thread
          </a>
          {advanced && (
            <button className={`flock-act is-source${source ? " is-on" : ""}`} onClick={() => setSource(!source)}>
              {source ? "Hide source" : "View source"}
            </button>
          )}
        </footer>
        {advanced && source && (
          <div className="flock-source">
            <EventJson event={ev} client={CLIENT} />
          </div>
        )}
        {children}
      </div>
    </article>
  );
}

/** A thread: the root post with replies nested under the note they answer (NIP-10 e tags). */
export function Thread({ node, focusId, onReply, depth = 0, collapseAfter }: { node: ThreadNode; focusId?: string; onReply?(ev: NostrEvent): void; depth?: number; collapseAfter?: number }) {
  const [open, setOpen] = useState(collapseAfter === undefined);
  const shown = open ? node.children : node.children.slice(0, collapseAfter);
  const hidden = node.children.length - shown.length;
  return (
    <Post ev={node.ev} focus={node.ev.id === focusId} onReply={onReply}>
      {shown.length > 0 && (
        <div className={`flock-replies${depth >= 3 ? " is-flat" : ""}`}>
          {shown.map((c) => (
            <Thread key={c.ev.id} node={c} focusId={focusId} onReply={onReply} depth={depth + 1} />
          ))}
        </div>
      )}
      {hidden > 0 && (
        <button className="flock-more" onClick={() => setOpen(true)}>
          Show {hidden} more {hidden === 1 ? "reply" : "replies"} ({countReplies(node)} in this thread)
        </button>
      )}
    </Post>
  );
}

/** Follow / unfollow (kind 3: the whole list is re-published with one p tag added or removed). */
export function FollowButton({ pubkey }: { pubkey: string }) {
  const keys = useMyKeys();
  const { follows, loaded } = useMyFollows();
  const [busy, setBusy] = useState(false);
  if (!keys || keys.pubkeyHex === pubkey) return null;
  const following = follows.includes(pubkey);
  const toggle = async () => {
    setBusy(true);
    try {
      const { event, results } = await setFollow(CLIENT, keys.pubkeyHex, pubkey, !following);
      const ok = results.filter((r) => r.ok).length;
      if (!ok) throw new Error(results[0]?.message || "no relay to write to");
      useFlock.setState((s) => ({ follows: { ...s.follows, [keys.pubkeyHex]: event } }));
    } catch (e) {
      os.notify(`Couldn't update your follow list: ${e instanceof Error ? e.message : String(e)}`, { kind: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className={`flock-follow${following ? " is-following" : ""}`} disabled={busy || !loaded} onClick={toggle}>
      {busy ? "Saving…" : following ? "Following" : "Follow"}
    </button>
  );
}

/** Card for the People view. */
export function PersonCard({ pubkey, note, compact }: { pubkey: string; note?: ReactNode; compact?: boolean }) {
  const meta = useProfileMeta(pubkey);
  if (compact)
    return (
      <div className="flock-card is-compact">
        <a href={profileHref(pubkey)} className="flock-card-face">
          <Face pubkey={pubkey} size={48} />
        </a>
        <div className="flock-card-body">
          <Name pubkey={pubkey} />
          {meta?.nip05 && <span className="flock-nip05">{meta.nip05}</span>}
          {(meta?.name || meta?.display_name) && <span className="flock-npub">{shortNpub(pubkey)}</span>}
          {note && <span className="flock-card-note">{note}</span>}
        </div>
      </div>
    );
  const banner = meta?.banner?.trim().replace(/"/g, "");
  return (
    <div className="flock-card">
      <div className="flock-card-banner" style={banner && !isLabUrl(banner) ? { backgroundImage: `url("${banner}")` } : { background: `linear-gradient(120deg, hsl(${hueOf(pubkey)} 40% 86%), hsl(${(hueOf(pubkey) + 40) % 360} 35% 92%))` }} />
      <a href={profileHref(pubkey)} className="flock-card-face">
        <Face pubkey={pubkey} size={56} />
      </a>
      <div className="flock-card-body">
        <Name pubkey={pubkey} />
        {meta?.nip05 && <span className="flock-nip05">{meta.nip05}</span>}
        {(meta?.name || meta?.display_name) && <span className="flock-npub">{shortNpub(pubkey)}</span>}
        <p className="flock-card-about">{meta?.about?.trim() || <em>No bio yet.</em>}</p>
        {note && <span className="flock-card-note">{note}</span>}
      </div>
      <div className="flock-card-foot">
        <a className="flock-btn-ghost" href={profileHref(pubkey)}>
          Profile
        </a>
        <FollowButton pubkey={pubkey} />
      </div>
    </div>
  );
}

/** In-site compose dialog (a new note, or a reply when `replyTo` is set). */
export function Compose({ replyTo, onClose }: { replyTo?: NostrEvent; onClose(): void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const post = async () => {
    setBusy(true);
    setError("");
    try {
      const { results } = await publishNote(CLIENT, text.trim(), replyTo);
      const ok = results.filter((r) => r.ok).length;
      if (!results.length) throw new Error("You have no relays to write to. Add one in Settings.");
      if (!ok) throw new Error(`No relay accepted it: ${results.map((r) => `${r.relay.replace(/^wss?:\/\//, "")} (${r.message})`).join(", ")}`);
      os.notify(`Posted to ${ok} of ${results.length} relays`, { kind: "success" });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flock-modal" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flock-dialog" role="dialog" aria-label={replyTo ? "Reply" : "New post"}>
        <h2>{replyTo ? "Reply" : "Write a post"}</h2>
        {replyTo && (
          <blockquote className="flock-quote">
            <Name pubkey={replyTo.pubkey} link={false} />
            <span>{replyTo.content.length > 180 ? replyTo.content.slice(0, 180) + "…" : replyTo.content}</span>
          </blockquote>
        )}
        <textarea
          autoFocus
          className="flock-textarea"
          placeholder={replyTo ? "Your reply" : "What's on your mind? #hashtags work"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) void post();
          }}
        />
        {error && <p className="flock-error">{error}</p>}
        <div className="flock-dialog-foot">
          <span className="flock-hint">Signed with your key, sent to your write relays.</span>
          <button className="flock-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="flock-btn" disabled={busy || !text.trim()} onClick={() => void post()}>
            {busy ? "Posting…" : replyTo ? "Reply" : "Post"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Loading({ children = "Asking your relays…" }: { children?: ReactNode }) {
  return <p className="flock-loading">{children}</p>;
}
