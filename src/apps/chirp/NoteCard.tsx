import { useState } from "react";
import type { NostrEvent } from "../../crypto/wallet";
import { publishNote, publishReaction, publishRepost, timeAgo } from "../../nostr/events";
import { shortNpub } from "../../nostr/nip19";
import { seenOn, type PublishResult } from "../../nostr/pool";
import { EventJson } from "../../nostr/ui";
import { os } from "../../os/api";
import { Button, TextArea } from "../../os/ui/kit";
import { Avatar, Content, NameLink, PublishResults } from "./bits";
import { HeartIcon, ReplyIcon, RepostIcon } from "./icon";
import { CLIENT, repostedNote, useChirp } from "./state";

/** Likes and reposts done in this session (so the buttons stay lit while browsing). */
const liked = new Set<string>();
const reposted = new Set<string>();

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Text box + Post button. `replyTo` makes it a reply (NIP-10 tags). */
export function Composer({
  replyTo,
  onPosted,
  autoFocus,
  placeholder = "What's happening?",
}: {
  replyTo?: NostrEvent;
  onPosted?(ev: NostrEvent): void;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<PublishResult[] | null>(null);
  const post = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const { event, results } = await publishNote(CLIENT, text.trim(), replyTo);
      setResults(results);
      if (results.some((r) => r.ok)) {
        setText("");
        onPosted?.(event);
      }
    } catch (e) {
      os.notify(errText(e), { kind: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`chirp-composer ${replyTo ? "is-reply" : ""}`}>
      <TextArea
        rows={replyTo ? 2 : 3}
        placeholder={placeholder}
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && void post()}
      />
      <div className="chirp-composer-foot">
        <span className="chirp-faint">{text.length ? `${text.length} characters · Ctrl+Enter to post` : "Signed with your key, sent to your write relays"}</span>
        <Button variant="primary" size="sm" disabled={!text.trim() || busy} onClick={() => void post()}>
          {busy ? "Posting…" : replyTo ? "Reply" : "Post"}
        </Button>
      </div>
      {results && <PublishResults results={results} onDone={() => setResults(null)} />}
    </div>
  );
}

function replyTarget(ev: NostrEvent): string | undefined {
  const e = ev.tags.filter((t) => t[0] === "e");
  if (!e.length) return undefined;
  const p = ev.tags.filter((t) => t[0] === "p").map((t) => t[1]);
  return p.find((x) => x !== ev.pubkey) ?? p[0];
}

export function NoteCard({ event, onPosted }: { event: NostrEvent; onPosted?(ev: NostrEvent): void }) {
  const { advanced } = useChirp();
  const inner = repostedNote(event);
  const note = inner ?? event;
  const [replying, setReplying] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [, force] = useState(0);
  const [results, setResults] = useState<PublishResult[] | null>(null);
  const replyingTo = replyTarget(note);

  const act = async (what: "like" | "repost") => {
    try {
      const r = what === "like" ? await publishReaction(CLIENT, note) : await publishRepost(CLIENT, note);
      setResults(r.results);
      if (r.results.some((x) => x.ok)) (what === "like" ? liked : reposted).add(note.id);
      force((n) => n + 1);
    } catch (e) {
      os.notify(errText(e), { kind: "error" });
    }
  };

  const relays = seenOn(event.id);

  return (
    <article className="chirp-note">
      {inner && (
        <div className="chirp-note-repost">
          <RepostIcon /> <NameLink pubkey={event.pubkey} /> reposted
        </div>
      )}
      <div className="chirp-note-main">
        <Avatar pubkey={note.pubkey} />
        <div className="chirp-note-body">
          <header className="chirp-note-head">
            <NameLink pubkey={note.pubkey} className="is-strong" />
            <span className="chirp-faint chirp-mono">{shortNpub(note.pubkey)}</span>
            <span className="chirp-faint">· {timeAgo(note.created_at)}</span>
          </header>
          {replyingTo && (
            <div className="chirp-faint chirp-note-replyto">
              Replying to <NameLink pubkey={replyingTo} />
            </div>
          )}
          <Content text={note.content} />
          <div className="chirp-note-actions">
            <button type="button" className={replying ? "is-on" : ""} onClick={() => setReplying(!replying)} title="Reply">
              <ReplyIcon /> Reply
            </button>
            <button type="button" className={reposted.has(note.id) ? "is-on is-ok" : ""} onClick={() => void act("repost")} title="Repost (kind 6)">
              <RepostIcon /> {reposted.has(note.id) ? "Reposted" : "Repost"}
            </button>
            <button type="button" className={liked.has(note.id) ? "is-on is-accent" : ""} onClick={() => void act("like")} title="Like (kind 7 reaction)">
              <HeartIcon filled={liked.has(note.id)} /> {liked.has(note.id) ? "Liked" : "Like"}
            </button>
            {advanced && (
              <button type="button" className={`chirp-json-btn ${showJson ? "is-on" : ""}`} onClick={() => setShowJson(!showJson)} title="Show the raw event">
                {"{ }"}
              </button>
            )}
            {advanced && (
              <span className="chirp-faint chirp-seen" title={relays.join("\n")}>
                seen on {relays.length} relay{relays.length === 1 ? "" : "s"}
              </span>
            )}
          </div>
          {results && <PublishResults results={results} onDone={() => setResults(null)} />}
          {replying && (
            <Composer
              replyTo={note}
              autoFocus
              placeholder="Write your reply"
              onPosted={(ev) => {
                setReplying(false);
                onPosted?.(ev);
              }}
            />
          )}
          {advanced && showJson && (
            <div className="chirp-note-json">
              {inner && <p className="chirp-faint">The repost (kind 6) wraps the original note as JSON in its content:</p>}
              <EventJson event={event} client={CLIENT} />
              {relays.length > 0 && (
                <p className="chirp-faint">
                  Seen on: <code>{relays.map((r) => r.replace(/^wss?:\/\//, "")).join(", ")}</code>
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
