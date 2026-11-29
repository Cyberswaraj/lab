import { useEffect } from "react";
import {
  APK_SHA256,
  EXE_SHA256,
  PIGEON_KEY_FINGERPRINT,
  PIGEON_KEY_USERID,
  SHA256SUMS,
  formatSize,
  groupHash,
  pigeonFiles,
  type ServedFile,
} from "../../content/pigeon";
import type { SiteManifest, SiteProps } from "../../os/types";
import "./pigeon.css";

/* pigeon.swaraj: the official release page of the (fictional) Pigeon Messenger. Real hashes, real signature. */

export const PigeonLogo = ({ size = 24 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
    <path d="M3 13.5c3.2.4 5.6-.4 7.3-2.6L14 6c1-1.3 2.8-1.6 4.1-.6l2.4 1.8-2.6.7c.4 3.9-1.5 8-6.4 9.3L9 20l-.7-3.4C5.6 16.4 3.9 15.3 3 13.5z" />
    <circle cx="16.6" cy="7.6" r="0.6" fill="currentColor" stroke="none" />
  </svg>
);

const fpGroups = PIGEON_KEY_FINGERPRINT.match(/.{4}/g)!;

function Fingerprint() {
  return (
    <code className="pigeon-fp" aria-label="Key fingerprint">
      {fpGroups.map((g, i) => (
        <span key={i} className={i === 5 ? "pigeon-fp-gap" : ""}>
          {g}
        </span>
      ))}
    </code>
  );
}

function Nav() {
  return (
    <header className="pigeon-nav">
      <a href="/" className="pigeon-brand">
        <PigeonLogo size={26} />
        Pigeon
      </a>
      <nav>
        <a href="/#features">Features</a>
        <a href="/download#verify">Verify</a>
        <a href="/download" className="pigeon-nav-cta">
          Download
        </a>
      </nav>
    </header>
  );
}

function Home() {
  return (
    <>
      <section className="pigeon-hero">
        <div>
          <p className="pigeon-eyebrow">Version 2.4.1 · released 20 Nov 2026</p>
          <h1>
            Private messages
            <br />
            that fly straight.
          </h1>
          <p className="pigeon-lede">
            Pigeon is a free, open-source messenger. Your messages are encrypted on your phone and can only be opened on
            your friend's phone. Not by us, not by anyone in between.
          </p>
          <div className="pigeon-hero-actions">
            <a href="/download" className="pigeon-btn">
              Download Pigeon
            </a>
            <a href="/download#verify" className="pigeon-btn pigeon-btn-ghost">
              How to verify
            </a>
          </div>
        </div>
        <div className="pigeon-phone" aria-hidden>
          <div className="pigeon-phone-bar">
            <PigeonLogo size={16} /> Meera
          </div>
          <div className="pigeon-bubble">Workshop at 12? 🕛</div>
          <div className="pigeon-bubble pigeon-bubble-me">Yes! Bringing my laptop.</div>
          <div className="pigeon-bubble">Check the download hash first 😉</div>
          <div className="pigeon-lock">🔒 End-to-end encrypted</div>
        </div>
      </section>
      <section className="pigeon-features" id="pigeon-features">
        {[
          ["Encrypted end to end", "Keys live on your device. The server only ever carries scrambled bytes."],
          ["No phone number games", "Pick a name, share a code. That's your contact."],
          ["Signed releases", "Every release is signed with our release key, so you can check it came from us."],
        ].map(([t, d]) => (
          <div key={t} className="pigeon-feature">
            <h3>{t}</h3>
            <p>{d}</p>
          </div>
        ))}
      </section>
    </>
  );
}

function FileCard({ file, os, sha, download }: { file: ServedFile; os: string; sha: string; download: SiteProps["download"] }) {
  return (
    <div className="pigeon-file">
      <div className="pigeon-file-head">
        <span className="pigeon-file-os">{os}</span>
        <span className="pigeon-file-size">{formatSize(file.size)}</span>
      </div>
      <code className="pigeon-file-name">{file.name}</code>
      <div className="pigeon-file-sha">
        <span>SHA-256</span>
        <code>{groupHash(sha)}</code>
      </div>
      <button className="pigeon-btn" onClick={() => download(file.name, file.data(), `/${file.name}`)}>
        Download {file.name.endsWith(".apk") ? ".apk" : ".exe"}
      </button>
    </div>
  );
}

function SmallFile({ file, note, download }: { file: ServedFile; note: string; download: SiteProps["download"] }) {
  return (
    <li className="pigeon-small">
      <div>
        <code>{file.name}</code>
        <span>{note}</span>
      </div>
      <button className="pigeon-btn pigeon-btn-ghost pigeon-btn-sm" onClick={() => download(file.name, file.data(), `/${file.name}`)}>
        Download
      </button>
    </li>
  );
}

function Download({ download }: { download: SiteProps["download"] }) {
  return (
    <>
      <section className="pigeon-section">
        <p className="pigeon-eyebrow">Pigeon 2.4.1</p>
        <h1 className="pigeon-h1">Download</h1>
        <p className="pigeon-lede">
          Get Pigeon only from this page. We don't run mirrors, and we never send the app by mail or chat.
        </p>
        <div className="pigeon-files">
          <FileCard file={pigeonFiles.apk} os="Android" sha={APK_SHA256} download={download} />
          <FileCard file={pigeonFiles.exe} os="Windows" sha={EXE_SHA256} download={download} />
        </div>
      </section>

      <section className="pigeon-section pigeon-verify" id="pigeon-verify">
        <p className="pigeon-eyebrow">Don't trust, verify</p>
        <h2>Check your download</h2>
        <div className="pigeon-verify-grid">
          <div>
            <p>
              <strong>1. The hash.</strong> <code>SHA256SUMS</code> lists the SHA-256 hash of every file. If your file
              gives the same hash, you have exactly the bytes we published.
            </p>
            <pre className="pigeon-pre">{SHA256SUMS}</pre>
            <p>
              <strong>2. The signature.</strong> Anyone who can change the file can also change a hash next to it. So we
              sign <code>SHA256SUMS</code> with our release key. The signature is in <code>SHA256SUMS.asc</code>. It
              only checks out with our public key, and only if not one byte of the list was changed.
            </p>
            <ul className="pigeon-smalls">
              <SmallFile file={pigeonFiles.sums} note="hashes of the release files" download={download} />
              <SmallFile file={pigeonFiles.sig} note="our signature over SHA256SUMS" download={download} />
              <SmallFile file={pigeonFiles.key} note="our public key (to check the signature)" download={download} />
            </ul>
          </div>
          <aside className="pigeon-keycard">
            <span className="pigeon-keycard-label">Release signing key</span>
            <strong>{PIGEON_KEY_USERID}</strong>
            <span className="pigeon-keycard-label">Fingerprint</span>
            <Fingerprint />
            <p>
              Whatever key you use to check our releases, its fingerprint must be exactly this one. A key with the same
              name but another fingerprint is not ours.
            </p>
          </aside>
        </div>
        <div className="pigeon-howto">
          <h3>In a terminal</h3>
          <pre className="pigeon-pre">
            <span className="pigeon-c"># check the signature on the list of hashes</span>
            {"\n"}gpg --import pigeon-release-key.asc{"\n"}gpg --verify SHA256SUMS.asc SHA256SUMS{"\n\n"}
            <span className="pigeon-c"># then check your file against the list</span>
            {"\n"}sha256sum -c --ignore-missing SHA256SUMS
          </pre>
        </div>
      </section>
    </>
  );
}

function NotFound() {
  return (
    <section className="pigeon-section pigeon-404">
      <h1 className="pigeon-h1">404</h1>
      <p className="pigeon-lede">This page flew away.</p>
      <a href="/" className="pigeon-btn">
        Back home
      </a>
    </section>
  );
}

function Pigeon({ path, download }: SiteProps) {
  const [route, hash = ""] = path.split("#");
  const page = route.split("?")[0].replace(/\/+$/, "") || "/";
  const anchor = page === "/verify" ? "verify" : hash;
  useEffect(() => {
    if (anchor) document.getElementById(`pigeon-${anchor}`)?.scrollIntoView({ behavior: "smooth" });
  }, [anchor]);
  return (
    <div className="pigeon">
      <Nav />
      {page === "/" ? <Home /> : page === "/download" || page === "/verify" ? <Download download={download} /> : <NotFound />}
      <footer className="pigeon-footer">
        <span>
          <PigeonLogo size={16} /> Pigeon Messenger · free software
        </span>
        <span>Releases signed by {fpGroups.slice(-2).join(" ")}</span>
      </footer>
    </div>
  );
}

const site: SiteManifest = {
  host: "pigeon.swaraj",
  title: "Pigeon Messenger",
  favicon: <PigeonLogo size={16} />,
  component: Pigeon,
  bookmark: { label: "Pigeon", order: 20 },
};

export default site;
