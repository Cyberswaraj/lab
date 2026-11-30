import type { SiteManifest, SiteProps } from "../../os/types";
import { AdSlot, useTrackerTag } from "../../privacy/ui";
import "./gamezone.css";

/* gamezone.swaraj: game news and reviews, funded by ads. Pages load the AdNet tracker. */

const PAGES = {
  "/starfall": {
    kicker: "Review",
    title: "Starfall Odyssey: worth it on PlayStation?",
    body: [
      "Starfall Odyssey is a space adventure with gorgeous planets and a slow first hour. On PlayStation it runs smoothly and loads fast.",
      "Verdict: 8/10. Wait for a sale if the launch price feels steep.",
    ],
  },
  "/deals": {
    kicker: "Deals",
    title: "This week’s game deals",
    body: [
      "Prices move all the time, and not always for everyone at once. Check more than one store before you pay.",
      "Starfall Odyssey is listed at bazaar.swaraj this week.",
    ],
  },
} as const;
type PagePath = keyof typeof PAGES;

function Page({ path }: { path: PagePath }) {
  const p = PAGES[path];
  const { tracked } = useTrackerTag(`gamezone.swaraj${path}`);
  return (
    <div className="gamezone-layout">
      <article>
        <span className="gamezone-kicker">{p.kicker}</span>
        <h1>{p.title}</h1>
        {p.body.map((t) => <p key={t}>{t}</p>)}
        {path === "/deals" && <a className="gamezone-link" href="http://bazaar.swaraj/starfall">Go to bazaar.swaraj →</a>}
      </article>
      <AdSlot className="gamezone-ad" tracked={tracked} />
    </div>
  );
}

function GameZone({ path }: SiteProps) {
  const p = path.split(/[?#]/)[0] as PagePath;
  return (
    <div className="gamezone">
      <header className="gamezone-head">
        <a href="/" className="gamezone-brand">GAME<span>ZONE</span></a>
        <nav>
          <a href="/starfall">Reviews</a>
          <a href="/deals">Deals</a>
        </nav>
      </header>
      {PAGES[p] ? <Page key={p} path={p} /> : (
        <main className="gamezone-home">
          <h1>Latest</h1>
          {(Object.keys(PAGES) as PagePath[]).map((k) => (
            <a key={k} href={k} className="gamezone-card">
              <span className="gamezone-kicker">{PAGES[k].kicker}</span>
              <strong>{PAGES[k].title}</strong>
            </a>
          ))}
        </main>
      )}
      <footer className="gamezone-foot">Fictional site inside the lab.</footer>
    </div>
  );
}

const site: SiteManifest = {
  host: "gamezone.swaraj",
  title: "GameZone",
  favicon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="3" y="7" width="18" height="11" rx="4" /><path d="M8 11v3M6.5 12.5h3M16 12h.01M18 14h.01" /></svg>,
  component: GameZone,
};

export default site;
