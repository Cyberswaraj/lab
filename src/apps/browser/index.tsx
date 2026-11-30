import { Component, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { os, useFiles, useProfile } from "../../os/api";
import { siteByHost, sites } from "../../os/registry";
import type { AppManifest, AppProps, Path, SiteManifest } from "../../os/types";
import { activeWindowId, useWindows } from "../../os/windows";
import { useDownloads, type DownloadItem } from "./downloads";
import { Shield } from "./shield";
import { displayUrl, HOME, parseUrl } from "./url";
import "./browser.css";

/*
 * The lab browser: opens the mock *.swaraj sites (src/sites/<host>/index.tsx).
 * Sites get { path, navigate, download }. Plain <a href> links inside a site also work: http(s)/relative links
 * navigate in this window, magnet: links open the Torrents app.
 */

const Icon = {
  globe: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9S9.4 5.8 12 3z" />
    </svg>
  ),
  back: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  ),
  fwd: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  ),
  reload: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />
    </svg>
  ),
  home: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" />
    </svg>
  ),
  download: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  ),
  file: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
    </svg>
  ),
};

const NO_DOWNLOADS: DownloadItem[] = [];

interface Nav {
  stack: string[];
  idx: number;
  nonce: number; // bumps on reload to remount the page
}

function BrowserApp({ args, setTitle, windowId }: AppProps) {
  const [nav, setNav] = useState<Nav>(() => ({ stack: [normalizeStart(args.url)], idx: 0, nonce: 0 }));
  const href = nav.stack[nav.idx];
  const parsed = useMemo(() => parseUrl(href), [href]);
  const site = parsed.kind === "lab" ? siteByHost(parsed.host) : undefined;
  const [editing, setEditing] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [panel, setPanel] = useState(false);
  const [flash, setFlash] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);
  const addrRef = useRef<HTMLInputElement>(null);
  const profile = useProfile();

  // Title + event for every page view.
  useEffect(() => {
    setTitle(site ? site.title : parsed.kind === "lab" ? `${parsed.host} not found` : "Browser");
    os.emit({ type: "browser:navigated", url: href });
    pageRef.current?.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href, nav.nonce]);

  const go = useCallback(
    (input: string) => {
      const cur = parseUrl(href);
      const p = parseUrl(input, cur.kind === "lab" ? cur : undefined);
      if (p.kind === "empty") return;
      if (p.kind === "magnet") {
        os.openApp("torrents", { url: p.href });
        return;
      }
      const next = p.kind === "lab" ? p.href : p.input;
      setNav((n) => {
        if (n.stack[n.idx] === next) return { ...n, nonce: n.nonce + 1 };
        return { stack: [...n.stack.slice(0, n.idx + 1), next], idx: n.idx + 1, nonce: n.nonce };
      });
      setEditing(null);
      setPanel(false);
    },
    [href],
  );

  // Opened again with a URL (os.openApp("browser", { url })).
  const lastArg = useRef(args.url);
  useEffect(() => {
    if (args.url && args.url !== lastArg.current) go(args.url);
    lastArg.current = args.url;
  }, [args.url, go]);

  const download = useCallback(
    (name: string, data: Uint8Array | string, url?: string): Path => {
      const dir = os.fs.resolve("~/Downloads");
      os.fs.mkdir(dir);
      const safe = name.replace(/[/\\]/g, "_") || "download";
      const path = os.fs.uniqueName(dir, safe);
      os.fs.write(path, data);
      const size = typeof data === "string" ? new TextEncoder().encode(data).length : data.length;
      const host = parsed.kind === "lab" ? parsed.host : "unknown.swaraj";
      const fullUrl = url ? (parseUrl(url, parsed.kind === "lab" ? parsed : undefined) as { href?: string }).href ?? url : `http://${host}/${encodeURIComponent(safe)}`;
      const saved = path.split("/").pop()!;
      useDownloads.getState().add(os.profile().id, { id: `${Date.now()}-${Math.random()}`, name: saved, path, url: fullUrl, size, at: Date.now() });
      os.emit({ type: "download:completed", url: fullUrl, path });
      os.notify(`Downloaded ${saved} to Downloads`, { kind: "success" });
      setFlash((f) => f + 1);
      return path;
    },
    [parsed],
  );

  // Make ordinary <a href> links inside sites work.
  const onClickCapture = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
    if (!a || !pageRef.current?.contains(a) || a.hasAttribute("data-native")) return;
    const target = a.getAttribute("href")!;
    e.preventDefault();
    if (target.startsWith("#")) {
      pageRef.current.querySelector(`[id="${CSS.escape(target.slice(1))}"]`)?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    go(target);
  };
  const onMouseOver = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null;
    const t = a?.getAttribute("href") ?? null;
    if (!t) return setHover(null);
    if (t.startsWith("magnet:")) return setHover(t.length > 64 ? t.slice(0, 64) + "…" : t);
    const p = parseUrl(t, parsed.kind === "lab" ? parsed : undefined);
    setHover(p.kind === "lab" ? p.href : t);
  };

  const canBack = nav.idx > 0;
  const canFwd = nav.idx < nav.stack.length - 1;
  const bookmarks = sites.filter((s) => s.bookmark).sort((a, b) => a.bookmark!.order - b.bookmark!.order);
  const downloads = useDownloads((s) => s.byProfile[profile.id] ?? NO_DOWNLOADS);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "l") {
      if (e.defaultPrevented || activeWindowId(useWindows.getState().windows) !== windowId) return;
      e.preventDefault();
      if (editing === null) setEditing(displayUrl(href)); // The new input auto-focuses and selects its text.
      else {
        addrRef.current?.focus();
        addrRef.current?.select();
      }
    } else if (e.altKey && e.key === "ArrowLeft" && canBack) setNav((n) => ({ ...n, idx: n.idx - 1 }));
    else if (e.altKey && e.key === "ArrowRight" && canFwd) setNav((n) => ({ ...n, idx: n.idx + 1 }));
  };

  return (
    <div className="browser" onKeyDown={onKeyDown}>
      <div className="browser-toolbar">
        <button className="browser-btn" title="Back" disabled={!canBack} onClick={() => setNav((n) => ({ ...n, idx: n.idx - 1 }))}>
          {Icon.back}
        </button>
        <button className="browser-btn" title="Forward" disabled={!canFwd} onClick={() => setNav((n) => ({ ...n, idx: n.idx + 1 }))}>
          {Icon.fwd}
        </button>
        <button className="browser-btn" title="Reload" onClick={() => setNav((n) => ({ ...n, nonce: n.nonce + 1 }))}>
          {Icon.reload}
        </button>
        <button className="browser-btn" title="Start page" onClick={() => go(HOME)}>
          {Icon.home}
        </button>
        <form
          className="browser-address"
          onSubmit={(e) => {
            e.preventDefault();
            go(editing ?? href);
            addrRef.current?.blur();
          }}
        >
          <span className="browser-address-icon">{site?.favicon ?? Icon.globe}</span>
          {editing === null ? (
            <button type="button" className="browser-address-view" onClick={() => setEditing(displayUrl(href))} title="Click to type an address">
              <AddressView href={href} />
            </button>
          ) : (
            <input
              ref={addrRef}
              autoFocus
              spellCheck={false}
              aria-label="Address"
              value={editing}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setEditing(e.target.value)}
              onBlur={() => setEditing(null)}
              onKeyDown={(e) => e.key === "Escape" && (setEditing(null), e.currentTarget.blur())}
              placeholder="Type a .swaraj address, e.g. pigeon.swaraj"
            />
          )}
        </form>
        <Shield onChanged={() => setNav((n) => ({ ...n, nonce: n.nonce + 1 }))} />
        <div className="browser-dl-wrap">
          <button
            key={flash}
            className={`browser-btn browser-dl-btn${flash ? " is-flash" : ""}${panel ? " is-active" : ""}`}
            title="Downloads"
            onClick={() => setPanel((p) => !p)}
          >
            {Icon.download}
            {downloads.length > 0 && <span className="browser-dl-badge">{downloads.length}</span>}
          </button>
          {panel && <DownloadsPanel items={downloads} onClose={() => setPanel(false)} />}
        </div>
      </div>

      {bookmarks.length > 0 && (
        <nav className="browser-bookmarks">
          {bookmarks.map((b) => (
            <button key={b.host} className={`browser-bookmark${site?.host === b.host ? " is-current" : ""}`} onClick={() => go(`http://${b.host}/`)}>
              <span className="browser-bookmark-icon">{b.favicon ?? <Letter host={b.host} />}</span>
              {b.bookmark!.label}
            </button>
          ))}
        </nav>
      )}

      <div className="browser-progress" key={`${href}|${nav.nonce}`} />

      <div className="browser-page" ref={pageRef} onClickCapture={onClickCapture} onMouseOver={onMouseOver} onMouseLeave={() => setHover(null)}>
        <SiteBoundary key={`${href}|${nav.nonce}`} host={parsed.kind === "lab" ? parsed.host : ""}>
          {site && parsed.kind === "lab" ? (
            <site.component path={parsed.path} navigate={go} download={download} />
          ) : (
            <NotFound parsed={parsed} go={go} />
          )}
        </SiteBoundary>
      </div>
      {hover && <div className="browser-status">{hover}</div>}
    </div>
  );
}

function normalizeStart(url?: string) {
  if (!url) return HOME;
  const p = parseUrl(url);
  return p.kind === "lab" ? p.href : p.kind === "outside" ? p.input : HOME;
}

function AddressView({ href }: { href: string }) {
  const p = parseUrl(href);
  if (p.kind !== "lab") return <span className="browser-address-host">{href}</span>;
  return (
    <>
      <span className="browser-address-scheme">http://</span>
      <span className="browser-address-host">{p.host}</span>
      {p.path !== "/" && <span className="browser-address-path">{p.path}</span>}
    </>
  );
}

function Letter({ host }: { host: string }) {
  return <span className="browser-letter">{host[0]?.toUpperCase()}</span>;
}

function DownloadsPanel({ items, onClose }: { items: DownloadItem[]; onClose(): void }) {
  useFiles(); // re-render when files are deleted or renamed
  const profile = useProfile();
  return (
    <div className="browser-dl-panel" role="dialog" aria-label="Downloads">
      <header>
        <strong>Downloads</strong>
        <span>saved to ~/Downloads</span>
        {items.length > 0 && (
          <button className="browser-link-btn" onClick={() => useDownloads.getState().clear(profile.id)}>
            Clear list
          </button>
        )}
      </header>
      {items.length === 0 ? (
        <p className="browser-dl-empty">Nothing downloaded yet. Files you download from the lab sites show up here.</p>
      ) : (
        <ul>
          {items.map((d) => {
            const exists = os.fs.exists(d.path);
            const host = parseUrl(d.url);
            return (
              <li key={d.id} className={exists ? "" : "is-gone"}>
                <span className="browser-dl-icon">{Icon.file}</span>
                <div className="browser-dl-meta">
                  <span className="browser-dl-name">{d.name}</span>
                  <span className="browser-dl-sub">
                    {exists ? formatBytes(d.size) : "Deleted"} · {host.kind === "lab" ? host.host : "lab"}
                  </span>
                </div>
                {exists && (
                  <div className="browser-dl-actions">
                    <button
                      onClick={() => {
                        os.openFile(d.path);
                        onClose();
                      }}
                    >
                      Open
                    </button>
                    <button
                      onClick={() => {
                        os.openApp("files", { path: d.path.slice(0, d.path.lastIndexOf("/")) || "/" });
                        onClose();
                      }}
                    >
                      Show in Files
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const formatBytes = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

function NotFound({ parsed, go }: { parsed: ReturnType<typeof parseUrl>; go(url: string): void }) {
  const known = sites.filter((s) => s.host !== "start.swaraj").sort((a, b) => (a.bookmark?.order ?? 99) - (b.bookmark?.order ?? 99));
  const outside = parsed.kind === "outside";
  return (
    <div className="browser-error">
      <div className="browser-error-card">
        <div className="browser-error-glyph">{Icon.globe}</div>
        <h1>{outside ? "This browser only opens .swaraj sites" : "No site at this address"}</h1>
        {outside ? (
          <p>
            The lab has no internet. <code>{parsed.input}</code> is a real-world address, so it can't open here. Everything
            in the workshop lives on pretend websites that end in <code>.swaraj</code>.
          </p>
        ) : (
          <p>
            There is no lab site called <code>{parsed.kind === "lab" ? parsed.host : "?"}</code>. Check the spelling, or pick one
            of these:
          </p>
        )}
        <div className="browser-error-sites">
          {known.map((s: SiteManifest) => (
            <button key={s.host} onClick={() => go(`http://${s.host}/`)}>
              <span className="browser-bookmark-icon">{s.favicon ?? <Letter host={s.host} />}</span>
              <span>
                <strong>{s.host}</strong>
                <small>{s.title}</small>
              </span>
            </button>
          ))}
        </div>
        <button className="browser-primary" onClick={() => go(HOME)}>
          Go to the start page
        </button>
      </div>
    </div>
  );
}

/** One broken site must not take the window down. */
class SiteBoundary extends Component<{ host: string; children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`site ${this.props.host} crashed`, error, info.componentStack);
  }
  render() {
    if (this.state.error)
      return (
        <div className="browser-error">
          <div className="browser-error-card">
            <h1>This page stopped working</h1>
            <p>
              <code>{this.props.host}</code> hit an error: {this.state.error.message}. Try reload.
            </p>
          </div>
        </div>
      );
    return this.props.children;
  }
}

const manifest: AppManifest = {
  id: "browser",
  name: "Browser",
  icon: Icon.globe,
  component: BrowserApp,
  defaultSize: { width: 1040, height: 680 },
  order: 30,
};

export default manifest;
