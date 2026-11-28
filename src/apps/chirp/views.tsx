import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { NostrEvent } from "../../crypto/wallet";
import { displayName, followsOf, ingestProfile, publishProfile, reportFollowRead, setFollow, useProfileMeta } from "../../nostr/events";
import { useMyKeys } from "../../nostr/identity";
import { npubEncode, shortNpub } from "../../nostr/nip19";
import type { PublishResult } from "../../nostr/pool";
import { RelayEditor } from "../../nostr/ui";
import { os } from "../../os/api";
import { Button, Callout, CopyButton, Empty, Field, Input, Spinner, TextArea } from "../../os/ui/kit";
import { Avatar, Content, NameLink, PublishResults } from "./bits";
import { GlobeIcon } from "./icon";
import { Composer, NoteCard } from "./NoteCard";
import { CLIENT, queueProfiles, useAllRelaysDown, useChirp, useFeed, type Feed } from "./state";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Offline() {
  const { open } = useChirp();
  return (
    <Empty
      icon={<GlobeIcon />}
      title="Can't reach any relay"
      action={
        <Button variant="primary" onClick={() => open({ type: "settings" })}>
          Check relays in Settings
        </Button>
      }
    >
      Chirp reads and writes notes through relays. None of yours answered: check the addresses, or add one that works.
    </Empty>
  );
}

/** The list of notes with loading, empty and offline states. */
function NoteList({ feed, empty }: { feed: Feed; empty: ReactNode }) {
  const down = useAllRelaysDown();
  const notes = feed.events.filter((e) => e.kind === 1 || e.kind === 6);
  if (!notes.length) {
    if (down) return <Offline />;
    if (!feed.loaded)
      return (
        <div className="chirp-loading">
          <Spinner /> Asking relays…
        </div>
      );
    return <>{empty}</>;
  }
  return (
    <div className="chirp-list">
      {notes.map((ev) => (
        <NoteCard key={ev.id} event={ev} onPosted={feed.add} />
      ))}
    </div>
  );
}

export function HomeView() {
  const { me, follows, receivedList, reportFilters, open } = useChirp();
  const down = useAllRelaysDown();
  const filters = useMemo(() => (follows ? [{ kinds: [1, 6], authors: [...new Set([...follows, me])], limit: 100 }] : null), [follows, me]);
  const feed = useFeed("Home: notes and reposts by people you follow (and you)", filters, reportFilters);
  useEffect(() => {
    if (follows && followsOf(receivedList).every((target) => follows.includes(target))) reportFollowRead(CLIENT, receivedList);
  }, [follows, receivedList]);
  useEffect(() => {
    os.emit({ type: "nostr:viewed", client: CLIENT, what: "feed", mine: false });
  }, []);
  return (
    <>
      <h2 className="chirp-title">Home</h2>
      <Composer onPosted={feed.add} />
      {follows === undefined && down ? (
        <Offline />
      ) : follows === undefined ? (
        <div className="chirp-loading">
          <Spinner /> Looking for your follow list…
        </div>
      ) : (
        <NoteList
          feed={feed}
          empty={
            <Empty title={follows.length ? "Nothing here yet" : "You don't follow anyone yet"} action={<Button onClick={() => open({ type: "global" })}>Look around in Global</Button>}>
              {follows.length
                ? "The people you follow haven't posted on your relays."
                : "Home shows notes from people you follow. Find someone in Global, open their profile and press Follow."}
            </Empty>
          }
        />
      )}
    </>
  );
}

export function GlobalView() {
  const { reportFilters } = useChirp();
  const filters = useMemo(() => [{ kinds: [1], limit: 60 }], []);
  const feed = useFeed("Global: the newest notes on your read relays", filters, reportFilters);
  useEffect(() => {
    os.emit({ type: "nostr:viewed", client: CLIENT, what: "feed", mine: false });
  }, []);
  return (
    <>
      <h2 className="chirp-title">Global</h2>
      <Composer onPosted={feed.add} />
      <NoteList feed={feed} empty={<Empty title="No notes yet">Nobody has posted on your relays yet. Be the first!</Empty>} />
    </>
  );
}

export function ProfileView({ pubkey }: { pubkey: string }) {
  const { me, follows, setFollows, reportFilters, open } = useChirp();
  const meta = useProfileMeta(pubkey);
  const mine = pubkey === me;
  const filters = useMemo(
    () => [
      { kinds: [0], authors: [pubkey], limit: 1 },
      { kinds: [3], authors: [pubkey], limit: 1 },
      { kinds: [1, 6], authors: [pubkey], limit: 50 },
    ],
    [pubkey],
  );
  const feed = useFeed(`Profile: ${mine ? "your" : "their"} metadata, follow list and notes`, filters, reportFilters);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<PublishResult[] | null>(null);
  const [showFollows, setShowFollows] = useState(false);

  useEffect(() => {
    os.emit({ type: "nostr:viewed", client: CLIENT, what: "profile", pubkey, mine });
    setShowFollows(false);
  }, [pubkey, mine]);

  const followList: NostrEvent | undefined = feed.events.find((e) => e.kind === 3);
  const theirFollows = followsOf(followList);
  const isFollowing = !!follows?.includes(pubkey);

  const toggleFollow = async () => {
    setBusy(true);
    try {
      const r = await setFollow(CLIENT, me, pubkey, !isFollowing);
      setResults(r.results);
      if (r.results.some((x) => x.ok)) {
        setFollows(followsOf(r.event));
      }
    } catch (e) {
      os.notify(errText(e), { kind: "error" });
    } finally {
      setBusy(false);
    }
  };

  const openFollows = () => {
    setShowFollows(!showFollows);
    if (!showFollows) {
      queueProfiles(theirFollows);
      os.emit({ type: "nostr:viewed", client: CLIENT, what: "follows", pubkey, mine });
    }
  };

  const npub = npubEncode(pubkey);
  return (
    <>
      <section className="chirp-profile">
        <div className="chirp-profile-top">
          <Avatar pubkey={pubkey} size={72} />
          <div className="chirp-profile-id">
            <h2>{displayName(meta, shortNpub(pubkey))}</h2>
            {meta?.name && meta.display_name && <span className="chirp-faint">@{meta.name}</span>}
            <span className="chirp-profile-npub">
              <code>{npub}</code>
              <CopyButton text={npub} label="Copy npub" />
            </span>
          </div>
          <span className="kit-grow" />
          {mine ? (
            <Button onClick={() => open({ type: "settings" })}>Edit profile</Button>
          ) : (
            <Button variant={isFollowing ? "secondary" : "primary"} disabled={busy || follows === undefined} onClick={() => void toggleFollow()}>
              {busy ? "Saving…" : isFollowing ? "Unfollow" : "Follow"}
            </Button>
          )}
        </div>
        {meta?.about && <Content text={meta.about} />}
        {meta?.website && (
          <a className="chirp-link" href={meta.website} target="_blank" rel="noreferrer noopener">
            {meta.website.replace(/^https?:\/\//, "")}
          </a>
        )}
        {!meta && feed.loaded && <p className="chirp-faint">{mine ? "You haven't set a profile yet. Add a name in Settings." : "No profile (kind 0) found on your relays."}</p>}
        <div className="chirp-profile-stats">
          <button type="button" className="chirp-stat" onClick={openFollows}>
            <strong>{followList ? theirFollows.length : feed.loaded ? 0 : "–"}</strong> following
          </button>
          {mine && follows && <span className="chirp-faint">Your follow list is a kind 3 event: every Nostr app reads the same list.</span>}
        </div>
        {results && <PublishResults results={results} onDone={() => setResults(null)} />}
        {showFollows && (
          <div className="chirp-follows">
            {theirFollows.length === 0 && <p className="chirp-faint">{followList ? "Follows nobody yet." : "No follow list found on your relays."}</p>}
            {theirFollows.map((p) => (
              <div key={p} className="chirp-follow-row">
                <Avatar pubkey={p} size={28} />
                <NameLink pubkey={p} className="is-strong" />
                <span className="chirp-faint chirp-mono">{shortNpub(p)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <h3 className="chirp-subtitle">{mine ? "Your notes" : "Notes"}</h3>
      <NoteList feed={feed} empty={<Empty title="No notes yet">{mine ? "Post something from Home or Global." : "Nothing from them on your relays."}</Empty>} />
    </>
  );
}

const FIELDS = [
  { key: "name", label: "Username", hint: "Short, no spaces, e.g. alice" },
  { key: "display_name", label: "Display name", hint: "What people see on your notes" },
  { key: "picture", label: "Picture URL", hint: "Link to an image (https://…)" },
  { key: "website", label: "Website", hint: "Optional" },
] as const;

export function SettingsView() {
  const keys = useMyKeys();
  const { me, reportFilters } = useChirp();
  const meta = useProfileMeta(me);
  const [form, setForm] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<PublishResult[] | null>(null);
  const [showNsec, setShowNsec] = useState(false);
  // Fetch my latest kind 0 so the form starts from what's on the relays.
  const filters = useMemo(() => [{ kinds: [0], authors: [me], limit: 1 }], [me]);
  useFeed("Settings: your current profile (kind 0)", filters, reportFilters);

  useEffect(() => {
    setForm({
      name: meta?.name ?? "",
      display_name: meta?.display_name ?? "",
      about: meta?.about ?? "",
      picture: meta?.picture ?? "",
      website: meta?.website ?? "",
    });
  }, [meta]);

  const save = async () => {
    setBusy(true);
    try {
      // Kind 0 replaces the whole profile: keep fields other apps set (nip05, lud16, banner…).
      const r = await publishProfile(CLIENT, { ...(meta ?? {}), ...form });
      ingestProfile(r.event);
      setResults(r.results);
    } catch (e) {
      os.notify(errText(e), { kind: "error" });
    } finally {
      setBusy(false);
    }
  };

  if (!keys) return null;
  return (
    <div className="chirp-settings">
      <h2 className="chirp-title">Settings</h2>
      <section className="chirp-card">
        <h3>Profile</h3>
        <p className="chirp-faint">Saved as a kind 0 event, signed with your key. Every Nostr app shows the same profile.</p>
        <div className="chirp-form">
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.label} hint={f.hint}>
              <Input value={form[f.key] ?? ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
            </Field>
          ))}
          <div className="chirp-form-wide">
            <Field label="About">
              <TextArea rows={3} value={form.about ?? ""} onChange={(e) => setForm({ ...form, about: e.target.value })} />
            </Field>
          </div>
        </div>
        <div className="chirp-row">
          <Button variant="primary" disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save profile"}
          </Button>
        </div>
        {results && <PublishResults results={results} onDone={() => setResults(null)} />}
      </section>

      <section className="chirp-card">
        <h3>Your keys</h3>
        <Field label="Public key (npub): share it, it's how people find you">
          <span className="chirp-key">
            <code>{keys.npub}</code>
            <CopyButton text={keys.npub} />
          </span>
        </Field>
        <Field label="Private key (nsec): never share it, whoever has it can post as you">
          <span className="chirp-key">
            <code>{showNsec ? keys.nsec : "nsec1" + "•".repeat(40)}</code>
            <Button size="sm" variant="ghost" onClick={() => setShowNsec(!showNsec)}>
              {showNsec ? "Hide" : "Show"}
            </Button>
            {showNsec && <CopyButton text={keys.nsec} />}
          </span>
        </Field>
        {showNsec && <Callout tone="warn">Anyone who sees this key can post as you. Don't show it on a projector.</Callout>}
      </section>

      <section className="chirp-card">
        <h3>Relays</h3>
        <p className="chirp-faint">Where your notes are sent (write) and read from (read). The same list is used by every Nostr app in the lab.</p>
        <RelayEditor />
      </section>
    </div>
  );
}
