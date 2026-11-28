import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  bdecode,
  bencode,
  buildInfoDict,
  formatBytes,
  isDict,
  parseMagnet,
  parseTorrent,
  readInfo,
  sha1Hex,
  type TorrentFile,
} from "../../crypto/torrent";
import { findByInfoHash, type BuiltTorrent } from "../../content/torrents";
import { os } from "../../os/api";
import { idbStorage } from "../../os/persist";
import type { Path, ProfileId } from "../../os/types";
import { prng } from "../../content/torrents/prng";
import { BAN_AFTER, corrupt, FAKE_META_PEER, PEERS, type PeerProfile } from "./swarm";

/*
 * Torrent client engine: one simulated download per job, ticked by a single timer while anything is active.
 * Runtime state (pieces, peers, log) lives in memory; finished downloads are remembered per user (persisted).
 */

export type PieceState = "missing" | "downloading" | "ok" | "bad";

export interface Attempt {
  peer: string; // peer name
  sha1: string;
  ok: boolean;
}

export interface PieceView {
  state: PieceState;
  peer?: string; // peer id currently sending / that delivered it
  progress: number; // 0..1 while downloading
  attempts: Attempt[];
  badUntil?: number;
}

export interface PeerView extends PeerProfile {
  status: "connecting" | "active" | "banned" | "idle";
  piece?: number;
  progress: number;
  speed: number; // bytes per second, smoothed
  down: number; // bytes received
  good: number;
  bad: number;
  /** current piece time in seconds (pace with jitter) */
  pieceTime: number;
}

export interface MetaAttempt {
  peer: string;
  addr: string;
  bytes: number;
  sha1: string;
  ok: boolean;
  name: string;
  files: string[];
}

export interface LogLine {
  t: number; // seconds since start
  kind: "info" | "ok" | "bad";
  text: string;
}

export interface JobMeta {
  name: string;
  infoHash: string;
  pieceLength: number;
  length: number;
  pieces: string[];
  files: TorrentFile[];
  multiFile: boolean;
}

export interface Job {
  infoHash: string;
  profile: ProfileId;
  name: string;
  source: "file" | "magnet";
  magnet?: string;
  torrentPath?: Path;
  phase: "metadata" | "downloading" | "done" | "nopeers";
  meta?: JobMeta;
  pieces: PieceView[];
  peers: PeerView[];
  metaAttempts: MetaAttempt[];
  log: LogLine[];
  elapsed: number; // seconds of simulated time
  downloaded: number;
  wasted: number;
  savedPath?: Path;
  finishedAt?: number;
}

export interface Finished {
  infoHash: string;
  name: string;
  source: "file" | "magnet";
  savedPath: Path;
  length: number;
  pieces: number;
  finishedAt: number;
  checks?: DownloadChecks; // Older history rows may not record individual verification attempts.
}

interface DownloadChecks {
  rejectedPiece: boolean;
  rejectedMetadata: boolean;
  verifiedMetadata: boolean;
}

interface RuntimeState {
  jobs: Record<string, Job>; // key `${profile}:${infoHash}`
  selected: Record<ProfileId, string | undefined>;
  speed: number; // simulation speed multiplier
  select(profile: ProfileId, infoHash: string | undefined): void;
  setSpeed(n: number): void;
}

export const useTorrents = create<RuntimeState>()((set) => ({
  jobs: {},
  selected: {},
  speed: 1,
  select: (profile, infoHash) => set((s) => ({ selected: { ...s.selected, [profile]: infoHash } })),
  setSpeed: (speed) => set({ speed }),
}));

/** Finished downloads per user, so the list survives a reload. */
export const useFinished = create<{ byProfile: Record<ProfileId, Finished[]>; add(p: ProfileId, f: Finished): void; remove(p: ProfileId, h: string): void }>()(
  persist(
    (set) => ({
      byProfile: {},
      add: (p, f) => set((s) => ({ byProfile: { ...s.byProfile, [p]: [...(s.byProfile[p] ?? []).filter((x) => x.infoHash !== f.infoHash), f] } })),
      remove: (p, h) => set((s) => ({ byProfile: { ...s.byProfile, [p]: (s.byProfile[p] ?? []).filter((x) => x.infoHash !== h) } })),
    }),
    { name: "lab:torrents", storage: idbStorage(), version: 1, partialize: (s) => ({ byProfile: s.byProfile }) },
  ),
);

const key = (profile: ProfileId, infoHash: string) => `${profile}:${infoHash}`;

/* In-memory per-job data that never goes into React state. */
interface Hidden {
  source?: BuiltTorrent; // what the swarm serves (undefined = nobody has it)
  received: Map<number, Uint8Array>;
  rng: () => number;
  sends: Record<string, number>; // per peer, pieces sent (for corruptEvery)
  metaScript?: { at: number; done: boolean; peer: PeerProfile; fake: boolean }[];
}
const hidden = new Map<string, Hidden>();

function toJobMeta(m: JobMeta): JobMeta {
  return { name: m.name, infoHash: m.infoHash, pieceLength: m.pieceLength, length: m.length, pieces: m.pieces, files: m.files, multiFile: m.multiFile };
}

function seedOf(hex: string) {
  return parseInt(hex.slice(0, 8), 16) >>> 0;
}

function newPeers(): PeerView[] {
  return PEERS.map((p) => ({ ...p, status: "connecting", progress: 0, speed: 0, down: 0, good: 0, bad: 0, pieceTime: p.pace }));
}

function freshPieces(n: number): PieceView[] {
  return Array.from({ length: n }, () => ({ state: "missing", progress: 0, attempts: [] }));
}

function put(job: Job) {
  useTorrents.setState((s) => ({ jobs: { ...s.jobs, [key(job.profile, job.infoHash)]: job } }));
}

function existing(profile: ProfileId, infoHash: string) {
  return useTorrents.getState().jobs[key(profile, infoHash)];
}

export type AddResult = { ok: true; infoHash: string; duplicate: boolean } | { ok: false; error: string };

/** Add a .torrent file from the file system. */
export function addTorrentFile(path: Path): AddResult {
  let meta;
  try {
    meta = parseTorrent(os.fs.read(path));
  } catch (e) {
    return { ok: false, error: `${path.split("/").pop()} is not a valid .torrent file (${(e as Error).message})` };
  }
  const profile = os.profile().id;
  const dup = existing(profile, meta.infoHash) ?? finishedJob(profile, meta.infoHash);
  if (dup) {
    useTorrents.getState().select(profile, meta.infoHash);
    return { ok: true, infoHash: meta.infoHash, duplicate: true };
  }
  const src = findByInfoHash(meta.infoHash);
  const job: Job = {
    infoHash: meta.infoHash,
    profile,
    name: meta.name,
    source: "file",
    torrentPath: path,
    phase: src?.data.length ? "downloading" : "nopeers",
    meta: toJobMeta(meta),
    pieces: freshPieces(meta.pieces.length),
    peers: src?.data.length ? newPeers() : [],
    metaAttempts: [],
    log: [],
    elapsed: 0,
    downloaded: 0,
    wasted: 0,
  };
  hidden.set(key(profile, job.infoHash), { source: src?.data.length ? src : undefined, received: new Map(), rng: prng(seedOf(job.infoHash)), sends: {} });
  logTo(job, "info", `Opened ${path.split("/").pop()}: ${meta.pieces.length} pieces of ${formatBytes(meta.pieceLength)}, info hash ${meta.infoHash.slice(0, 12)}…`);
  logTo(job, "info", src?.data.length ? "Asking the tracker for peers…" : "Asking the tracker for peers… nobody is sharing this torrent.");
  start(job);
  os.emit({ type: "torrent:added", infoHash: job.infoHash, source: "file" });
  return { ok: true, infoHash: job.infoHash, duplicate: false };
}

/** Add a magnet link. Only the info hash is known; the metadata comes from peers and is checked against it. */
export function addMagnet(uri: string): AddResult {
  let m;
  try {
    m = parseMagnet(uri);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const profile = os.profile().id;
  if (existing(profile, m.infoHash) || finishedJob(profile, m.infoHash)) {
    useTorrents.getState().select(profile, m.infoHash);
    return { ok: true, infoHash: m.infoHash, duplicate: true };
  }
  const src = findByInfoHash(m.infoHash);
  const healthy = !!src?.data.length;
  const job: Job = {
    infoHash: m.infoHash,
    profile,
    name: m.name ?? `Magnet ${m.infoHash.slice(0, 8)}`,
    source: "magnet",
    magnet: uri,
    phase: healthy ? "metadata" : "nopeers",
    pieces: [],
    peers: healthy ? [{ ...FAKE_META_PEER, status: "connecting", progress: 0, speed: 0, down: 0, good: 0, bad: 0, pieceTime: 1 }, ...newPeers()] : [],
    metaAttempts: [],
    log: [],
    elapsed: 0,
    downloaded: 0,
    wasted: 0,
  };
  hidden.set(key(profile, job.infoHash), {
    source: healthy ? src : undefined,
    received: new Map(),
    rng: prng(seedOf(job.infoHash)),
    sends: {},
    metaScript: healthy
      ? [
          { at: 1.6, done: false, peer: FAKE_META_PEER, fake: true },
          { at: 3.4, done: false, peer: PEERS[0], fake: false },
        ]
      : undefined,
  });
  logTo(job, "info", `Magnet link: info hash ${m.infoHash.slice(0, 12)}…, no file list yet.`);
  logTo(job, "info", healthy ? "Asking peers for the metadata (the info dictionary)…" : "Looking for peers… nobody is sharing this torrent.");
  start(job);
  os.emit({ type: "torrent:added", infoHash: job.infoHash, source: "magnet" });
  return { ok: true, infoHash: job.infoHash, duplicate: false };
}

/** Remove from the list (downloaded files stay). */
export function removeJob(profile: ProfileId, infoHash: string) {
  hidden.delete(key(profile, infoHash));
  useTorrents.setState((s) => {
    const jobs = { ...s.jobs };
    delete jobs[key(profile, infoHash)];
    return { jobs };
  });
  useFinished.getState().remove(profile, infoHash);
}

function finishedJob(profile: ProfileId, infoHash: string) {
  return useFinished.getState().byProfile[profile]?.find((f) => f.infoHash === infoHash);
}

function downloadChecks(job: Job): DownloadChecks {
  return {
    rejectedPiece: job.pieces.some((piece) => piece.attempts.some((attempt) => !attempt.ok)),
    rejectedMetadata: job.metaAttempts.some((attempt) => !attempt.ok),
    verifiedMetadata: job.metaAttempts.some((attempt) => attempt.ok),
  };
}

/** Evidence from one user's matching download, including verification attempts saved with history. */
export function useDownloadEvidence(profile: ProfileId, infoHash: string, source: Job["source"]) {
  const job = useTorrents((s) => s.jobs[key(profile, infoHash)]);
  const record = useFinished((s) => Object.hasOwn(s.byProfile, profile)
    ? s.byProfile[profile].find((f) => f.infoHash === infoHash && f.source === source)
    : undefined);
  const live = job?.source === source ? job : undefined;
  return {
    added: !!(live || record),
    finished: live?.phase === "done" || !!record,
    checks: live ? downloadChecks(live) : record?.checks,
  };
}

function start(job: Job) {
  put(job);
  useTorrents.getState().select(job.profile, job.infoHash);
  ensureTimer();
}

function logTo(job: Job, kind: LogLine["kind"], text: string) {
  job.log = [...job.log.slice(-199), { t: job.elapsed, kind, text }];
}

/* ------------------------------------------------------------------ */
/* Simulation                                                           */
/* ------------------------------------------------------------------ */

const TICK_MS = 100;
let timer: ReturnType<typeof setInterval> | undefined;

function ensureTimer() {
  if (timer) return;
  timer = setInterval(tick, TICK_MS);
}

function tick() {
  const { jobs, speed } = useTorrents.getState();
  const active = Object.values(jobs).filter((j) => j.phase === "metadata" || j.phase === "downloading" || j.pieces.some((p) => p.state === "bad"));
  if (!active.length) {
    clearInterval(timer);
    timer = undefined;
    return;
  }
  const dt = (TICK_MS / 1000) * speed;
  const next: Record<string, Job> = {};
  for (const j of active) {
    const job: Job = { ...j, peers: j.peers.map((p) => ({ ...p })), pieces: j.pieces.slice() };
    job.elapsed += dt;
    const h = hidden.get(key(job.profile, job.infoHash));
    if (h) step(job, h, dt);
    next[key(job.profile, job.infoHash)] = job;
  }
  useTorrents.setState((s) => ({ jobs: { ...s.jobs, ...next } }));
}

function step(job: Job, h: Hidden, dt: number) {
  const now = job.elapsed;
  // peers join
  for (const p of job.peers) {
    if (p.status === "connecting" && now >= p.joinAt) {
      p.status = "active";
      logTo(job, "info", `Connected to ${p.name} (${p.addr}, ${p.place})`);
    }
  }
  // bad pieces go back to the queue after a moment on screen
  job.pieces.forEach((pc, i) => {
    if (pc.state === "bad" && pc.badUntil !== undefined && now >= pc.badUntil) job.pieces[i] = { ...pc, state: "missing", badUntil: undefined, peer: undefined };
  });

  if (job.phase === "metadata") return stepMetadata(job, h);
  if (job.phase !== "downloading" || !job.meta || !h.source) return;
  const meta = job.meta;

  for (const p of job.peers) {
    if (p.status !== "active" && p.status !== "idle") continue;
    if (p.kind === "fake-meta") continue;
    if (p.piece === undefined) {
      const free: number[] = [];
      job.pieces.forEach((pc, i) => pc.state === "missing" && free.push(i));
      if (!free.length) {
        p.status = "idle";
        p.speed *= 0.6;
        continue;
      }
      p.status = "active";
      const idx = free[Math.floor(h.rng() * free.length)];
      p.piece = idx;
      p.progress = 0;
      p.pieceTime = p.pace * (0.75 + h.rng() * 0.5);
      job.pieces[idx] = { ...job.pieces[idx], state: "downloading", peer: p.id, progress: 0 };
    }
    const idx = p.piece;
    const size = Math.min(meta.pieceLength, meta.length - idx * meta.pieceLength);
    p.progress = Math.min(1, p.progress + dt / p.pieceTime);
    const inst = size / p.pieceTime;
    p.speed = p.speed * 0.7 + inst * 0.3;
    job.pieces[idx] = { ...job.pieces[idx], progress: p.progress };
    if (p.progress < 1) continue;

    // piece arrived: hash it and compare with the torrent's list
    const honest = h.source.data.subarray(idx * meta.pieceLength, idx * meta.pieceLength + size);
    h.sends[p.id] = (h.sends[p.id] ?? 0) + 1;
    const evil = p.kind === "corrupt" && h.sends[p.id] % (p.corruptEvery ?? 1) === 0;
    const got = evil ? corrupt(honest, idx * 7919 + h.sends[p.id]) : honest;
    const digest = sha1Hex(got);
    const ok = digest === meta.pieces[idx];
    p.down += size;
    p.piece = undefined;
    p.progress = 0;
    const attempts = [...job.pieces[idx].attempts, { peer: p.name, sha1: digest, ok }];
    if (ok) {
      h.received.set(idx, got);
      p.good++;
      job.downloaded += size;
      job.pieces[idx] = { state: "ok", peer: p.id, progress: 1, attempts };
      if (attempts.length > 1) logTo(job, "ok", `Piece ${idx} re-downloaded from ${p.name}: SHA-1 matches ✓`);
    } else {
      p.bad++;
      job.wasted += size;
      job.pieces[idx] = { state: "bad", peer: p.id, progress: 0, attempts, badUntil: job.elapsed + 1.4 };
      logTo(job, "bad", `Piece ${idx} from ${p.name}: SHA-1 ${digest.slice(0, 10)}… ≠ expected ${meta.pieces[idx].slice(0, 10)}… Discarded, asking another peer.`);
      if (p.bad >= BAN_AFTER) {
        p.status = "banned";
        p.speed = 0;
        logTo(job, "bad", `Banned ${p.name} (${p.addr}): ${p.bad} pieces failed the hash check.`);
      }
    }
    os.emit({ type: "torrent:piece", infoHash: job.infoHash, index: idx, peer: p.name, ok });
  }
  if (job.pieces.every((pc) => pc.state === "ok")) finish(job, h);
}

function stepMetadata(job: Job, h: Hidden) {
  const src = h.source!;
  for (const s of h.metaScript ?? []) {
    if (s.done || job.elapsed < s.at) continue;
    s.done = true;
    let bytes: Uint8Array;
    if (s.fake) {
      // forged info dict: same name, but the "file" is an .exe
      const junk = new TextEncoder().encode("MZ fake installer ".repeat(900));
      bytes = bencode(buildInfoDict({ name: src.meta.name, files: [{ path: [`${src.meta.name} FULL SPEED SETUP.exe`], data: junk }], pieceLength: 16384, folder: true }));
    } else bytes = src.meta.infoBytes;
    const digest = sha1Hex(bytes);
    const ok = digest === job.infoHash;
    const info = readInfo(parseInfoDict(bytes), bytes);
    const attempt: MetaAttempt = { peer: s.peer.name, addr: s.peer.addr, bytes: bytes.length, sha1: digest, ok, name: info.name, files: info.files.map((f) => f.path.join("/")) };
    job.metaAttempts = [...job.metaAttempts, attempt];
    os.emit({ type: "torrent:metadata", infoHash: job.infoHash, verified: ok });
    if (!ok) {
      logTo(job, "bad", `${s.peer.name} sent metadata (${bytes.length} bytes). SHA-1 ${digest.slice(0, 10)}… ≠ info hash ${job.infoHash.slice(0, 10)}… Rejected.`);
      const p = job.peers.find((x) => x.id === s.peer.id);
      if (p) {
        p.status = "banned";
        p.bad++;
      }
    } else {
      logTo(job, "ok", `${s.peer.name} sent metadata (${bytes.length} bytes). SHA-1 matches the info hash ✓ Now we know the files and the piece hashes.`);
      job.meta = toJobMeta(src.meta);
      job.name = src.meta.name;
      job.pieces = freshPieces(src.meta.pieces.length);
      job.phase = "downloading";
      const p = job.peers.find((x) => x.id === s.peer.id);
      if (p) p.down += bytes.length;
    }
  }
}

function parseInfoDict(bytes: Uint8Array) {
  const v = bdecode(bytes);
  if (!isDict(v)) throw new Error("metadata is not a dict");
  return v;
}

function uniqueDir(dir: Path, name: string): Path {
  let p = `${dir}/${name}`;
  for (let i = 1; os.fs.exists(p); i++) p = `${dir}/${name} (${i})`;
  return p;
}

function finish(job: Job, h: Hidden) {
  const meta = job.meta!;
  const all = new Uint8Array(meta.length);
  for (const [i, bytes] of h.received) all.set(bytes, i * meta.pieceLength);
  const downloads = `${os.fs.home(job.profile)}/Downloads`;
  os.fs.mkdir(downloads);
  let saved: Path;
  if (meta.multiFile) {
    saved = uniqueDir(downloads, meta.name);
    for (const f of meta.files) os.fs.write(`${saved}/${f.path.join("/")}`, all.slice(f.offset, f.offset + f.length));
  } else {
    saved = os.fs.uniqueName(downloads, meta.name);
    os.fs.write(saved, all);
  }
  job.phase = "done";
  job.savedPath = saved;
  job.finishedAt = Date.now();
  for (const p of job.peers) {
    if (p.status !== "banned") p.status = "idle";
    p.speed = 0;
  }
  const bad = job.pieces.reduce((n, pc) => n + pc.attempts.filter((a) => !a.ok).length, 0);
  logTo(job, "ok", `All ${meta.pieces.length} pieces verified. Saved to ${saved.replace(os.fs.home(job.profile), "~")}. ${bad} bad pieces were thrown away.`);
  h.received.clear();
  useFinished.getState().add(job.profile, {
    infoHash: job.infoHash,
    name: meta.name,
    source: job.source,
    savedPath: saved,
    length: meta.length,
    pieces: meta.pieces.length,
    finishedAt: job.finishedAt,
    checks: downloadChecks(job),
  });
  os.emit({ type: "torrent:completed", infoHash: job.infoHash, path: saved });
  os.notify(`${meta.name} downloaded and verified`, { kind: "success" });
}
