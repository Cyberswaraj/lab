import { useEffect, useRef, useState, type FormEvent } from "react";
import { reportFollowRead } from "../../nostr/events";
import { useMyKeys } from "../../nostr/identity";
import { npubEncode } from "../../nostr/nip19";
import { AdvancedToggle, Json, NeedsIdentity } from "../../nostr/ui";
import { FrameLog } from "../../nostr/ui";
import type { SiteManifest, SiteProps } from "../../os/types";
import { Compose, Face } from "./components";
import { CLIENT, decodeNoteRef, decodePubkey, useFlock, useFollowList, useReadRelays } from "./data";
import { LatestPage, NotFound, PeoplePage, ProfilePage, SearchPage, SettingsPage, ThreadPage } from "./pages";
import "./flock.css";

/*
 * flock.swaraj: a Nostr web client inside the lab browser. Same identity, relays and data as Chirp, laid out around
 * people and threads, with its own light look. Paths: / (people), /latest, /p/<npub>, /e/<note>, /search?q=, /settings.
 */

export const FlockMark = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 9.5c2-1.6 3.8-1.6 5.5 0 1.7-1.6 3.5-1.6 5.5 0" />
    <path d="M9 15.5c2-1.6 3.8-1.6 5.5 0 1.7-1.6 3.5-1.6 5.5 0" />
    <path d="M12 5.5c1.3-1 2.5-1 3.7 0 1.2-1 2.4-1 3.6 0" />
  </svg>
);

function route(path: string) {
  const [pathname, qs = ""] = path.split("?");
  const parts = pathname.split("/").filter(Boolean);
  return { parts, query: new URLSearchParams(qs) };
}

function Page({ path, navigate }: SiteProps) {
  const { parts, query } = route(path);
  if (parts.length === 0) return <PeoplePage />;
  if (parts[0] === "latest") return <LatestPage query={query} navigate={navigate} />;
  if (parts[0] === "settings") return <SettingsPage />;
  if (parts[0] === "search") return <SearchPage key={query.get("q") ?? ""} q={(query.get("q") ?? "").trim()} />;
  if (parts[0] === "p" && parts[1]) {
    const pk = decodePubkey(parts[1]);
    return pk ? <ProfilePage key={pk} pubkey={pk} /> : <NotFound />;
  }
  if (parts[0] === "e" && parts[1]) {
    const id = decodeNoteRef(parts[1]);
    return id ? <ThreadPage key={id} id={id} /> : <NotFound />;
  }
  return <NotFound />;
}

function AdvancedPanel() {
  const reqs = useFlock((s) => s.reqs);
  const relays = useReadRelays();
  return (
    <aside className="flock-under">
      <h2>Under the hood</h2>
      <p>
        To show this page, Flock asked your relays ({relays.length}) for events matching these filters. Each one goes out as{" "}
        <code>["REQ", subscription id, filter…]</code>.
      </p>
      {reqs.length === 0 ? (
        <p className="flock-hint">No open requests on this page.</p>
      ) : (
        reqs.map((r) => (
          <div key={r.id} className="flock-under-req">
            <strong>{r.label}</strong>
            <Json value={r.filters} />
          </div>
        ))
      )}
      <h3>Messages with relays</h3>
      <FrameLog client={CLIENT} height={260} />
    </aside>
  );
}

function Shell(props: SiteProps) {
  const { path, navigate } = props;
  const keys = useMyKeys()!;
  const advanced = useFlock((s) => s.advanced);
  const compose = useFlock((s) => s.compose);
  const [q, setQ] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const { loaded, list, received } = useFollowList(keys.pubkeyHex, "your follow list");
  useEffect(() => {
    if (loaded) useFlock.setState({ myFollowsLoaded: true });
  }, [loaded]);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [path]);

  const section = path.startsWith("/latest") ? "latest" : path.startsWith("/settings") ? "settings" : path === "/" || path === "" ? "people" : "";
  useEffect(() => {
    if (section === "people" && received && received.id === list?.id) reportFollowRead(CLIENT, received);
  }, [section, list, received]);
  const search = (e: FormEvent) => {
    e.preventDefault();
    const t = q.trim();
    if (!t) return;
    const pk = /^[0-9a-f]{64}$/i.test(t) ? undefined : decodePubkey(t);
    const note = /^[0-9a-f]{64}$/i.test(t) ? undefined : decodeNoteRef(t);
    navigate(pk ? `/p/${npubEncode(pk)}` : note ? `/e/${t.replace(/^nostr:/, "")}` : `/search?q=${encodeURIComponent(t)}`);
    setQ("");
  };
  return (
    <>
      <header className="flock-top">
        <a className="flock-logo" href="/">
          <FlockMark size={26} />
          <span>flock</span>
        </a>
        <nav className="flock-nav">
          <a className={section === "people" ? "is-on" : ""} href="/">
            People
          </a>
          <a className={section === "latest" ? "is-on" : ""} href="/latest">
            Latest
          </a>
          <a className={section === "settings" ? "is-on" : ""} href="/settings">
            Settings
          </a>
        </nav>
        <form className="flock-search" onSubmit={search}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, posts, #tags or paste an npub" aria-label="Search" spellCheck={false} />
        </form>
        <div className="flock-adv">
          <AdvancedToggle client={CLIENT} on={advanced} onChange={(on) => useFlock.setState({ advanced: on })} />
        </div>
        <button className="flock-btn" onClick={() => useFlock.setState({ compose: {} })}>
          Write
        </button>
        <a className="flock-me" href={`/p/${keys.npub}`} title="Your profile">
          <Face pubkey={keys.pubkeyHex} size={32} />
        </a>
      </header>
      <div className="flock-body">
        <div className="flock-scroll" ref={scroller}>
          <Page {...props} />
        </div>
        {advanced && <AdvancedPanel />}
      </div>
      {compose && <Compose replyTo={compose.replyTo} onClose={() => useFlock.setState({ compose: null })} />}
    </>
  );
}

function Flock(props: SiteProps) {
  return (
    <div className="flock">
      <NeedsIdentity client="Flock">
        <Shell {...props} />
      </NeedsIdentity>
    </div>
  );
}

const site: SiteManifest = {
  host: "flock.swaraj",
  title: "Flock",
  favicon: <FlockMark size={16} />,
  component: Flock,
  bookmark: { label: "Flock", order: 60 },
};

export default site;
