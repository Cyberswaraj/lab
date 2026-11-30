import { useEffect } from "react";
import { os } from "../../os/api";
import type { SiteManifest } from "../../os/types";
import type { Inferred, SignalKind } from "../../privacy/adnet";
import { useCurrentAdProfile } from "../../privacy/ui";
import "./adnet.css";

/*
 * adnet.swaraj: the ad network's "your ad profile" page, like the ad-settings pages big ad companies offer.
 * Shows what AdNet has linked to this browser's cookie.
 */

const SECTIONS: { kind: SignalKind; title: string; blurb: string }[] = [
  { kind: "interest", title: "Interests", blurb: "What you like. Sold to brands that want to reach people like you." },
  { kind: "pain", title: "Pain points", blurb: "What worries you. Worried people click more and compare prices less." },
  { kind: "preference", title: "Preferences & habits", blurb: "How, when and on what you browse and buy." },
];

function Section({ title, blurb, items }: { title: string; blurb: string; items: Inferred[] }) {
  return (
    <section className="adnet-card">
      <h2>{title}</h2>
      <p className="adnet-muted">{blurb}</p>
      {items.length === 0 ? <p className="adnet-empty">Nothing yet.</p> : (
        <ul>
          {items.map((i) => (
            <li key={i.label}><strong>{i.label}</strong><span>learned from: {i.from.join(", ")}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AdNet() {
  const { cookie, profile, others } = useCurrentAdProfile();
  const counts = profile ? { interest: profile.interest.length, pain: profile.pain.length, preference: profile.preference.length } : null;

  useEffect(() => {
    os.emit({ type: "custom", name: "privacy:profile-viewed", data: { cookie: cookie ?? null, counts } });
  }, [cookie, counts?.interest, counts?.pain, counts?.preference]); // re-report when the profile grows

  return (
    <div className="adnet">
      <header className="adnet-head">
        <span className="adnet-brand">AdNet</span>
        <span className="adnet-muted">Relevant ads, everywhere you go.</span>
      </header>
      <main className="adnet-main">
        <h1>Your ad profile</h1>
        {cookie ? (
          <p className="adnet-id">Browser ID <code>{cookie}</code> · stored in a cookie on every site that shows our ads</p>
        ) : (
          <p className="adnet-id">We don’t recognise this browser yet. Visit a site with our ads and we’ll get to know you.</p>
        )}
        <div className="adnet-grid">
          {SECTIONS.map((s) => <Section key={s.kind} title={s.title} blurb={s.blurb} items={profile?.[s.kind] ?? []} />)}
        </div>
        {others > 0 && (
          <p className="adnet-kept">
            We also keep {others} older {others === 1 ? "profile" : "profiles"} from {others === 1 ? "a browser ID" : "browser IDs"} that
            no longer visit. Deleting a cookie removes the ID from your browser, not the data from our servers.
          </p>
        )}
      </main>
      <footer className="adnet-foot">Fictional ad network inside the lab. Nothing leaves your browser.</footer>
    </div>
  );
}

const site: SiteManifest = {
  host: "adnet.swaraj",
  title: "AdNet",
  favicon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="0.8" fill="currentColor" /></svg>,
  component: AdNet,
};

export default site;
