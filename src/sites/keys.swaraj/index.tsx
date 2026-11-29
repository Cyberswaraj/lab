import * as openpgp from "openpgp";
import { useMemo, useState } from "react";
import { PIGEON_KEY_CREATED, PIGEON_KEY_FINGERPRINT, PIGEON_KEY_USERID, PIGEON_PUBLIC_KEY } from "../../content/pigeon";
import { matchesLabMailUserId } from "../../os/mail-address";
import { formatFingerprint, pgp, useKeyring, type StoredKey } from "../../crypto/pgp";
import { useProfile } from "../../os/api";
import type { SiteManifest, SiteProps } from "../../os/types";
import "./keys.css";

/*
 * keys.swaraj: a mock OpenPGP key server. Lists the keys people published (pgp.keyserver()) plus the Pigeon release
 * key, which is always there. Search, download a key as .asc, upload (paste) a public key.
 */

const PIGEON: StoredKey = {
  fingerprint: PIGEON_KEY_FINGERPRINT,
  keyId: PIGEON_KEY_FINGERPRINT.slice(-16),
  userId: PIGEON_KEY_USERID,
  created: PIGEON_KEY_CREATED,
  publicArmored: PIGEON_PUBLIC_KEY,
};

/** "Alice <alice@mail.swaraj>" -> { name, email } */
const splitUid = (uid: string) => {
  const m = uid.match(/^(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1] || m[2], email: m[2] } : { name: uid, email: "" };
};

/** File name for a downloaded key: pigeon-release-key.asc, alice.asc ... */
export const keyFileName = (k: StoredKey) =>
  k.fingerprint === PIGEON_KEY_FINGERPRINT
    ? "pigeon-release-key.asc"
    : `${(splitUid(k.userId).email.split("@")[0] || k.keyId).toLowerCase().replace(/[^a-z0-9._-]/g, "-")}.asc`;

const matches = (k: StoredKey, q: string) => {
  const s = q.trim().toLowerCase().replace(/^0x/, "").replace(/\s+/g, "");
  if (!s) return true;
  return k.userId.toLowerCase().replace(/\s+/g, "").includes(s) || matchesLabMailUserId(k.userId, q) || k.fingerprint.toLowerCase().includes(s);
};

const KeyGlyph = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="15" r="4" />
    <path d="M11 12l9-9M17 6l3 3M14 9l2 2" />
  </svg>
);

function KeyRow({ k, download, official }: { k: StoredKey; download: SiteProps["download"]; official?: boolean }) {
  const [open, setOpen] = useState(false);
  const { name, email } = splitUid(k.userId);
  return (
    <li className={`keys-row${official ? " is-official" : ""}`}>
      <div className="keys-row-main">
        <span className="keys-row-icon">
          <KeyGlyph />
        </span>
        <div className="keys-row-who">
          <strong>
            {name} {official && <span className="keys-tag">release key</span>}
          </strong>
          <span>{email}</span>
        </div>
        <div className="keys-row-fp" title="Fingerprint: the hash of the public key. Compare it with what the owner tells you.">
          {formatFingerprint(k.fingerprint)}
        </div>
        <div className="keys-row-actions">
          <button className="keys-btn keys-btn-ghost" onClick={() => setOpen(!open)}>
            {open ? "Hide" : "View"}
          </button>
          <button className="keys-btn" onClick={() => download(keyFileName(k), k.publicArmored, `/key/${k.fingerprint}.asc`)}>
            Download .asc
          </button>
        </div>
      </div>
      {open && (
        <div className="keys-row-detail">
          <p>
            Created {new Date(k.created).toLocaleDateString()} · key id <code>{k.keyId}</code>
          </p>
          <pre>{k.publicArmored}</pre>
        </div>
      )}
    </li>
  );
}

type UploadState = { kind: "idle" } | { kind: "ok"; text: string } | { kind: "bad"; text: string };

function Upload() {
  const me = useProfile();
  const mine = pgp.list(me.id).filter((k) => k.privateArmored);
  const [text, setText] = useState("");
  const [state, setState] = useState<UploadState>({ kind: "idle" });

  const publishArmored = async () => {
    const armored = text.trim();
    if (!armored) return setState({ kind: "bad", text: "Paste a public key first." });
    if (armored.includes("PRIVATE KEY BLOCK"))
      return setState({
        kind: "bad",
        text: "That is a PRIVATE key. Never give it to anyone, and never upload it. Paste the PUBLIC key block (gpg --armor --export you@mail.swaraj).",
      });
    try {
      const key = await openpgp.readKey({ armoredKey: armored });
      if (key.isPrivate()) throw new Error("private key");
      const fp = key.getFingerprint().toUpperCase();
      pgp.publish({
        fingerprint: fp,
        keyId: fp.slice(-16),
        userId: key.getUserIDs()[0] ?? "(no user id)",
        created: key.getCreationTime().getTime(),
        publicArmored: key.armor(),
      });
      setText("");
      setState({ kind: "ok", text: `Published ${key.getUserIDs()[0] ?? fp}. Anyone in the lab can now find it here.` });
    } catch {
      setState({ kind: "bad", text: "That doesn't look like an OpenPGP public key. It should start with -----BEGIN PGP PUBLIC KEY BLOCK-----" });
    }
  };

  return (
    <section className="keys-card" id="upload">
      <h2>Publish a public key</h2>
      {mine.length > 0 && (
        <div className="keys-mine">
          <p>Your keys ({me.name}):</p>
          {mine.map((k) => (
            <button
              key={k.fingerprint}
              className="keys-btn"
              onClick={() => {
                pgp.publish(k);
                setState({ kind: "ok", text: `Published ${k.userId}. Only the public half was sent.` });
              }}
            >
              Publish {splitUid(k.userId).email || k.keyId}
            </button>
          ))}
        </div>
      )}
      <p className="keys-muted">Or paste a public key block (from <code>gpg --armor --export you@mail.swaraj</code>):</p>
      <textarea
        className="keys-textarea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"-----BEGIN PGP PUBLIC KEY BLOCK-----\n...\n-----END PGP PUBLIC KEY BLOCK-----"}
        spellCheck={false}
      />
      <div className="keys-upload-foot">
        <button className="keys-btn" onClick={publishArmored}>
          Upload
        </button>
        {state.kind !== "idle" && <span className={`keys-msg is-${state.kind}`}>{state.text}</span>}
      </div>
    </section>
  );
}

function KeyServer({ path, download }: SiteProps) {
  const initial = new URLSearchParams(path.split("?")[1] ?? "").get("q") ?? "";
  const [q, setQ] = useState(initial);
  const published = useKeyring((s) => s.keyserver);
  const all = useMemo(
    () => [PIGEON, ...Object.values(published).filter((k) => k.fingerprint !== PIGEON.fingerprint).sort((a, b) => a.userId.localeCompare(b.userId))],
    [published],
  );
  const shown = all.filter((k) => matches(k, q));

  return (
    <div className="keys">
      <header className="keys-head">
        <div className="keys-brand">
          <KeyGlyph size={22} />
          <span>
            keys<span className="keys-dot">.swaraj</span>
          </span>
        </div>
        <span className="keys-muted">OpenPGP key server · {all.length} keys</span>
      </header>

      <main className="keys-main">
        <section className="keys-hero">
          <h1>Find someone’s public key</h1>
          <p>
            A public key lets you check someone’s signatures and send them encrypted messages. Anyone can upload a key with
            any name on it, so <strong>always compare the fingerprint</strong> with one you got from the owner directly.
          </p>
          <input
            className="keys-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email or fingerprint"
            spellCheck={false}
            aria-label="Search keys"
          />
        </section>

        <section className="keys-card">
          <h2>{q.trim() ? `Results for “${q.trim()}”` : "All keys"}</h2>
          {shown.length === 0 ? (
            <p className="keys-muted">No key matches. People publish their keys in lesson 7; ask your neighbour if they have.</p>
          ) : (
            <ul className="keys-list">
              {shown.map((k) => (
                <KeyRow key={k.fingerprint} k={k} download={download} official={k.fingerprint === PIGEON.fingerprint} />
              ))}
            </ul>
          )}
        </section>

        <Upload />

        <section className="keys-card keys-how">
          <h2>Using a downloaded key</h2>
          <p>Keys download into your Downloads folder. In the Terminal:</p>
          <pre>{"cd ~/Downloads\ngpg --import pigeon-release-key.asc\ngpg --list-keys"}</pre>
        </section>
      </main>
    </div>
  );
}

const site: SiteManifest = {
  host: "keys.swaraj",
  title: "keys.swaraj – OpenPGP key server",
  favicon: (
    <span style={{ color: "var(--highlight)", display: "grid" }}>
      <KeyGlyph size={16} />
    </span>
  ),
  component: KeyServer,
  bookmark: { label: "Key server", order: 40 },
};

export default site;
