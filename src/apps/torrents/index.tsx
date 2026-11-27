import { useEffect, useMemo, useRef, useState } from "react";
import { formatBytes, groupHex, pieceRange } from "../../crypto/torrent";
import { os, useFiles, useProfile } from "../../os/api";
import type { AppManifest, AppProps, Path } from "../../os/types";
import { Badge, Button, Callout, Empty, Hash, Icon, Input, Progress, Spinner, StatusBar, Toolbar, ToolbarSpacer, Verdict, dialog } from "../../os/ui/kit";
import { addMagnet, addTorrentFile, removeJob, useFinished, useTorrents, type Finished, type Job, type PeerView, type PieceView } from "./engine";
import { TorrentIcon } from "./icon";
import "./torrents.css";

/*
 * Torrents: opens .torrent files and magnet links, downloads pieces from a simulated swarm and checks every
 * piece's SHA-1 against the torrent, for real. Bad pieces are thrown away and fetched again from someone else.
 */

const tilde = (p: Path) => p.replace(os.fs.home(), "~");

function TorrentsApp({ args, setTitle }: AppProps) {
  const profile = useProfile();
  const jobsAll = useTorrents((s) => s.jobs);
  const selected = useTorrents((s) => s.selected[profile.id]);
  const finished = useFinished((s) => s.byProfile[profile.id]) ?? [];
  const [magnetOpen, setMagnetOpen] = useState(false);

  const jobs = useMemo(() => Object.values(jobsAll).filter((j) => j.profile === profile.id), [jobsAll, profile.id]);
  // finished downloads from earlier sessions (not in memory any more)
  const past = finished.filter((f) => !jobs.some((j) => j.infoHash === f.infoHash));

  // Opened with a file or a magnet link (also when the window was already open).
  useEffect(() => {
    if (args.path) report(addTorrentFile(os.fs.resolve(args.path)));
    else if (typeof args.url === "string" && args.url) report(addMagnet(args.url));
  }, [args]);

  const current = jobs.find((j) => j.infoHash === selected) ?? (selected ? undefined : jobs[jobs.length - 1]);
  const currentPast = !current ? past.find((f) => f.infoHash === selected) : undefined;

  // setTitle may be a new function on every render: depend on the title text only (avoids an update loop).
  const title = current ? `Torrents · ${current.name}` : "Torrents";
  const setTitleRef = useRef(setTitle);
  setTitleRef.current = setTitle;
  useEffect(() => {
    setTitleRef.current(title);
  }, [title]);

  const openTorrentFile = async () => {
    const p = await dialog.pickFile({ title: "Open a .torrent file", mode: "open", dir: os.fs.resolve("~/Downloads"), confirmLabel: "Open" });
    if (p) report(addTorrentFile(p));
  };

  const active = jobs.filter((j) => j.phase === "downloading" || j.phase === "metadata");
  const totalSpeed = active.reduce((n, j) => n + j.peers.reduce((m, p) => m + (p.status === "active" ? p.speed : 0), 0), 0);

  return (
    <div className="torrents">
      <Toolbar>
        <Button variant="primary" icon={<Icon.open />} onClick={openTorrentFile}>
          Open .torrent
        </Button>
        <Button icon={<MagnetGlyph />} onClick={() => setMagnetOpen((v) => !v)}>
          Add magnet link
        </Button>
        <ToolbarSpacer />
        <SpeedToggle />
      </Toolbar>
      {magnetOpen && <MagnetBar onDone={() => setMagnetOpen(false)} />}
      <div className="torrents-body">
        <aside className="torrents-list">
          {jobs.length + past.length === 0 && <p className="torrents-list-empty">Nothing here yet.</p>}
          {jobs.map((j) => (
            <JobRow key={j.infoHash} job={j} selected={j === current} />
          ))}
          {past.map((f) => (
            <button key={f.infoHash} className={`torrents-row${currentPast === f ? " is-selected" : ""}`} onClick={() => useTorrents.getState().select(profile.id, f.infoHash)}>
              <span className="torrents-row-name">{f.name}</span>
              <span className="torrents-row-sub is-ok">Done · {formatBytes(f.length)}</span>
              <Progress value={1} tone="ok" />
            </button>
          ))}
        </aside>
        <main className="torrents-main">
          {current ? <JobDetail job={current} /> : currentPast ? <PastDetail f={currentPast} /> : <Welcome onOpen={openTorrentFile} onMagnet={() => setMagnetOpen(true)} />}
        </main>
      </div>
      <StatusBar>
        <span>
          {active.length ? `${active.length} downloading` : "Idle"} · ↓ {formatBytes(Math.round(totalSpeed))}/s
        </span>
        <ToolbarSpacer />
        <span>Every piece is checked with SHA-1 before it is kept.</span>
      </StatusBar>
    </div>
  );
}

function report(r: ReturnType<typeof addMagnet>) {
  if (!r.ok) os.notify(r.error, { kind: "error" });
  else if (r.duplicate) os.notify("That torrent is already in the list.");
}

function SpeedToggle() {
  const speed = useTorrents((s) => s.speed);
  return (
    <div className="torrents-speed" role="group" aria-label="Simulation speed">
      {[0.5, 1, 3].map((s) => (
        <button key={s} className={speed === s ? "is-active" : ""} onClick={() => useTorrents.getState().setSpeed(s)} title={s < 1 ? "Slow motion" : s > 1 ? "Fast" : "Normal"}>
          {s < 1 ? "Slow" : s > 1 ? "Fast" : "Normal"}
        </button>
      ))}
    </div>
  );
}

function MagnetBar({ onDone }: { onDone(): void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const submit = () => {
    const r = addMagnet(value);
    if (!r.ok) return setError(r.error);
    if (r.duplicate) os.notify("That torrent is already in the list.");
    onDone();
  };
  return (
    <form
      className="torrents-magnetbar"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <MagnetGlyph />
      <Input
        mono
        autoFocus
        placeholder="magnet:?xt=urn:btih:…"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError("");
        }}
      />
      <Button variant="primary" type="submit" disabled={!value.trim()}>
        Add
      </Button>
      <Button variant="ghost" onClick={onDone}>
        Cancel
      </Button>
      {error && <span className="torrents-magnetbar-error">{error}</span>}
    </form>
  );
}

function Welcome({ onOpen, onMagnet }: { onOpen(): void; onMagnet(): void }) {
  const files = useFiles();
  const home = os.fs.home();
  const torrents = Object.values(files).filter((e) => e.kind === "file" && e.path.startsWith(home + "/") && e.name.endsWith(".torrent"));
  return (
    <div className="torrents-welcome">
      <Empty
        icon={<TorrentIcon />}
        title="Download from many people at once"
        action={
          <div className="torrents-welcome-actions">
            <Button variant="primary" icon={<Icon.open />} onClick={onOpen}>
              Open a .torrent file
            </Button>
            <Button icon={<MagnetGlyph />} onClick={onMagnet}>
              Paste a magnet link
            </Button>
          </div>
        }
      >
        Get a .torrent file or a magnet link from SeedHaven (in the Browser). Every piece you receive is checked against its
        SHA-1 fingerprint, so it doesn't matter who sends it.
      </Empty>
      {torrents.length > 0 && (
        <div className="torrents-found">
          <h4>.torrent files on this computer</h4>
          {torrents.map((t) => (
            <button key={t.path} className="torrents-found-row" onClick={() => report(addTorrentFile(t.path))}>
              <TorrentIcon />
              <span>{t.name}</span>
              <span className="torrents-found-path">{tilde(t.path)}</span>
              <Icon.arrowRight />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function jobProgress(j: Job) {
  if (!j.pieces.length) return 0;
  return j.pieces.filter((p) => p.state === "ok").length / j.pieces.length;
}

function badCount(j: Job) {
  return j.pieces.reduce((n, pc) => n + pc.attempts.filter((a) => !a.ok).length, 0);
}

function JobRow({ job, selected }: { job: Job; selected: boolean }) {
  const pct = jobProgress(job);
  const sub =
    job.phase === "metadata"
      ? "Fetching metadata…"
      : job.phase === "nopeers"
        ? "No peers"
        : job.phase === "done"
          ? `Done · ${formatBytes(job.meta?.length ?? 0)}`
          : `${Math.floor(pct * 100)}% · ${job.peers.filter((p) => p.status === "active").length} peers`;
  return (
    <button className={`torrents-row${selected ? " is-selected" : ""}`} onClick={() => useTorrents.getState().select(job.profile, job.infoHash)}>
      <span className="torrents-row-name">{job.name}</span>
      <span className={`torrents-row-sub${job.phase === "done" ? " is-ok" : job.phase === "nopeers" ? " is-bad" : ""}`}>{sub}</span>
      <Progress value={job.phase === "done" ? 1 : pct} tone={job.phase === "done" ? "ok" : "accent"} />
    </button>
  );
}

function JobDetail({ job }: { job: Job }) {
  const [piece, setPiece] = useState<number | null>(null);
  const pct = jobProgress(job);
  const okCount = job.pieces.filter((p) => p.state === "ok").length;
  const speed = job.peers.reduce((n, p) => n + (p.status === "active" ? p.speed : 0), 0);
  const remaining = job.meta ? job.meta.length - job.downloaded : 0;
  const eta = speed > 0 && job.phase === "downloading" ? Math.ceil(remaining / speed) : undefined;
  const bad = badCount(job);
  const banned = job.peers.filter((p) => p.status === "banned").length;

  useEffect(() => setPiece(null), [job.infoHash]);

  return (
    <div className="torrents-detail">
      <header className="torrents-head">
        <div className="torrents-head-title">
          <h2>{job.name}</h2>
          <div className="torrents-head-badges">
            <Badge tone="highlight">{job.source === "magnet" ? "From a magnet link" : "From a .torrent file"}</Badge>
            {job.meta && <Badge>{job.meta.files.length === 1 ? "1 file" : `${job.meta.files.length} files`}</Badge>}
            {job.meta && <Badge>{formatBytes(job.meta.length)}</Badge>}
            {job.meta && <Badge>{job.pieces.length} pieces × {formatBytes(job.meta.pieceLength)}</Badge>}
          </div>
        </div>
        <div className="torrents-head-actions">
          {job.phase === "done" && job.savedPath && (
            <>
              <Button variant="primary" icon={<Icon.open />} onClick={() => os.openFile(job.savedPath!)}>
                Open
              </Button>
              <Button icon={<Icon.folder />} onClick={() => os.openFile(job.savedPath!.replace(/\/[^/]+$/, ""))}>
                Show in Files
              </Button>
            </>
          )}
          <Button variant="ghost" icon={<Icon.trash />} onClick={() => removeJob(job.profile, job.infoHash)} title="Remove from the list (downloaded files stay)">
            Remove
          </Button>
        </div>
      </header>

      <Hash label="Info hash" value={job.infoHash} />

      {job.phase === "nopeers" && (
        <Callout tone="warn" title="Nobody is sharing this torrent">
          The tracker knows no peers for this info hash. A torrent only works while someone is seeding it: with zero seeders
          there is nobody to download from.
        </Callout>
      )}

      {job.source === "magnet" && job.phase !== "nopeers" && <MetadataPanel job={job} />}

      {job.meta && job.phase !== "nopeers" && (
        <>
          <div className="torrents-stats">
            <Stat label="Progress" value={`${Math.floor(pct * 100)}%`} sub={`${okCount} / ${job.pieces.length} pieces`} />
            <Stat label="Download" value={`${formatBytes(Math.round(speed))}/s`} sub={eta !== undefined ? `about ${eta}s left` : job.phase === "done" ? "finished" : "…"} />
            <Stat label="Peers" value={String(job.peers.filter((p) => p.status === "active" || p.status === "idle").length)} sub={banned ? `${banned} banned` : "none banned"} tone={banned ? "bad" : undefined} />
            <Stat label="Bad pieces" value={String(bad)} sub={bad ? `${formatBytes(job.wasted)} thrown away` : "none yet"} tone={bad ? "bad" : undefined} />
          </div>
          <Progress value={job.phase === "done" ? 1 : pct} tone={job.phase === "done" ? "ok" : "accent"} />
          {job.phase === "done" && job.savedPath && (
            <Verdict ok detail={`Saved to ${tilde(job.savedPath)}. Each piece's SHA-1 matched the hash in the torrent.`}>
              All {job.pieces.length} pieces verified
            </Verdict>
          )}
        </>
      )}

      {job.meta && job.phase !== "nopeers" && (
        <div className="torrents-panels">
          <section className="torrents-card torrents-pieces-card">
            <header>
              <h3>Pieces</h3>
              <Legend />
            </header>
            <PieceGrid job={job} selected={piece} onSelect={setPiece} />
            {piece !== null && job.pieces[piece] ? (
              <PieceInspector job={job} index={piece} onClose={() => setPiece(null)} />
            ) : (
              <p className="torrents-hint">Click a piece to see its expected SHA-1 and what each peer sent.</p>
            )}
          </section>
          <section className="torrents-card torrents-peers-card">
            <header>
              <h3>Peers</h3>
              <span className="torrents-card-sub">{job.peers.length} in the swarm</span>
            </header>
            <PeerTable peers={job.peers} />
          </section>
        </div>
      )}

      {job.log.length > 0 && <ActivityLog job={job} />}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "bad" }) {
  return (
    <div className={`torrents-stat${tone ? ` is-${tone}` : ""}`}>
      <span className="torrents-stat-label">{label}</span>
      <span className="torrents-stat-value">{value}</span>
      <span className="torrents-stat-sub">{sub}</span>
    </div>
  );
}

function Legend() {
  return (
    <div className="torrents-legend">
      <span>
        <i className="torrents-cell is-missing" /> waiting
      </span>
      <span>
        <i className="torrents-cell is-downloading" /> arriving
      </span>
      <span>
        <i className="torrents-cell is-ok" /> SHA-1 ok
      </span>
      <span>
        <i className="torrents-cell is-bad" /> SHA-1 wrong, discarded
      </span>
    </div>
  );
}

function PieceGrid({ job, selected, onSelect }: { job: Job; selected: number | null; onSelect(i: number): void }) {
  const colours = useMemo(() => Object.fromEntries(job.peers.map((p) => [p.id, p.colour])), [job.peers]);
  return (
    <div className="torrents-grid" role="grid" aria-label="Pieces">
      {job.pieces.map((pc, i) => (
        <PieceCell key={i} pc={pc} i={i} colour={pc.peer ? colours[pc.peer] : undefined} selected={selected === i} onSelect={onSelect} />
      ))}
    </div>
  );
}

function PieceCell({ pc, i, colour, selected, onSelect }: { pc: PieceView; i: number; colour?: string; selected: boolean; onSelect(i: number): void }) {
  const retried = pc.attempts.some((a) => !a.ok);
  return (
    <button
      className={`torrents-cell is-${pc.state}${selected ? " is-selected" : ""}${retried && pc.state !== "bad" ? " is-retried" : ""}`}
      style={{ ["--peer" as string]: colour ?? "transparent", ["--p" as string]: pc.progress }}
      title={`Piece ${i}${pc.state === "ok" ? " · verified" : pc.state === "bad" ? " · discarded" : ""}`}
      onClick={() => onSelect(i)}
    >
      {pc.state === "bad" ? "✕" : ""}
    </button>
  );
}

function PieceInspector({ job, index, onClose }: { job: Job; index: number; onClose(): void }) {
  const meta = job.meta!;
  const pc = job.pieces[index];
  const r = pieceRange(meta, index);
  const expected = meta.pieces[index];
  return (
    <div className="torrents-inspector">
      <header>
        <strong>Piece {index}</strong>
        <span>
          bytes {r.start.toLocaleString()}–{(r.end - 1).toLocaleString()} ({formatBytes(r.end - r.start)})
        </span>
        <button className="torrents-x" onClick={onClose} aria-label="Close">
          <Icon.close />
        </button>
      </header>
      <Hash label="Expected SHA-1 (from the torrent)" value={expected} copy={false} />
      {pc.attempts.length === 0 && <p className="torrents-hint">{pc.state === "downloading" ? "Arriving now…" : "Not received yet."}</p>}
      {pc.attempts.map((a, k) => (
        <div key={k} className={`torrents-attempt ${a.ok ? "is-ok" : "is-bad"}`}>
          <div className="torrents-attempt-head">
            {a.ok ? <Icon.checkCircle /> : <Icon.xCircle />}
            <span>
              From <strong>{a.peer}</strong>: {a.ok ? "matches, kept" : "doesn't match, discarded"}
            </span>
          </div>
          <Hash value={a.sha1} compare={expected} tone={a.ok ? "ok" : "bad"} copy={false} />
        </div>
      ))}
    </div>
  );
}

function PeerTable({ peers }: { peers: PeerView[] }) {
  return (
    <table className="torrents-peers">
      <thead>
        <tr>
          <th>Peer</th>
          <th>Status</th>
          <th className="num">Speed</th>
          <th className="num" title="Pieces that passed the SHA-1 check">OK</th>
          <th className="num" title="Pieces that failed the SHA-1 check">Bad</th>
        </tr>
      </thead>
      <tbody>
        {peers.map((p) => (
          <tr key={p.id} className={`is-${p.status}`}>
            <td>
              <span className="torrents-peer">
                <i style={{ background: p.colour }} />
                <span>
                  <span className="torrents-peer-name">{p.name}</span>
                  <span className="torrents-peer-sub">
                    {p.addr} · {p.place}
                  </span>
                </span>
              </span>
            </td>
            <td>
              {p.status === "banned" ? (
                <Badge tone="bad">banned</Badge>
              ) : p.status === "connecting" ? (
                <span className="torrents-dim">connecting…</span>
              ) : p.status === "idle" ? (
                <span className="torrents-dim">idle</span>
              ) : p.piece !== undefined ? (
                <span>piece {p.piece}</span>
              ) : (
                <span className="torrents-dim">connected</span>
              )}
            </td>
            <td className="num mono">{p.status === "active" && p.speed > 1 ? `${formatBytes(Math.round(p.speed))}/s` : "–"}</td>
            <td className="num mono is-ok">{p.good || "–"}</td>
            <td className={`num mono${p.bad ? " is-bad" : ""}`}>{p.bad || "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MetadataPanel({ job }: { job: Job }) {
  const waiting = job.phase === "metadata";
  return (
    <section className="torrents-card torrents-meta">
      <header>
        <h3>Step 1 · Get the metadata from peers</h3>
        <span className="torrents-card-sub">A magnet link only has the info hash. The file list and piece hashes come from peers.</span>
      </header>
      <div className="torrents-meta-list">
        {job.metaAttempts.map((a, i) => (
          <div key={i} className={`torrents-meta-item ${a.ok ? "is-ok" : "is-bad"}`}>
            <div className="torrents-meta-who">
              {a.ok ? <Icon.checkCircle /> : <Icon.xCircle />}
              <span>
                <strong>{a.peer}</strong> sent an info dictionary ({a.bytes.toLocaleString()} bytes) offering{" "}
                <span className="mono">{a.files.slice(0, 2).join(", ")}{a.files.length > 2 ? ` +${a.files.length - 2} more` : ""}</span>
              </span>
            </div>
            <div className="torrents-meta-hashes">
              <Hash label="SHA-1 of what it sent" value={a.sha1} compare={job.infoHash} tone={a.ok ? "ok" : "bad"} copy={false} />
              <Hash label="Info hash in the magnet link" value={job.infoHash} copy={false} />
            </div>
            <p className={`torrents-meta-verdict ${a.ok ? "is-ok" : "is-bad"}`}>
              {a.ok ? "Same fingerprint: this is exactly the torrent the link points to. Accepted." : "Different fingerprint: this is not the torrent the link points to. Rejected, peer banned."}
            </p>
          </div>
        ))}
        {waiting && (
          <div className="torrents-meta-wait">
            <Spinner /> Asking peers for the metadata…
          </div>
        )}
      </div>
    </section>
  );
}

function ActivityLog({ job }: { job: Job }) {
  const lines = job.log.slice(-60).reverse();
  return (
    <section className="torrents-card torrents-log">
      <header>
        <h3>Activity</h3>
      </header>
      <ol>
        {lines.map((l, i) => (
          <li key={job.log.length - i} className={`is-${l.kind}`}>
            <span className="torrents-log-t">{l.t.toFixed(1)}s</span>
            <span>{l.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function PastDetail({ f }: { f: Finished }) {
  const profile = useProfile();
  return (
    <div className="torrents-detail">
      <header className="torrents-head">
        <div className="torrents-head-title">
          <h2>{f.name}</h2>
          <div className="torrents-head-badges">
            <Badge tone="highlight">{f.source === "magnet" ? "From a magnet link" : "From a .torrent file"}</Badge>
            <Badge>{formatBytes(f.length)}</Badge>
            <Badge>{f.pieces} pieces</Badge>
          </div>
        </div>
        <div className="torrents-head-actions">
          <Button variant="primary" icon={<Icon.open />} onClick={() => os.openFile(f.savedPath)} disabled={!os.fs.exists(f.savedPath)}>
            Open
          </Button>
          <Button variant="ghost" icon={<Icon.trash />} onClick={() => removeJob(profile.id, f.infoHash)}>
            Remove
          </Button>
        </div>
      </header>
      <Hash label="Info hash" value={f.infoHash} />
      <Verdict ok detail={`Saved to ${tilde(f.savedPath)}${os.fs.exists(f.savedPath) ? "" : " (since moved or deleted)"}.`}>
        Downloaded and verified
      </Verdict>
    </div>
  );
}

export function MagnetGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0z" />
      <path d="M5 8h4M15 8h4" />
    </svg>
  );
}

// used by the hash grouping in other views
export const _group = groupHex;

const manifest: AppManifest = {
  id: "torrents",
  name: "Torrents",
  icon: <TorrentIcon />,
  component: TorrentsApp,
  defaultSize: { width: 1080, height: 700 },
  singleInstance: true,
  order: 60,
};

export default manifest;
