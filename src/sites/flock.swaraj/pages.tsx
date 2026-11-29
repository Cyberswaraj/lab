import { useEffect, useMemo, useState } from "react";
import type { NostrEvent } from "../../crypto/wallet";
import { displayName, patchProfile, reportFollowRead, useProfileCache, useProfileMeta, type ProfileMeta } from "../../nostr/events";
import { isLabUrl } from "../../hosting/namespace";
import { useMyKeys } from "../../nostr/identity";
import { noteEncode, npubEncode } from "../../nostr/nip19";
import { MyNpub, RelayEditor } from "../../nostr/ui";
import { os } from "../../os/api";
import { CopyButton } from "../../os/ui/kit";
import { Face, FollowButton, Loading, Name, PersonCard, Post, Thread, noteHref, profileHref } from "./components";
import { CLIENT, buildThread, parentOf, rootOf, useFlock, useFollowList, useMyFollows, useProfiles, useSub } from "./data";

/* The pages of flock.swaraj: People (/), Latest (/latest), profile (/p/<npub>), thread (/e/<note>), search, settings. */

const byNewest = (a: NostrEvent, b: NostrEvent) => b.created_at - a.created_at;
const uniq = <T,>(xs: T[]) => [...new Set(xs)];
const reply = (ev: NostrEvent) => useFlock.setState({ compose: { replyTo: ev } });

function useViewed(what: "feed" | "profile" | "note" | "follows", pubkey: string | undefined, ready = true) {
  const me = useMyKeys()?.pubkeyHex;
  useEffect(() => {
    if (!ready) return;
    os.emit({ type: "nostr:viewed", client: CLIENT, what, pubkey, mine: !!pubkey && pubkey === me });
  }, [what, pubkey, me, ready]);
}

/* ---------------- People ---------------- */

export function PeoplePage() {
  const { me, follows, loaded } = useMyFollows();
  const recentFilters = useMemo(() => [{ kinds: [1], limit: 60 }], []);
  const recent = useSub("recent authors", recentFilters);
  const recentAuthors = useMemo(
    () => uniq([...recent.events].sort(byNewest).map((e) => e.pubkey)).filter((p) => p !== me && !follows.includes(p)),
    [recent.events, me, follows],
  );
  useProfiles([...(me ? [me] : []), ...follows, ...recentAuthors]);
  useViewed("follows", me);
  if (!me) return null;
  return (
    <div className="flock-page">
      <section className="flock-hero">
        <div>
          <h1>People</h1>
          <p>Flock is about people. Here are you, the people you follow, and people who posted lately on your relays.</p>
        </div>
        <PersonCard compact pubkey={me} note={<a href={profileHref(me)}>Your profile and threads →</a>} />
      </section>
      <h2 className="flock-section">
        People you follow <span>{follows.length}</span>
      </h2>
      {!loaded ? (
        <Loading />
      ) : follows.length === 0 ? (
        <p className="flock-empty">You don't follow anyone yet. Follow someone here or in any other Nostr app: the list is yours, so it shows up everywhere.</p>
      ) : (
        <div className="flock-grid">
          {follows.map((p) => (
            <PersonCard key={p} pubkey={p} />
          ))}
        </div>
      )}
      <h2 className="flock-section">
        Recently posting <span>{recentAuthors.length}</span>
      </h2>
      {!recent.eose && recentAuthors.length === 0 ? (
        <Loading />
      ) : recentAuthors.length === 0 ? (
        <p className="flock-empty">Nobody else has posted on your relays yet.</p>
      ) : (
        <div className="flock-grid">
          {recentAuthors.map((p) => (
            <PersonCard key={p} pubkey={p} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Latest ---------------- */

function ReplyContext({ ev }: { ev: NostrEvent }) {
  const root = rootOf(ev);
  if (!root) return null;
  const to = ev.tags.find((t) => t[0] === "p")?.[1];
  return (
    <a className="flock-context" href={noteHref(root)}>
      ↳ reply{to ? (
        <>
          {" "}
          to <Name pubkey={to} link={false} />
        </>
      ) : null}{" "}
      · see the whole thread
    </a>
  );
}

export function LatestPage({ query, navigate }: { query: URLSearchParams; navigate(u: string): void }) {
  const { me, follows, loaded } = useMyFollows();
  const mode = query.get("from") === "follows" ? "follows" : "everyone";
  const filters = useMemo(() => {
    if (mode === "everyone") return [{ kinds: [1], limit: 40 }];
    if (!loaded) return null;
    return [{ kinds: [1], authors: uniq([...follows, ...(me ? [me] : [])]), limit: 40 }];
  }, [mode, follows, me, loaded]);
  const { events, eose } = useSub(mode === "everyone" ? "latest posts" : "posts by people you follow", filters);
  const sorted = useMemo(() => [...events].sort(byNewest), [events]);
  useProfiles(sorted.flatMap((e) => [e.pubkey, ...e.tags.filter((t) => t[0] === "p").map((t) => t[1])]).slice(0, 150));
  useViewed("feed", undefined);
  return (
    <div className="flock-page is-narrow">
      <section className="flock-hero">
        <div>
          <h1>Latest</h1>
          <p>The newest posts on your relays.</p>
        </div>
        <div className="flock-switch">
          <button className={mode === "everyone" ? "is-on" : ""} onClick={() => navigate("/latest")}>
            Everyone
          </button>
          <button className={mode === "follows" ? "is-on" : ""} onClick={() => navigate("/latest?from=follows")}>
            People you follow
          </button>
        </div>
      </section>
      <button className="flock-composebar" onClick={() => useFlock.setState({ compose: {} })}>
        {me && <Face pubkey={me} size={32} />}
        <span>Write a post…</span>
      </button>
      {sorted.length === 0 ? (
        eose ? <p className="flock-empty">No posts yet. Be the first: write one.</p> : <Loading />
      ) : (
        <div className="flock-stream">
          {sorted.map((ev) => (
            <div key={ev.id} className="flock-stream-item">
              <ReplyContext ev={ev} />
              <Post ev={ev} onReply={reply} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Profile ---------------- */

export function ProfilePage({ pubkey }: { pubkey: string }) {
  const me = useMyKeys()?.pubkeyHex;
  const meta = useProfileMeta(pubkey);
  const [tab, setTab] = useState<"threads" | "replies">("threads");
  const filters = useMemo(() => [{ kinds: [0], authors: [pubkey], limit: 1 }, { kinds: [1], authors: [pubkey], limit: 100 }], [pubkey]);
  const own = useSub("profile and posts", filters);
  const notes = useMemo(() => own.events.filter((e) => e.kind === 1).sort(byNewest), [own.events]);
  const roots = useMemo(() => notes.filter((n) => !rootOf(n)), [notes]);
  const replies = useMemo(() => notes.filter((n) => rootOf(n)), [notes]);
  const rootIds = useMemo(() => roots.map((r) => r.id).slice(0, 60), [roots]);
  const replyFilters = useMemo(() => (own.eose && rootIds.length ? [{ kinds: [1], "#e": rootIds }] : null), [own.eose, rootIds]);
  const threadReplies = useSub("replies to their threads", replyFilters);
  const { list, received, follows } = useFollowList(pubkey, "their follow list");
  useEffect(() => {
    if (received && received.id === list?.id) reportFollowRead(CLIENT, received);
  }, [list, received]);
  useProfiles([pubkey, ...follows.slice(0, 14), ...threadReplies.events.map((e) => e.pubkey), ...replies.flatMap((e) => e.tags.filter((t) => t[0] === "p").map((t) => t[1]))]);
  useViewed("profile", pubkey);

  const threads = useMemo(() => roots.map((r) => buildThread(r, threadReplies.events.filter((e) => rootOf(e) === r.id))), [roots, threadReplies.events]);
  const banner = meta?.banner?.trim().replace(/"/g, "");
  const npub = npubEncode(pubkey);
  return (
    <div className="flock-page is-profile">
      <div className="flock-banner" style={banner && !isLabUrl(banner) ? { backgroundImage: `url("${banner}")` } : undefined} />
      <section className="flock-profile">
        <div className="flock-profile-face">
          <Face pubkey={pubkey} size={104} />
        </div>
        <div className="flock-profile-actions">
          {pubkey === me ? (
            <a className="flock-btn-ghost" href="/settings">
              Edit profile
            </a>
          ) : (
            <FollowButton pubkey={pubkey} />
          )}
        </div>
        <h1>
          {displayName(meta, pubkey === me ? "You (no name yet)" : "Someone without a name")}
          {pubkey === me && <span className="flock-you">you</span>}
        </h1>
        {meta?.name && meta.display_name && <p className="flock-handle">@{meta.name}</p>}
        <dl className="flock-facts">
          {meta?.nip05 && (
            <>
              <dt>NIP-05</dt>
              <dd title="An internet-style address the owner claims. Flock doesn't check it, because the lab has no internet.">{meta.nip05}</dd>
            </>
          )}
          {meta?.website && (
            <>
              <dt>Website</dt>
              <dd className="flock-url">{meta.website}</dd>
            </>
          )}
          <dt>npub</dt>
          <dd className="flock-npubline">
            <code>{npub}</code>
            <CopyButton text={npub} />
          </dd>
        </dl>
        {meta?.about ? <p className="flock-about">{meta.about}</p> : own.eose && !meta ? (
          <p className="flock-about is-faint">
            {pubkey === me ? (
              <>
                You haven't published a profile (kind 0) yet. Add a name and bio in <a href="/settings">Settings</a>, or in any other Nostr app.
              </>
            ) : (
              "This person hasn't published a profile (kind 0) on your relays."
            )}
          </p>
        ) : null}
        <p className="flock-counts">
          <strong>{roots.length}</strong> threads · <strong>{replies.length}</strong> replies · following <strong>{follows.length}</strong>
        </p>
        {follows.length > 0 && (
          <div className="flock-faces">
            {follows.slice(0, 14).map((p) => (
              <a key={p} href={profileHref(p)} title={npubEncode(p)}>
                <Face pubkey={p} size={28} />
              </a>
            ))}
          </div>
        )}
      </section>
      <div className="flock-tabs">
        <button className={tab === "threads" ? "is-on" : ""} onClick={() => setTab("threads")}>
          Threads
        </button>
        <button className={tab === "replies" ? "is-on" : ""} onClick={() => setTab("replies")}>
          Replies elsewhere
        </button>
      </div>
      <div className="flock-stream">
        {!own.eose && notes.length === 0 ? (
          <Loading />
        ) : tab === "threads" ? (
          threads.length === 0 ? (
            <p className="flock-empty">No threads started yet.</p>
          ) : (
            threads.map((t) => (
              <div key={t.ev.id} className="flock-stream-item">
                <Thread node={t} onReply={reply} collapseAfter={3} />
              </div>
            ))
          )
        ) : replies.length === 0 ? (
          <p className="flock-empty">No replies to other threads.</p>
        ) : (
          replies.map((ev) => (
            <div key={ev.id} className="flock-stream-item">
              <ReplyContext ev={ev} />
              <Post ev={ev} onReply={reply} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ---------------- Thread ---------------- */

export function ThreadPage({ id }: { id: string }) {
  const first = useSub("this post", useMemo(() => [{ ids: [id] }], [id]));
  const ev = first.events.find((e) => e.id === id);
  const root = ev ? rootOf(ev) ?? ev.id : undefined;
  const threadFilters = useMemo(() => (root ? [{ ids: [root] }, { kinds: [1], "#e": [root] }] : null), [root]);
  const rest = useSub("the whole thread", threadFilters);
  const rootEv = rest.events.find((e) => e.id === root) ?? (ev && ev.id === root ? ev : undefined);
  const tree = useMemo(() => {
    if (!ev) return null;
    const all = [...rest.events, ev];
    if (rootEv) return buildThread(rootEv, all.filter((e) => e.id !== rootEv.id));
    return buildThread(ev, all.filter((e) => e.id !== ev.id && parentOf(e) === ev.id));
  }, [ev, rootEv, rest.events]);
  useProfiles(rest.events.map((e) => e.pubkey).concat(ev ? [ev.pubkey] : []));
  useViewed("note", ev?.pubkey, !!ev);
  if (!ev) return <div className="flock-page is-narrow">{first.eose ? <p className="flock-empty">This post isn't on your relays.</p> : <Loading />}</div>;
  const count = tree ? rest.events.filter((e) => e.id !== tree.ev.id).length : 0;
  return (
    <div className="flock-page is-narrow">
      <section className="flock-hero">
        <div>
          <h1>Thread</h1>
          <p>
            Started by <Name pubkey={tree?.ev.pubkey ?? ev.pubkey} />, {count} {count === 1 ? "reply" : "replies"}. Replies sit under the post they answer (the
            note's <code>e</code> tags say which).
          </p>
        </div>
        <CopyButton text={noteEncode(ev.id)} label="Copy note id" />
      </section>
      {!rootEv && rest.eose && <p className="flock-empty">The start of this thread isn't on your relays; showing from this post.</p>}
      {tree && (
        <div className="flock-stream">
          <div className="flock-stream-item">
            <Thread node={tree} focusId={id} onReply={reply} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Search ---------------- */

export function SearchPage({ q }: { q: string }) {
  const tag = q.startsWith("#") ? q.slice(1).toLowerCase() : "";
  const tagFilters = useMemo(() => (tag ? [{ kinds: [1], "#t": [tag], limit: 50 }] : null), [tag]);
  const tagged = useSub(`posts tagged #${tag}`, tagFilters);
  const profiles = useProfileCache((s) => s.profiles);
  const seen = useFlock((s) => s.notes);
  const needle = q.toLowerCase();
  const people = useMemo(
    () =>
      tag || !needle
        ? []
        : Object.entries(profiles)
            .filter(([, p]) => [p.meta.name, p.meta.display_name, p.meta.nip05, p.meta.about].some((v) => v?.toLowerCase().includes(needle)))
            .map(([pk]) => pk)
            .slice(0, 12),
    [profiles, needle, tag],
  );
  const posts = useMemo(
    () => (tag ? tagged.events : needle ? Object.values(seen).filter((n) => n.content.toLowerCase().includes(needle)) : []).sort(byNewest).slice(0, 50),
    [tag, tagged.events, seen, needle],
  );
  useProfiles(posts.map((p) => p.pubkey));
  const hex = /^[0-9a-f]{64}$/i.test(q) ? q.toLowerCase() : "";
  return (
    <div className="flock-page is-narrow">
      <section className="flock-hero">
        <div>
          <h1>Search: {q}</h1>
          <p>
            {tag
              ? `Posts with the tag #${tag}, asked from your relays with a "#t" filter.`
              : "Names and posts Flock has already seen. Relays don't all support text search, so Flock searches what it loaded."}
          </p>
        </div>
      </section>
      {hex && (
        <p className="flock-empty">
          That looks like a key or an id in hex: open it as a <a href={profileHref(hex)}>profile</a> or as a <a href={noteHref(hex)}>post</a>.
        </p>
      )}
      {people.length > 0 && (
        <>
          <h2 className="flock-section">People</h2>
          <div className="flock-grid">
            {people.map((p) => (
              <PersonCard key={p} pubkey={p} />
            ))}
          </div>
        </>
      )}
      <h2 className="flock-section">Posts</h2>
      {posts.length === 0 ? (
        tag && !tagged.eose ? <Loading /> : <p className="flock-empty">Nothing found.</p>
      ) : (
        <div className="flock-stream">
          {posts.map((ev) => (
            <div key={ev.id} className="flock-stream-item">
              <ReplyContext ev={ev} />
              <Post ev={ev} onReply={reply} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Settings ---------------- */

const FIELDS: { key: keyof ProfileMeta; label: string; hint?: string; long?: boolean }[] = [
  { key: "name", label: "Username" },
  { key: "display_name", label: "Display name" },
  { key: "about", label: "About you", long: true },
  { key: "picture", label: "Picture URL", hint: "A link to an image (the lab may not be able to load it)" },
  { key: "banner", label: "Banner URL" },
  { key: "website", label: "Website" },
  { key: "nip05", label: "NIP-05 address", hint: "like you@example.com" },
];

function ProfileForm({ pubkey }: { pubkey: string }) {
  const meta = useProfileMeta(pubkey);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const value = { ...meta, ...draft };
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const { results } = await patchProfile(CLIENT, pubkey, draft);
      const ok = results.filter((r) => r.ok).length;
      os.notify(ok ? `Profile saved on ${ok} of ${results.length} relays` : "No relay confirmed acceptance of your profile", { kind: ok ? "success" : "error" });
      if (ok) setDraft(null);
    } catch (e) {
      os.notify(e instanceof Error ? e.message : String(e), { kind: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flock-form">
      {FIELDS.map((f) => (
        <label key={f.key}>
          <span>{f.label}</span>
          {f.long ? (
            <textarea disabled={busy} className="flock-textarea is-small" value={value[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
          ) : (
            <input disabled={busy} className="flock-input" value={value[f.key] ?? ""} placeholder={f.hint} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
          )}
        </label>
      ))}
      <div className="flock-form-foot">
        <span className="flock-hint">Saving publishes a new kind 0 event. It replaces your old profile everywhere.</span>
        <button className="flock-btn" disabled={busy || !draft} onClick={() => void save()}>
          {busy ? "Saving…" : "Save profile"}
        </button>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const keys = useMyKeys();
  if (!keys) return null;
  return (
    <div className="flock-page is-narrow">
      <section className="flock-hero">
        <div>
          <h1>Settings</h1>
          <p>Your key and relays are the same in every Nostr app of this lab. Change them here and Chirp, the terminal and the Relay Inspector change too.</p>
        </div>
      </section>
      <div className="flock-panel">
        <h2>Your identity</h2>
        <p className="flock-hint">Your public key (npub). People find you by it.</p>
        <MyNpub />
        <p className="flock-hint">The same key in hex, as it appears in events:</p>
        <div className="flock-npubline">
          <code>{keys.pubkeyHex}</code>
          <CopyButton text={keys.pubkeyHex} />
        </div>
      </div>
      <div className="flock-panel">
        <h2>Your profile</h2>
        <ProfileForm key={keys.pubkeyHex} pubkey={keys.pubkeyHex} />
      </div>
      <div className="flock-panel">
        <h2>Your relays</h2>
        <p className="flock-hint">Flock reads from the relays marked "Read" and sends your posts to the ones marked "Write".</p>
        <RelayEditor />
      </div>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="flock-page is-narrow">
      <p className="flock-empty">
        Nothing here. Go to <a href="/">People</a> or <a href="/latest">Latest</a>.
      </p>
    </div>
  );
}
