import { useMemo, useState } from "react";
import { allTorrents, catalog, getTorrent, type BuiltTorrent, type Category } from "../../content/torrents";
import { formatBytes } from "../../crypto/torrent";
import type { SiteManifest, SiteProps } from "../../os/types";
import "./seedhaven.css";

/*
 * SeedHaven: a torrent listing site for free/public files. Serves real .torrent files (generated in code,
 * deterministic) and magnet links. Clicking a magnet link opens the Torrents app (the Browser handles magnet:).
 */

function SeedLogo({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="var(--accent)" />
      <path d="M16 25V14" stroke="var(--on-accent)" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M16 15c0-4 3-7 7-7 0 4-3 7-7 7zM16 18c0-3.5-2.6-6-6-6 0 3.5 2.6 6 6 6z" fill="var(--on-accent)" />
    </svg>
  );
}

function MagnetMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0z" />
      <path d="M5 8h4M15 8h4" />
    </svg>
  );
}

function DownMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 20h14" />
    </svg>
  );
}

const CATS: (Category | "All")[] = ["All", "Books", "Software", "Images", "Video", "Audio", "Data"];

function parse(path: string) {
  const [p, q = ""] = path.split("?");
  const params = new URLSearchParams(q);
  return { p: p || "/", q: params.get("q") ?? "", cat: params.get("cat") ?? "All" };
}

function Header({ navigate, q: initial }: { navigate: SiteProps["navigate"]; q: string }) {
  const [q, setQ] = useState(initial);
  return (
    <header className="seedhaven-header">
      <button className="seedhaven-brand" onClick={() => navigate("/")}>
        <SeedLogo />
        <span>
          <strong>SeedHaven</strong>
          <small>free &amp; public files, shared peer to peer</small>
        </span>
      </button>
      <form
        className="seedhaven-search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(q.trim() ? `/?q=${encodeURIComponent(q.trim())}` : "/");
        }}
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search torrents…" aria-label="Search torrents" />
        <button type="submit">Search</button>
      </form>
    </header>
  );
}

function Health({ t }: { t: BuiltTorrent }) {
  const s = t.item.seeders;
  const level = s === 0 ? "dead" : s < 100 ? "low" : "good";
  return <span className={`seedhaven-health is-${level}`} title={s === 0 ? "Nobody is sharing this" : `${s} people sharing the whole thing`} />;
}

function Listing({ q, cat, navigate }: { q: string; cat: string; navigate: SiteProps["navigate"] }) {
  const items = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return allTorrents().filter(
      (t) => (cat === "All" || t.item.category === cat) && words.every((w) => `${t.item.title} ${t.item.category} ${t.item.uploader}`.toLowerCase().includes(w)),
    );
  }, [q, cat]);
  return (
    <>
      <div className="seedhaven-intro">
        <p>
          Everything here is free to share: public domain, Creative Commons or open source. Pick a torrent, then download the{" "}
          <strong>.torrent</strong> file or use the <strong>magnet link</strong>.
        </p>
      </div>
      <nav className="seedhaven-cats">
        {CATS.map((c) => (
          <button key={c} className={c === cat ? "is-active" : ""} onClick={() => navigate(c === "All" ? "/" : `/?cat=${c}`)}>
            {c}
          </button>
        ))}
      </nav>
      <table className="seedhaven-table">
        <thead>
          <tr>
            <th>Type</th>
            <th>Name</th>
            <th>Uploaded</th>
            <th />
            <th className="num">Size</th>
            <th className="num" title="Seeders: people who have the whole thing and share it">
              SE
            </th>
            <th className="num" title="Leechers: people still downloading">
              LE
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.item.id} className={t.item.seeders === 0 ? "is-dead" : undefined}>
              <td className="seedhaven-cat">{t.item.category}</td>
              <td>
                <a
                  href={`/t/${t.item.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/t/${t.item.id}`);
                  }}
                >
                  {t.item.title}
                </a>
                <div className="seedhaven-by">
                  by {t.item.uploader}
                  {t.item.trusted && <span className="seedhaven-trusted">trusted</span>}
                </div>
              </td>
              <td className="seedhaven-date">{t.item.uploaded}</td>
              <td className="seedhaven-icons">
                <a
                  href={t.magnet}
                  title="Magnet link"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(t.magnet);
                  }}
                >
                  <MagnetMark />
                </a>
                <Health t={t} />
              </td>
              <td className="num">{formatBytes(t.meta.length)}</td>
              <td className="num seedhaven-se">{t.item.seeders}</td>
              <td className="num seedhaven-le">{t.item.leechers}</td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td colSpan={7} className="seedhaven-none">
                No torrents match “{q}”.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function Detail({ id, navigate, download }: { id: string; navigate: SiteProps["navigate"]; download: SiteProps["download"] }) {
  const t = getTorrent(id);
  const [copied, setCopied] = useState(false);
  if (!t) return <NotFound navigate={navigate} />;
  const { item, meta } = t;
  const dead = item.seeders === 0;
  return (
    <article className="seedhaven-detail">
      <button className="seedhaven-back" onClick={() => navigate("/")}>
        ← All torrents
      </button>
      <h1>{item.title}</h1>
      <div className="seedhaven-detail-grid">
        <dl className="seedhaven-facts">
          <dt>Type</dt>
          <dd>{item.category}</dd>
          <dt>Files</dt>
          <dd>{meta.files.length}</dd>
          <dt>Size</dt>
          <dd>{formatBytes(meta.length)}</dd>
          <dt>Uploaded</dt>
          <dd>{item.uploaded}</dd>
          <dt>By</dt>
          <dd>
            {item.uploader} {item.trusted && <span className="seedhaven-trusted">trusted</span>}
          </dd>
          <dt>Seeders</dt>
          <dd className={dead ? "is-bad" : "is-ok"}>{item.seeders}</dd>
          <dt>Leechers</dt>
          <dd>{item.leechers}</dd>
          <dt>Info hash</dt>
          <dd className="mono">{meta.infoHash.toUpperCase()}</dd>
        </dl>
        <div className="seedhaven-get">
          <button className="seedhaven-btn" onClick={() => download(t.fileName, t.bytes, `http://seedhaven.swaraj/download/${item.id}.torrent`)}>
            <DownMark /> Download .torrent
          </button>
          <button className="seedhaven-btn is-ghost" onClick={() => navigate(t.magnet)}>
            <MagnetMark /> Open magnet link
          </button>
          <button
            className="seedhaven-link"
            onClick={() => {
              void navigator.clipboard?.writeText(t.magnet).catch(() => undefined);
              setCopied(true);
            }}
          >
            {copied ? "Magnet link copied" : "Copy magnet link"}
          </button>
          {dead && <p className="seedhaven-warn">No seeders right now: nobody is sharing this, so it won’t download.</p>}
        </div>
      </div>
      <p className="seedhaven-desc">{item.description}</p>
      <h3>Files</h3>
      <ul className="seedhaven-files">
        {meta.files.map((f) => (
          <li key={f.path.join("/")}>
            <span className="mono">{f.path.join("/")}</span>
            <span>{formatBytes(f.length)}</span>
          </li>
        ))}
      </ul>
      <h3>Magnet link</h3>
      <code className="seedhaven-magnet">{t.magnet}</code>
    </article>
  );
}

function NotFound({ navigate }: { navigate: SiteProps["navigate"] }) {
  return (
    <div className="seedhaven-none">
      <p>That torrent isn’t here.</p>
      <button className="seedhaven-btn" onClick={() => navigate("/")}>
        Back to all torrents
      </button>
    </div>
  );
}

function SeedHaven({ path, navigate, download }: SiteProps) {
  const { p, q, cat } = parse(path);
  const detail = p.match(/^\/t\/([a-z0-9-]+)\/?$/);
  return (
    <div className="seedhaven">
      <Header key={q} navigate={navigate} q={q} />
      <main className="seedhaven-main">
        {detail ? <Detail id={detail[1]} navigate={navigate} download={download} /> : p === "/" ? <Listing q={q} cat={cat} navigate={navigate} /> : <NotFound navigate={navigate} />}
      </main>
      <footer className="seedhaven-footer">
        {catalog.length} torrents · SeedHaven only lists files their authors allow everyone to share. We don’t host files:
        peers do.
      </footer>
    </div>
  );
}

const manifest: SiteManifest = {
  host: "seedhaven.swaraj",
  title: "SeedHaven",
  favicon: <SeedLogo size={16} />,
  component: SeedHaven,
  bookmark: { label: "SeedHaven", order: 10 },
};

export default manifest;
