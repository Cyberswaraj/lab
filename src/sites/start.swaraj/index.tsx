import { useState } from "react";
import { sites } from "../../os/registry";
import type { SiteManifest, SiteProps } from "../../os/types";
import "./start.css";

/** What each lab site is for (sites made by other workstreams fall back to their title). */
const ABOUT: Record<string, string> = {
  "seedhaven.swaraj": "Free and public files, shared as torrents.",
  "pigeon.swaraj": "Pigeon Messenger: the official download page.",
  "fastmirror.swaraj": "A third-party download mirror. Fast, they say.",
  "keys.swaraj": "Key server: find and publish OpenPGP public keys.",
};

const favicon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z" />
  </svg>
);

function Start({ navigate }: SiteProps) {
  const [q, setQ] = useState("");
  const list = sites
    .filter((s) => s.host !== "start.swaraj")
    .sort((a, b) => (a.bookmark?.order ?? 99) - (b.bookmark?.order ?? 99) || a.host.localeCompare(b.host));
  return (
    <div className="start">
      <div className="start-inner">
        <p className="start-kicker">Cyberswaraj Lab · browser</p>
        <h1>
          Where to<span>?</span>
        </h1>
        <form
          className="start-search"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) navigate(q.trim());
          }}
        >
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a .swaraj address, like pigeon.swaraj" spellCheck={false} aria-label="Address" />
          <button type="submit">Go</button>
        </form>

        <div className="start-grid">
          {list.map((s: SiteManifest) => (
            <a key={s.host} className="start-tile" href={`http://${s.host}/`}>
              <span className="start-tile-icon">{s.favicon ?? s.host[0].toUpperCase()}</span>
              <span className="start-tile-host">{s.host}</span>
              <span className="start-tile-about">{ABOUT[s.host] ?? s.title}</span>
            </a>
          ))}
        </div>

        <p className="start-note">
          These websites are pretend: they only exist inside this lab, and nothing leaves your browser. The files you
          download and the cryptography you do with them are real.
        </p>
      </div>
    </div>
  );
}

const site: SiteManifest = {
  host: "start.swaraj",
  title: "Start",
  favicon,
  component: Start,
  bookmark: { label: "Start", order: 0 },
};

export default site;
