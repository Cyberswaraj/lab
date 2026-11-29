import { useEffect, useState } from "react";
import { formatSize, mirrorFiles } from "../../content/pigeon";
import type { SiteManifest, SiteProps } from "../../os/types";
import "./fastmirror.css";

/*
 * fastmirror.swaraj: an ad-heavy third-party download mirror. Its Pigeon apk has been tampered with, and it serves
 * its own SHA256SUMS.txt that matches the bad file (so a hash check against the mirror's own list says OK).
 * Its SHA256SUMS.txt.asc is the developer's real signature copied over, so `gpg --verify` says BAD signature.
 */

const Bolt = ({ size = 22 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
    <path d="M13.5 2 4 13.5h6.5L9 22l11-12.5h-6.8z" />
  </svg>
);

const ADS = [
  { title: "Your PC is 87% SLOW!", body: "Clean 2,381 junk files in one click.", cta: "Scan now" },
  { title: "Earn ₹50,000 / day", body: "This new coin is going 1000x. Don't miss out!", cta: "Join free" },
  { title: "FREE VPN – Unlimited", body: "Hide from hackers. 100% private.", cta: "Get it" },
];

const PRIZES = [
  "🎉 Congratulations! You are today's 1,000,000th visitor and won an iPhone 17!",
  "⚠️ Your computer has (3) viruses! Install CleanMaster Pro to remove them now.",
  "🔔 Allow notifications to continue to your download.",
];

function FastMirror({ download }: SiteProps) {
  const [popup, setPopup] = useState<string | null>(null);
  const [count, setCount] = useState(3);
  useEffect(() => {
    if (count <= 0) return;
    const t = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [count]);
  const ad = (i: number) => () => setPopup(PRIZES[i % PRIZES.length]);
  const get = (f: (typeof mirrorFiles)[keyof typeof mirrorFiles]) => download(f.name, f.data(), `/files/${f.name}`);

  return (
    <div className="fm">
      <div className="fm-ticker">
        <span>⚡ 100% SAFE ✔ VIRUS FREE ✔ NO REGISTRATION ✔ HIGH SPEED SERVERS ✔ 4,812,339 DOWNLOADS TODAY ✔ 100% SAFE ✔ VIRUS FREE ✔</span>
      </div>
      <header className="fm-head">
        <a href="/" className="fm-logo">
          <Bolt /> Fast<b>Mirror</b>
        </a>
        <div className="fm-search">
          <input placeholder="Search 2 million free apps…" aria-label="Search apps" />
          <button onClick={ad(1)}>Search</button>
        </div>
        <button className="fm-ad-btn fm-head-ad" onClick={ad(0)}>
          ⬇ FAST DOWNLOAD
        </button>
      </header>

      <div className="fm-body">
        <main className="fm-main">
          <p className="fm-crumbs">Home › Apps › Communication › Pigeon Messenger</p>
          <div className="fm-app">
            <div className="fm-app-icon">🐦</div>
            <div>
              <h1>Pigeon Messenger 2.4.1 APK – Free Download (Latest Version 2026)</h1>
              <p className="fm-stars">
                ★★★★★ <span>4.9 (12,483 votes)</span> · <span className="fm-safe">✔ Verified safe</span>
              </p>
            </div>
          </div>

          <button className="fm-ad-btn fm-big" onClick={ad(0)}>
            <span className="fm-ad-tag">Ad</span>▶ DOWNLOAD NOW (HIGH SPEED)
          </button>

          <section className="fm-box">
            <h2>Download Pigeon_v2.4.1_FastMirror.apk</h2>
            <dl className="fm-facts">
              <dt>Version</dt>
              <dd>2.4.1</dd>
              <dt>Size</dt>
              <dd>{formatSize(mirrorFiles.apk.size)}</dd>
              <dt>Uploaded by</dt>
              <dd>fm_uploader_77</dd>
              <dt>Antivirus</dt>
              <dd className="fm-safe">✔ Clean (scanned by 3 engines)</dd>
            </dl>
            {count > 0 ? (
              <p className="fm-wait">Your download link will appear in {count}…</p>
            ) : (
              <button className="fm-real" onClick={() => get(mirrorFiles.apk)}>
                Download {mirrorFiles.apk.name} ({formatSize(mirrorFiles.apk.size)})
              </button>
            )}
          </section>

          <button className="fm-ad-btn fm-big fm-alt" onClick={ad(2)}>
            <span className="fm-ad-tag">Ad</span>⬇ Start Download – Fast &amp; Free
          </button>

          <section className="fm-box">
            <h2>✔ Verified checksums</h2>
            <p>
              We check every file for you! Compare the SHA-256 below to make sure your download is not corrupted. Our
              files are signed for your safety.
            </p>
            <ul className="fm-files">
              <li>
                <code>{mirrorFiles.sums.name}</code>
                <button onClick={() => get(mirrorFiles.sums)}>download</button>
              </li>
              <li>
                <code>{mirrorFiles.sig.name}</code>
                <button onClick={() => get(mirrorFiles.sig)}>download</button>
              </li>
            </ul>
            <pre className="fm-pre">{mirrorFiles.sums.data()}</pre>
          </section>

          <p className="fm-disclaimer">
            FastMirror is not affiliated with the developers of the apps listed. All trademarks belong to their owners.
            Files are uploaded by users.
          </p>
        </main>

        <aside className="fm-side">
          {ADS.map((a, i) => (
            <button key={a.title} className={`fm-banner fm-banner-${i}`} onClick={ad(i)}>
              <span className="fm-ad-tag">Ad</span>
              <strong>{a.title}</strong>
              <span>{a.body}</span>
              <em>{a.cta} ›</em>
            </button>
          ))}
          <div className="fm-top">
            <h3>Top downloads</h3>
            <ol>
              {["WhatsUp Plus Gold", "Minecraft Free Full", "Photoshop Crack 2026", "Pigeon Messenger", "Free Diamonds Hack"].map((n) => (
                <li key={n}>
                  <button onClick={ad(1)}>{n}</button>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>

      {popup && (
        <div className="fm-popup-wrap" onClick={() => setPopup(null)}>
          <div className="fm-popup" onClick={(e) => e.stopPropagation()}>
            <p className="fm-popup-msg">{popup}</p>
            <p className="fm-popup-note">
              That button was an ad, not the download. Sites like this earn money from ads that look like download
              buttons.
            </p>
            <button onClick={() => setPopup(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

const site: SiteManifest = {
  host: "fastmirror.swaraj",
  title: "FastMirror – Free APK Downloads",
  favicon: (
    <span style={{ color: "var(--highlight)", display: "grid" }}>
      <Bolt size={16} />
    </span>
  ),
  component: FastMirror,
  bookmark: { label: "FastMirror", order: 30 },
};

export default site;
