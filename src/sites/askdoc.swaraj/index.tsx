import type { SiteManifest, SiteProps } from "../../os/types";
import { AdSlot, useTrackerTag } from "../../privacy/ui";
import "./askdoc.css";

/* askdoc.swaraj: a free health and life Q&A site, paid for by ads. Each article loads the AdNet tracker. */

const ARTICLES = {
  "/sleep": {
    title: "Can’t sleep? What actually helps",
    body: [
      "Lying awake at 2 a.m. scrolling your phone? You’re not alone. Screens, stress and late caffeine are the usual suspects.",
      "Keep the same wake-up time every day, put the phone in another room, and stop caffeine after lunch. If it lasts for weeks, talk to a doctor.",
    ],
  },
  "/money": {
    title: "Money stress at the end of the month",
    body: [
      "If your salary runs out before the month does, write down every expense for two weeks. Most people find one or two big leaks.",
      "Be careful with instant loan apps: the fees can be far higher than they look.",
    ],
  },
} as const;
type ArticlePath = keyof typeof ARTICLES;

function Article({ path, navigate }: { path: ArticlePath; navigate: SiteProps["navigate"] }) {
  const a = ARTICLES[path];
  const { tracked } = useTrackerTag(`askdoc.swaraj${path}`);
  return (
    <div className="askdoc-layout">
      <article className="askdoc-article">
        <a className="askdoc-back" href="/" onClick={(e) => { e.preventDefault(); navigate("/"); }}>← All questions</a>
        <h1>{a.title}</h1>
        {a.body.map((p) => <p key={p}>{p}</p>)}
      </article>
      <AdSlot className="askdoc-ad" tracked={tracked} />
    </div>
  );
}

function AskDoc({ path, navigate }: SiteProps) {
  const p = path.split(/[?#]/)[0] as ArticlePath;
  return (
    <div className="askdoc">
      <header className="askdoc-head">
        <span className="askdoc-brand">ask<b>doc</b></span>
        <span className="askdoc-tagline">Free answers to life’s questions</span>
      </header>
      {ARTICLES[p] ? <Article key={p} path={p} navigate={navigate} /> : (
        <main className="askdoc-home">
          <h1>Popular questions</h1>
          <ul>
            {(Object.keys(ARTICLES) as ArticlePath[]).map((k) => (
              <li key={k}><a href={k}>{ARTICLES[k].title}</a></li>
            ))}
          </ul>
        </main>
      )}
      <footer className="askdoc-foot">askdoc.swaraj is free because advertisers pay for it. Fictional site inside the lab.</footer>
    </div>
  );
}

const site: SiteManifest = {
  host: "askdoc.swaraj",
  title: "AskDoc",
  favicon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  component: AskDoc,
};

export default site;
