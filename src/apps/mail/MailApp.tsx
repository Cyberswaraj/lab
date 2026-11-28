import { useEffect, useMemo, useState, type ReactNode } from "react";
import { formatFingerprint, useKeyring, type StoredKey } from "../../crypto/pgp";
import { os, useProfile, useProfiles } from "../../os/api";
import type { AppProps, Profile } from "../../os/types";
import { EyeIcon, InboxIcon, KeyIcon, LockIcon, OpenLockIcon, PenIcon, SealIcon, SentIcon, ServerIcon, TrashIcon } from "./icons";
import {
  clearsignBody,
  createMyKey,
  encryptBody,
  fetchFromServer,
  isPublished,
  keyForKeyId,
  keyInRing,
  keyOnServer,
  myKey,
  openMail,
  publishMyKey,
  recipientsOf,
  shortFp,
  type Opened,
  type SigState,
} from "./keys";
import {
  MAIL_DOMAIN,
  SERVER_HOST,
  ensureWelcome,
  ownerOf,
  rawHeaders,
  sameAddress,
  sendMail,
  useMail,
  useMailHydrated,
  type StoredMail,
} from "./store";

type Folder = "inbox" | "sent" | "server";

interface Draft {
  to: string;
  subject: string;
  body: string;
  encrypt: boolean;
  sign: boolean;
}

/** Decrypted text stays in memory only (like a real mail client would show it), never on the server. */
const opened = new Map<string, Opened>();

export function MailApp({ args, setTitle }: AppProps) {
  const me = useProfile();
  const hydrated = useMailHydrated();
  const messages = useMail((s) => s.messages);
  const read = useMail((s) => s.read[me.id]);
  const hidden = useMail((s) => s.hidden[me.id]);
  const [folder, setFolder] = useState<Folder>("inbox");
  const [selected, setSelected] = useState<string | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>();

  useEffect(() => {
    if (hydrated) ensureWelcome(me);
  }, [hydrated, me]);

  useEffect(() => {
    const to = typeof args.compose === "string" ? args.compose : undefined;
    if (to !== undefined) setDraft({ to, subject: "", body: "", encrypt: false, sign: false });
  }, [args.compose]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setTitle(`Mail — ${me.email}`), [me.email]); // setTitle changes identity every render

  const lists = useMemo(() => {
    const visible = messages.filter((m) => !hidden?.[m.id]);
    return {
      inbox: visible.filter((m) => sameAddress(m.to, me.email)).reverse(),
      sent: visible.filter((m) => sameAddress(m.from, me.email)).reverse(),
      server: [...messages].reverse(),
    };
  }, [messages, hidden, me.email]);

  const unread = lists.inbox.filter((m) => !read?.[m.id]).length;
  const list = lists[folder];
  const current = draft ? undefined : list.find((m) => m.id === selected);

  const pick = (f: Folder) => {
    setFolder(f);
    setSelected(undefined);
    setDraft(undefined);
    if (f === "server") os.emit({ type: "custom", name: "mail:server-view", data: { folder: true } });
  };

  const select = (m: StoredMail) => {
    setDraft(undefined);
    setSelected(m.id);
    if (folder !== "server") {
      if (sameAddress(m.to, me.email)) useMail.getState().markRead(me.id, m.id);
      os.emit({ type: "mail:opened", id: m.id, encrypted: m.kind === "encrypted", decrypted: opened.has(`${me.id}:${m.id}`) });
    } else {
      os.emit({ type: "custom", name: "mail:server-view", data: { id: m.id, kind: m.kind } });
    }
  };

  return (
    <div className="mail">
      <aside className="mail-side">
        <button className="mail-compose-btn" onClick={() => setDraft({ to: "", subject: "", body: "", encrypt: false, sign: false })}>
          <PenIcon /> New mail
        </button>
        <nav className="mail-folders">
          <FolderBtn icon={<InboxIcon />} label="Inbox" count={unread} active={folder === "inbox"} onClick={() => pick("inbox")} />
          <FolderBtn icon={<SentIcon />} label="Sent" active={folder === "sent"} onClick={() => pick("sent")} />
          <p className="mail-side-label">The mail server</p>
          <FolderBtn icon={<ServerIcon />} label={SERVER_HOST} active={folder === "server"} onClick={() => pick("server")} mono />
        </nav>
        <KeyCard me={me} />
      </aside>

      <section className="mail-list">
        <header className="mail-list-head">
          <h3>{folder === "inbox" ? "Inbox" : folder === "sent" ? "Sent" : "Everything on the server"}</h3>
          <span>{list.length}</span>
        </header>
        {folder === "server" && (
          <p className="mail-server-note">
            <EyeIcon /> This is the server's view: every message from every user, stored as it arrived.
          </p>
        )}
        <ul>
          {list.map((m) => (
            <li key={m.id}>
              <button
                className={`mail-item${m.id === current?.id ? " is-active" : ""}${folder === "inbox" && !read?.[m.id] ? " is-unread" : ""}`}
                onClick={() => select(m)}
              >
                <Avatar name={folder === "sent" ? (m.toName ?? m.to) : m.fromName} />
                <span className="mail-item-main">
                  <span className="mail-item-top">
                    <span className="mail-item-who">
                      {folder === "inbox" ? m.fromName : folder === "sent" ? `To ${m.toName ?? m.to}` : `${m.from.split("@")[0]} → ${m.to.split("@")[0]}`}
                    </span>
                    <span className="mail-item-date">{shortDate(m.date)}</span>
                  </span>
                  <span className="mail-item-subject">{m.subject || "(no subject)"}</span>
                  <span className="mail-item-snippet">
                    {m.kind === "encrypted" && <LockIcon />}
                    {m.signed && <SealIcon />}
                    {snippet(m)}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!list.length && <li className="mail-empty-list">{folder === "sent" ? "Nothing sent yet." : "No messages."}</li>}
        </ul>
      </section>

      <section className="mail-pane">
        {draft ? (
          <Compose
            me={me}
            draft={draft}
            setDraft={setDraft}
            onSent={(m) => {
              setDraft(undefined);
              setFolder("sent");
              setSelected(m.id);
            }}
          />
        ) : current ? (
          <Reader key={current.id} m={current} me={me} serverOnly={folder === "server"} folder={folder} onDelete={() => setSelected(undefined)} />
        ) : (
          <div className="mail-blank">
            <InboxIcon />
            <p>Pick a message, or write a new one.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function FolderBtn(p: { icon: ReactNode; label: string; count?: number; active: boolean; onClick(): void; mono?: boolean }) {
  return (
    <button className={`mail-folder${p.active ? " is-active" : ""}${p.mono ? " is-mono" : ""}`} onClick={p.onClick}>
      {p.icon}
      <span>{p.label}</span>
      {!!p.count && <span className="mail-count">{p.count}</span>}
    </button>
  );
}

function Avatar({ name }: { name: string }) {
  const colour = os.profiles().find((p) => p.name === name || p.email === name)?.colour;
  return (
    <span className="mail-avatar" style={colour ? { background: colour } : undefined}>
      {(name[0] ?? "?").toUpperCase()}
    </span>
  );
}

const shortDate = (ts: number) => {
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" });
};

const snippet = (m: StoredMail) =>
  m.kind === "encrypted" ? "Encrypted message" : (m.kind === "signed" ? clearText(m.body) : m.body).replace(/\s+/g, " ").slice(0, 90);

/** Text of a clearsigned block, for snippets only. */
const clearText = (armored: string) => armored.split(/\r?\n\r?\n/).slice(1).join("\n\n").split("-----BEGIN PGP SIGNATURE")[0];

/* ------------------------------------------------------------------ */
/* My key                                                              */
/* ------------------------------------------------------------------ */

function KeyCard({ me }: { me: Profile }) {
  const rings = useKeyring((s) => s.rings);
  const server = useKeyring((s) => s.keyserver);
  const key = myKey(me, rings);
  const [busy, setBusy] = useState(false);
  const others = (rings[me.id] ?? []).filter((k) => !k.privateArmored).length;
  const create = async () => {
    setBusy(true);
    try {
      await createMyKey(me);
      os.notify("Key pair created. Your public key is now on keys.lab.", { kind: "success" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mail-keycard">
      <p className="mail-side-label">
        <KeyIcon /> My key pair
      </p>
      {key ? (
        <>
          <p className="mail-keycard-fp" title={formatFingerprint(key.fingerprint)}>
            {shortFp(key.fingerprint)}
          </p>
          {isPublished(key, server) ? (
            <p className="mail-keycard-ok">✓ Public key on keys.lab</p>
          ) : (
            <button className="mail-btn is-small" onClick={() => publishMyKey(me, key)}>
              Publish to keys.lab
            </button>
          )}
          <p className="mail-keycard-sub">
            {others} other {others === 1 ? "person's key" : "people's keys"} in your keyring
          </p>
        </>
      ) : (
        <>
          <p className="mail-keycard-sub">No key pair yet. You need one to sign mail and to receive encrypted mail.</p>
          <button className="mail-btn is-small is-primary" disabled={busy} onClick={create}>
            {busy ? "Creating…" : "Create my key pair"}
          </button>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Compose                                                             */
/* ------------------------------------------------------------------ */

function Compose({ me, draft, setDraft, onSent }: { me: Profile; draft: Draft; setDraft(d: Draft | undefined): void; onSent(m: StoredMail): void }) {
  const rings = useKeyring((s) => s.rings);
  const server = useKeyring((s) => s.keyserver);
  const [busy, setBusy] = useState<string | undefined>();
  const users = useProfiles();
  const others = users.filter((u) => u.id !== me.id);
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  const to = draft.to.trim();
  const validAddress = /^[^\s@]+@[^\s@]+$/.test(to);
  const owner = validAddress ? ownerOf(to, users) : undefined;
  const theirKey = validAddress ? keyInRing(me, to, rings) : undefined;
  const serverKey = validAddress && !theirKey ? keyOnServer(to, server) : undefined;
  const mine = myKey(me, rings);
  const who = owner?.name ?? to;

  const canSend = validAddress && !busy && (!draft.encrypt || !!theirKey) && (!draft.sign || !!mine);

  const send = async () => {
    if (!canSend) return;
    setBusy("Sending…");
    try {
      let body = draft.body;
      let kind: StoredMail["kind"] = "plain";
      if (draft.encrypt && theirKey) {
        setBusy("Encrypting…");
        // Also encrypt to ourselves (if we have a key) so our Sent copy stays readable, like real mail clients do.
        const recipients = mine && mine.fingerprint !== theirKey.fingerprint ? [theirKey, mine] : [theirKey];
        body = await encryptBody(draft.body, recipients, draft.sign ? mine : undefined);
        kind = "encrypted";
      } else if (draft.sign && mine) {
        setBusy("Signing…");
        body = await clearsignBody(draft.body, mine);
        kind = "signed";
      }
      const { delivered, mail } = sendMail(me, to, draft.subject.trim(), body, kind, draft.sign, os.profiles());
      if (delivered) {
        os.emit({ type: "mail:sent", from: mail.from, to: mail.to, encrypted: mail.kind === "encrypted", signed: mail.signed });
      }
      if (kind === "encrypted") opened.set(`${me.id}:${mail.id}`, { text: draft.body, sig: draft.sign ? { state: "good", signer: mine!.userId } : { state: "none" } });
      os.notify(delivered ? `Sent to ${to}` : `${to} does not exist here: the server bounced it`, { kind: delivered ? "success" : "error" });
      onSent(mail);
    } catch (e) {
      os.notify(`Could not send: ${(e as Error).message}`, { kind: "error" });
    } finally {
      setBusy(undefined);
    }
  };

  const fetchKey = async () => {
    if (!serverKey) return;
    setBusy("Fetching key…");
    try {
      await fetchFromServer(me, serverKey);
      os.notify(`Imported ${serverKey.userId}'s public key from keys.lab`, { kind: "success" });
    } finally {
      setBusy(undefined);
    }
  };

  const makeKey = async () => {
    setBusy("Creating your key pair…");
    try {
      await createMyKey(me);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="mail-compose">
      <header className="mail-compose-head">
        <h2>New mail</h2>
        <button className="mail-btn is-ghost" onClick={() => setDraft(undefined)}>
          Discard
        </button>
      </header>
      <label className="mail-field">
        <span>From</span>
        <input value={`${me.name} <${me.email}>`} readOnly />
      </label>
      <label className="mail-field">
        <span>To</span>
        <input
          list="mail-addresses"
          placeholder={others[0]?.email ?? `name@${MAIL_DOMAIN}`}
          value={draft.to}
          onChange={(e) => set({ to: e.target.value })}
          autoFocus
        />
        <datalist id="mail-addresses">
          {others.map((u) => (
            <option key={u.id} value={u.email}>
              {u.name}
            </option>
          ))}
        </datalist>
      </label>
      {!others.length && (
        <p className="mail-hint">
          You are the only user in this lab. To have someone to write to, create a second user from the top bar.
        </p>
      )}
      {!!others.length && !draft.to && (
        <div className="mail-chips">
          {others.map((u) => (
            <button key={u.id} className="mail-chip" onClick={() => set({ to: u.email })}>
              <Avatar name={u.name} /> {u.email}
            </button>
          ))}
        </div>
      )}
      {validAddress && !owner && <p className="mail-hint is-warn">Nobody in this lab has the address {to}. The server will bounce it.</p>}
      <label className="mail-field">
        <span>Subject</span>
        <input value={draft.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="Say hi" />
      </label>
      <textarea
        className="mail-body-input"
        value={draft.body}
        onChange={(e) => set({ body: e.target.value })}
        placeholder="Write your message…"
      />

      <div className="mail-toggles">
        <Toggle
          on={draft.encrypt}
          onChange={(v) => set({ encrypt: v })}
          icon={<LockIcon />}
          label="Encrypt"
          status={
            !draft.encrypt ? (
              <>Off: the server and anyone on the way can read this mail.</>
            ) : !validAddress ? (
              <>Type the address first: we need that person's public key.</>
            ) : theirKey ? (
              <span className="is-ok">
                Locked to {theirKey.userId} · key <code>{shortFp(theirKey.fingerprint)}</code>. Only their private key can open it.
              </span>
            ) : serverKey ? (
              <span className="is-warn">
                You don't have {who}'s public key yet. It is on the key server.{" "}
                <button className="mail-btn is-small is-primary" onClick={fetchKey} disabled={!!busy}>
                  Get it from keys.lab
                </button>
              </span>
            ) : (
              <span className="is-warn">
                {who} has no public key on keys.lab yet, so you can't encrypt to them. {who} must log in, open Mail and click
                “Create my key pair”.
              </span>
            )
          }
        />
        <Toggle
          on={draft.sign}
          onChange={(v) => set({ sign: v })}
          icon={<SealIcon />}
          label="Sign"
          status={
            !draft.sign ? (
              <>Off: the reader can't check who really wrote this.</>
            ) : mine ? (
              <span className="is-ok">
                Signed with your private key <code>{shortFp(mine.fingerprint)}</code>. The reader can check it is from you and unchanged.
              </span>
            ) : (
              <span className="is-warn">
                You need your own key pair to sign.{" "}
                <button className="mail-btn is-small is-primary" onClick={makeKey} disabled={!!busy}>
                  Create my key pair
                </button>
              </span>
            )
          }
        />
      </div>

      <footer className="mail-compose-foot">
        <span className="mail-compose-summary">
          {draft.encrypt ? <LockIcon /> : <OpenLockIcon />}
          {draft.encrypt ? (draft.sign ? "Encrypted and signed" : "Encrypted") : draft.sign ? "Signed, readable by anyone" : "Plain text, readable by anyone"}
        </span>
        <button className="mail-btn is-primary" disabled={!canSend} onClick={send}>
          {busy ?? "Send"}
        </button>
      </footer>
    </div>
  );
}

function Toggle(p: { on: boolean; onChange(v: boolean): void; icon: ReactNode; label: string; status: ReactNode }) {
  return (
    <div className={`mail-toggle${p.on ? " is-on" : ""}`}>
      <button role="switch" aria-label={p.label} aria-checked={p.on} className="mail-switch" onClick={() => p.onChange(!p.on)}>
        <span className="mail-switch-knob" />
      </button>
      <span className="mail-toggle-label">
        {p.icon} {p.label}
      </span>
      <span className="mail-toggle-status">{p.status}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reader                                                              */
/* ------------------------------------------------------------------ */

function Reader({ m, me, serverOnly, folder, onDelete }: { m: StoredMail; me: Profile; serverOnly: boolean; folder: Folder; onDelete(): void }) {
  const [tab, setTab] = useState<"message" | "server">(serverOnly ? "server" : "message");
  const cacheKey = `${me.id}:${m.id}`;
  const [result, setResult] = useState<Opened | undefined>(() => (m.kind === "encrypted" ? opened.get(cacheKey) : undefined));
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [recips, setRecips] = useState<string[]>([]);

  // Signed (not encrypted) mail: verify straight away, like a mail client does.
  useEffect(() => {
    if (m.kind === "signed" && !serverOnly) void openMail(m, me).then((r) => {
      setResult(r);
      if (r.sig.state !== "none") os.emit({ type: "custom", name: "mail:verified", data: { ok: r.sig.state === "good", state: r.sig.state } });
    });
    if (m.kind === "encrypted") void recipientsOf(m, me).then(setRecips);
  }, [m, me, serverOnly]);

  const showServer = () => {
    setTab("server");
    os.emit({ type: "custom", name: "mail:server-view", data: { id: m.id, kind: m.kind } });
  };

  const decrypt = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await openMail(m, me);
      opened.set(cacheKey, r);
      setResult(r);
      os.emit({ type: "mail:opened", id: m.id, encrypted: true, decrypted: true });
      if (r.sig.state !== "none") os.emit({ type: "custom", name: "mail:verified", data: { ok: r.sig.state === "good", state: r.sig.state } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /** After importing the signer's key, check the signature again. */
  const recheck = async () => {
    opened.delete(cacheKey);
    const r = await openMail(m, me);
    if (m.kind === "encrypted") opened.set(cacheKey, r);
    setResult(r);
    if (r.sig.state !== "none") os.emit({ type: "custom", name: "mail:verified", data: { ok: r.sig.state === "good", state: r.sig.state } });
  };

  const del = () => {
    useMail.getState().hide(me.id, m.id);
    onDelete();
  };

  return (
    <article className="mail-reader">
      <header className="mail-reader-head">
        <h2>{m.subject || "(no subject)"}</h2>
        <div className="mail-reader-meta">
          <Avatar name={m.fromName} />
          <div>
            <p>
              <strong>{m.fromName}</strong> <span className="mail-addr">&lt;{m.from}&gt;</span>
            </p>
            <p className="mail-addr">
              to {m.toName ?? ""} &lt;{m.to}&gt; · {new Date(m.date).toLocaleString()}
            </p>
          </div>
          <div className="mail-reader-badges">
            {m.kind === "encrypted" ? (
              <span className="mail-badge is-lock">
                <LockIcon /> Encrypted
              </span>
            ) : (
              <span className="mail-badge is-plain">
                <OpenLockIcon /> Not encrypted
              </span>
            )}
            {m.signed && (
              <span className="mail-badge is-seal">
                <SealIcon /> Signed
              </span>
            )}
            {!serverOnly && folder !== "server" && (
              <button className="mail-icon-btn" title="Delete from my mailbox" onClick={del}>
                <TrashIcon />
              </button>
            )}
          </div>
        </div>
        {!serverOnly && (
          <div className="mail-tabs" role="tablist">
            <button role="tab" aria-selected={tab === "message"} className={tab === "message" ? "is-active" : ""} onClick={() => setTab("message")}>
              Message
            </button>
            <button role="tab" aria-selected={tab === "server"} className={tab === "server" ? "is-active" : ""} onClick={showServer}>
              <EyeIcon /> What the server sees
            </button>
          </div>
        )}
      </header>

      <div className="mail-reader-body">
        {tab === "server" ? (
          <ServerView m={m} />
        ) : m.kind === "encrypted" && !result ? (
          <div className="mail-locked">
            <div className="mail-locked-head">
              <LockIcon />
              <div>
                <p className="mail-locked-title">This message is encrypted</p>
                <p>
                  It is locked to {recips.length > 1 ? `${recips.length} keys` : "a key"}
                  {recips.length ? ": " : ""}
                  {recips.map((r) => (
                    <code key={r}>{r}</code>
                  ))}
                  . Only the matching private key can open it.
                </p>
              </div>
              <button className="mail-btn is-primary" onClick={decrypt} disabled={busy}>
                {busy ? "Decrypting…" : "Decrypt"}
              </button>
            </div>
            {error && (
              <p className="mail-error">
                {/no secret key/.test(error)
                  ? `None of your private keys can open this. It was encrypted to someone else's key${myKey(me) ? "" : ", and you don't have a key pair at all"}.`
                  : error}
              </p>
            )}
            <pre className="mail-armor">{m.body}</pre>
          </div>
        ) : (
          <>
            {m.kind === "encrypted" && (
              <p className="mail-decrypted">
                <OpenLockIcon /> Decrypted on this computer with your private key. The server never saw this text.
              </p>
            )}
            {m.signed && result && <SigBadge sig={result.sig} me={me} onImported={recheck} />}
            <pre className="mail-text">{m.kind === "plain" ? m.body : (result?.text ?? "")}</pre>
          </>
        )}
      </div>
    </article>
  );
}

function SigBadge({ sig, me, onImported }: { sig: SigState; me: Profile; onImported(): void }) {
  const [busy, setBusy] = useState(false);
  if (sig.state === "none") return null;
  if (sig.state === "good")
    return (
      <p className="mail-sig is-good">
        <SealIcon /> <span>Good signature from <strong>{sig.signer}</strong>. It was written with their private key and not changed on the way.</span>
      </p>
    );
  if (sig.state === "bad")
    return (
      <p className="mail-sig is-bad">
        <SealIcon /> <span>BAD signature{sig.signer ? ` (claims to be ${sig.signer})` : ""}. The message was changed, or it was not signed by that key.</span>
      </p>
    );
  const k: StoredKey | undefined = keyForKeyId(sig.keyId);
  const get = async () => {
    if (!k) return;
    setBusy(true);
    try {
      await fetchFromServer(me, k);
      onImported();
    } finally {
      setBusy(false);
    }
  };
  return (
    <p className="mail-sig is-unknown">
      <SealIcon />
      <span>
        Signed by key <code>{formatFingerprint(sig.keyId)}</code>, but that public key is not in your keyring, so you can't check it yet.
        {k ? ` keys.lab has it: ${k.userId}.` : " It is not on keys.lab either."}
      </span>
      {k && (
        <button className="mail-btn is-small is-primary" onClick={get} disabled={busy}>
          Get key & check
        </button>
      )}
    </p>
  );
}

function ServerView({ m }: { m: StoredMail }) {
  const enc = m.kind === "encrypted";
  return (
    <div className="mail-server">
      <div className={`mail-server-verdict${enc ? " is-safe" : " is-exposed"}`}>
        {enc ? <LockIcon /> : <EyeIcon />}
        <div>
          <p className="mail-server-verdict-title">
            {enc ? "The server can't read the message, only the envelope." : "The server can read all of it."}
          </p>
          <p>
            {enc
              ? "It still sees who wrote to whom, when, and the subject line. PGP encrypts the body, not the envelope."
              : `Whoever runs ${SERVER_HOST}, or breaks into it, can read this mail word for word.`}
          </p>
        </div>
      </div>
      <div className="mail-server-file">
        <div className="mail-server-file-bar">
          <ServerIcon /> <span>{SERVER_HOST}:/var/mail/{m.to.split("@")[0]}/{m.id}.eml</span>
        </div>
        <pre>
          {rawHeaders(m).map(([k, v]) => (
            <span key={k} className={k === "Subject" || k === "From" || k === "To" ? "mail-raw-visible" : undefined}>
              <span className="mail-raw-key">{k}:</span> {v}
              {"\n"}
            </span>
          ))}
          {"\n"}
          <span className={enc ? "mail-raw-cipher" : "mail-raw-visible"}>{m.body}</span>
        </pre>
      </div>
    </div>
  );
}
