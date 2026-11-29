import { useEffect, useMemo, useRef, useState } from "react";
import { useDownloadEvidence } from "../../apps/torrents/engine";
import { getTorrent } from "../../content/torrents";
import { sha1Hex } from "../../crypto/torrent";
import { os } from "../../os/api";
import { useLessons } from "../../os/lessons";
import { lessons } from "../../os/registry";
import { useSystem } from "../../os/store";
import type { Lesson, OsEvent } from "../../os/types";
import { OpenApp } from "../../os/ui/kit";
import "./lesson.css";

const BOOK = "freedom-tech-handbook";
const ISO = "swaraj-linux-1-0";
const LESSON = "04-torrents";
const SWARM_STEP = 3;
const MAGNET_STEP = 4;
const isTorrentPath = (p: string) => p.toLowerCase().endsWith(".torrent");

// These tasks use the simulation's state, not transient event-bus notifications.
const stateTask = () => false;

function DownloadTaskEvidence({ step }: { step: typeof SWARM_STEP | typeof MAGNET_STEP }) {
  const profile = useSystem((s) => s.profile);
  const magnet = step === MAGNET_STEP;
  const { added, finished, checks } = useDownloadEvidence(profile, getTorrent(magnet ? ISO : BOOK)!.meta.infoHash, magnet ? "magnet" : "file");
  const { rejectedPiece, rejectedMetadata, verifiedMetadata } = checks ?? {};
  useEffect(() => {
    const state = useLessons.getState();
    if (useSystem.getState().profile !== profile || state.stepIdx !== step || lessons[state.lessonIdx]?.id !== LESSON) return;
    const evidence = magnet
      ? { magnet: added, fake: rejectedMetadata, meta: verifiedMetadata, iso: finished }
      : { add: added, bad: rejectedPiece, done: finished };
    for (const [id, proved] of Object.entries(evidence)) {
      const key = `${LESSON}/${step}/${id}`;
      if (proved && !state.doneTasks[key]) state.markTask(key);
    }
  }, [profile, step, magnet, added, finished, rejectedPiece, rejectedMetadata, verifiedMetadata]);
  return null;
}

/* ---------- widget: cut a message into pieces and fingerprint each one ---------- */

const ORIGINAL = "Share files with strangers safely";
const SIZE = 8;

function cut(s: string) {
  const out: string[] = [];
  for (let i = 0; i < s.length; i += SIZE) out.push(s.slice(i, i + SIZE));
  return out;
}

function PieceWidget() {
  const enc = useMemo(() => new TextEncoder(), []);
  const expected = useMemo(() => cut(ORIGINAL).map((p) => sha1Hex(enc.encode(p))), [enc]);
  const [received, setReceived] = useState(ORIGINAL);
  const pieces = cut(received.padEnd(ORIGINAL.length).slice(0, ORIGINAL.length));
  const emitted = useRef(false);

  useEffect(() => {
    if (received === ORIGINAL || emitted.current) return;
    emitted.current = true;
    os.emit({ type: "hash:computed", algorithm: "sha1", input: received, digest: sha1Hex(enc.encode(received)), via: "lesson:04-torrents" });
  }, [received, enc]);

  return (
    <div className="torrentlesson-widget">
      <label>
        What a peer sent you (try changing one letter):
        <input value={received} maxLength={ORIGINAL.length} onChange={(e) => setReceived(e.target.value)} spellCheck={false} />
      </label>
      <ol>
        {pieces.map((p, i) => {
          const got = sha1Hex(enc.encode(p));
          const ok = got === expected[i];
          return (
            <li key={i} className={ok ? "is-ok" : "is-bad"}>
              <span className="torrentlesson-piece">“{p}”</span>
              <span className="torrentlesson-sha">{got.slice(0, 10)}…</span>
              <span>{ok ? "✓ keep" : "✕ throw away"}</span>
            </li>
          );
        })}
      </ol>
      <p className="torrentlesson-note">
        The torrent lists the expected SHA-1 of every piece. Only the changed piece fails; the others are kept.
      </p>
      {received !== ORIGINAL && (
        <button className="torrentlesson-reset" onClick={() => setReceived(ORIGINAL)}>
          Reset
        </button>
      )}
    </div>
  );
}

/* ---------- lesson ---------- */

const openSite = (path = "/") => os.openApp("browser", { url: `http://seedhaven.swaraj${path}` });

const lesson: Lesson = {
  id: LESSON,
  order: 4,
  title: "Torrents",
  summary: "Download one file from many strangers, and use hashes to catch the ones who cheat.",
  steps: [
    {
      title: "Many senders, one file",
      body: () => (
        <>
          <p>
            Normally you download a file from one server. With <strong>BitTorrent</strong> you get it from many people at
            once: each one sends you some <strong>pieces</strong>, and your computer puts them back together.
          </p>
          <p>
            But you don’t know these people. What if one of them sends a broken or poisoned piece? The answer is the hash
            you just learned about. Before the download starts, you get a list with the fingerprint (a{" "}
            <strong>SHA-1</strong> hash) of every piece. Each piece that arrives is hashed and compared.
          </p>
          <PieceWidget />
        </>
      ),
      tasks: [
        {
          id: "tamper",
          text: "Change a letter in the box and watch only one piece fail",
          done: (e: OsEvent) => e.type === "hash:computed" && e.via === "lesson:04-torrents",
        },
      ],
    },
    {
      title: "Get a .torrent file",
      body: () => (
        <>
          <p>
            <strong>SeedHaven</strong> is a website that lists torrents of free files. Open it in the Browser, pick the{" "}
            <strong>Freedom Tech Handbook</strong> and press <strong>Download .torrent</strong>.
          </p>
          <OpenApp app="browser" args={{ url: `http://seedhaven.swaraj/t/${BOOK}` }}>
            Open SeedHaven
          </OpenApp>
          <p>
            <strong>SE</strong> (seeders) is how many people have the whole file and share it. <strong>LE</strong>{" "}
            (leechers) are people still downloading. A torrent with 0 seeders can’t be downloaded: nobody has it.
          </p>
        </>
      ),
      tasks: [
        {
          id: "visit",
          text: "Open SeedHaven in the Browser",
          done: (e) => e.type === "browser:navigated" && e.url.startsWith("http://seedhaven.swaraj/"),
        },
        {
          id: "download",
          text: "Download a .torrent file",
          done: (e) => e.type === "download:completed" && isTorrentPath(e.path),
          hint: "On a torrent's page, press the red “Download .torrent” button. It is saved in ~/Downloads.",
        },
      ],
    },
    {
      title: "Look inside the .torrent",
      body: () => (
        <>
          <p>
            Open <strong>Files</strong>, go to <strong>Downloads</strong>, right-click the .torrent and choose{" "}
            <strong>Open with → File Opener</strong>.
          </p>
          <OpenApp app="files" args={{ path: os.fs.resolve("~/Downloads") }}>
            Open Downloads
          </OpenApp>
          <p>You will see:</p>
          <ul>
            <li>the file names and sizes,</li>
            <li>the <strong>piece length</strong>: how big each piece is,</li>
            <li>one <strong>SHA-1</strong> per piece,</li>
            <li>
              the <strong>info hash</strong>: the SHA-1 of the whole “info” part. It is the torrent’s identity.
            </li>
          </ul>
        </>
      ),
      tasks: [
        {
          id: "inspect",
          text: "Open the .torrent in File Opener",
          done: (e) =>
            (e.type === "custom" && e.name === "torrent:inspected") || (e.type === "file:opened" && e.app === "fileopener" && isTorrentPath(e.path)),
          hint: "Right-click the .torrent in Files → Open with → File Opener.",
        },
      ],
      quiz: {
        question: "What is inside a .torrent file?",
        options: ["Names, sizes and a hash of every piece", "The files themselves, compressed to save space", "The addresses of everyone sharing the files"],
        answer: 0,
        explain: "A .torrent is small: it only describes the files and gives the fingerprint of each piece. The data comes from peers.",
      },
    },
    {
      title: "Download from the swarm",
      body: () => (
        <>
          <DownloadTaskEvidence step={SWARM_STEP} />
          <p>
            Now open the same .torrent in <strong>Torrents</strong> (double-click it in Files, or press{" "}
            <strong>Open in Torrents</strong> in File Opener).
          </p>
          <OpenApp app="torrents">Open Torrents</OpenApp>
          <p>Watch the piece grid:</p>
          <ul>
            <li>each colour is a different peer sending a piece,</li>
            <li>
              <span className="torrentlesson-ok">green</span> means the SHA-1 matched and the piece is kept,
            </li>
            <li>
              <span className="torrentlesson-bad">red ✕</span> means a peer sent a wrong piece. It is thrown away and asked
              for again from someone else. Peers that cheat twice get banned.
            </li>
          </ul>
          <p>Click any piece to compare the hash you expected with what each peer sent. Use “Slow” to watch closely.</p>
        </>
      ),
      tasks: [
        { id: "add", text: "Open the .torrent in Torrents", done: stateTask },
        { id: "bad", text: "See a bad piece get thrown away", done: stateTask },
        {
          id: "done",
          text: "Finish the download",
          done: stateTask,
          hint: "When it is done, press Open to look at what you downloaded. It is in ~/Downloads.",
        },
      ],
      quiz: {
        question: "A peer sends a piece whose SHA-1 doesn’t match the torrent. What happens?",
        options: ["It's kept and repaired by error correction", "The whole download is thrown away and restarts", "That piece is dropped and fetched again"],
        answer: 2,
        explain: "Each piece is checked on its own, so one bad piece costs only that piece. The rest of the download is safe.",
      },
    },
    {
      title: "Magnet links",
      body: () => (
        <>
          <DownloadTaskEvidence step={MAGNET_STEP} />
          <p>
            A <strong>magnet link</strong> is a .torrent without the file: it carries only the <strong>info hash</strong>.
            Your client asks peers for the rest (the file list and piece hashes), then checks that what they sent hashes
            to exactly that info hash.
          </p>
          <p>
            On SeedHaven, open <strong>Swaraj Linux 1.0</strong> and press <strong>Open magnet link</strong> (or the
            magnet icon in the list).
          </p>
          <OpenApp app="browser" args={{ url: `http://seedhaven.swaraj/t/${ISO}` }}>
            Open Swaraj Linux on SeedHaven
          </OpenApp>
          <p>
            Watch “Step 1”: one peer will try to slip you fake metadata (an .exe instead of the real files). Its hash is
            different, so it is rejected.
          </p>
        </>
      ),
      tasks: [
        { id: "magnet", text: "Add a magnet link to Torrents", done: stateTask },
        { id: "fake", text: "See fake metadata rejected", done: stateTask },
        { id: "meta", text: "Get the real metadata, checked against the info hash", done: stateTask },
        {
          id: "iso",
          text: "Finish the magnet download",
          done: stateTask,
        },
      ],
      quiz: {
        question: "A magnet link has only 40 hex characters. Why can you trust the files you get from it?",
        options: ["The site that shared the link vouches for it", "Everything you get must hash back to that info hash", "Magnet links are encrypted, so nobody can change them"],
        answer: 1,
        explain: "The info hash pins down the metadata, and the metadata pins down every piece. One short hash protects the whole download.",
      },
    },
    {
      title: "What you learned",
      body: () => (
        <>
          <ul>
            <li>A file can come from many strangers at once, cut into pieces.</li>
            <li>Every piece is checked against a SHA-1 hash, so cheaters are caught at once.</li>
            <li>The info hash identifies a torrent. A magnet link is just that hash.</li>
            <li>A hash doesn’t say who made a file. It only says “this is exactly the file that was described”.</li>
          </ul>
          <p>
            Next: checking a normal download yourself, with <code>sha256sum</code>.
          </p>
          <button className="torrentlesson-reset" onClick={() => openSite("/")}>
            Browse SeedHaven again
          </button>
        </>
      ),
      quiz: {
        question: "Who decides which pieces are good?",
        options: ["The tracker, which checks each piece for you", "The other peers, by voting on each piece", "Your own computer, by hashing each piece"],
        answer: 2,
        explain: "Nobody has to be trusted: your computer computes the hash itself and compares.",
      },
    },
  ],
};

export default lesson;
