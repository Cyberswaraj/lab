import { useState } from "react";
import { APK_SHA256, MIRROR_APK_SHA256, mirrorFiles, pigeonFiles } from "../../content/pigeon";
import { Callout, CommandBlock, Hash, OpenApp, Verdict } from "../../os/ui/kit";
import type { Lesson, OsEvent } from "../../os/types";

const APK = pigeonFiles.apk.name; // pigeon-2.4.1.apk
const MIRROR_APK = mirrorFiles.apk.name; // Pigeon_v2.4.1_FastMirror.apk

const downloaded = (name: string) => (e: OsEvent) => e.type === "download:completed" && e.path.split("/").pop() === name;
const hashed = (name: string) => (e: OsEvent) =>
  e.type === "hash:computed" && e.algorithm === "sha256" && e.input.split("/").pop() === name;
const ranCheck = (sumsFile: string) => (e: OsEvent) =>
  e.type === "terminal:command" && e.cmd === "sha256sum" && e.args.includes("-c") && e.args.includes(sumsFile) && /: OK/.test(e.output);

const clean = (s: string) => s.toLowerCase().replace(/[^0-9a-f]/g, "");

/** Paste two hashes, see whether they are the same (and where they differ). */
function HashCompare() {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const x = clean(a);
  const y = clean(b);
  return (
    <div className="lesson-widget" style={{ display: "grid", gap: "0.5rem" }}>
      <label>
        <small>Hash you computed</small>
        <input className="kit-input kit-mono" value={a} onChange={(e) => setA(e.target.value)} placeholder="paste from the terminal" spellCheck={false} style={{ width: "100%" }} />
      </label>
      <label>
        <small>Hash the developer published</small>
        <input className="kit-input kit-mono" value={b} onChange={(e) => setB(e.target.value)} placeholder="paste from pigeon.lab" spellCheck={false} style={{ width: "100%" }} />
      </label>
      {x.length === 64 && y.length === 64 && (
        <>
          <Hash value={x} compare={y} copy={false} />
          {x === y ? (
            <Verdict ok>Identical. You have exactly the file the developer published.</Verdict>
          ) : (
            <Verdict ok={false}>Different. This is not the file the developer published.</Verdict>
          )}
        </>
      )}
    </div>
  );
}

const lesson: Lesson = {
  id: "05-checking-downloads",
  order: 5,
  title: "Checking a download",
  summary: "Use SHA-256 to make sure the app you downloaded is the one the developer published.",
  steps: [
    {
      title: "Why check a download?",
      body: () => (
        <>
          <p>
            When you install an app, you run code written by someone else on your computer. If someone changed the file on
            the way (a hacked website, a dodgy mirror, a bad Wi-Fi network), you would run <em>their</em> code instead.
          </p>
          <p>
            Many projects publish the <strong>SHA-256 hash</strong> of each file. You hash the file you got and compare.
            Same hash: same file, to the last bit. Different hash: something changed.
          </p>
          <p>
            Our example is <strong>Pigeon</strong>, a pretend messenger app. Its official site is <code>pigeon.lab</code>.
          </p>
        </>
      ),
      quiz: {
        question: "You hash a file you downloaded and get a different hash from the one the developer published. What does it mean?",
        options: ["The file is fine, hashes change every time", "The file is not the one the developer published", "Your computer is broken"],
        answer: 1,
        explain: "SHA-256 gives the same hash for the same bytes, on every computer, every time. A different hash means different bytes.",
      },
    },
    {
      title: "Download Pigeon",
      body: () => (
        <>
          <p>Open the Browser and go to Pigeon’s official download page.</p>
          <OpenApp app="browser" args={{ url: "http://pigeon.lab/download" }}>
            Open pigeon.lab/download
          </OpenApp>
          <p>
            Download the <strong>Android app</strong> (<code>{APK}</code>) and the <strong>SHA256SUMS</strong> file. Both go
            into your <code>Downloads</code> folder.
          </p>
          <Callout title="Download each file once">
            A second download is saved as <code>pigeon-2.4.1 (1).apk</code>. The commands below expect the original name.
          </Callout>
        </>
      ),
      tasks: [
        { id: "apk", text: <>Download <code>{APK}</code> from pigeon.lab</>, done: downloaded(APK) },
        { id: "sums", text: <>Download <code>SHA256SUMS</code></>, done: downloaded("SHA256SUMS") },
      ],
    },
    {
      title: "Hash it yourself",
      body: () => (
        <>
          <p>Open the Terminal and go to your Downloads folder:</p>
          <OpenApp app="terminal">Open Terminal</OpenApp>
          <CommandBlock>cd ~/Downloads</CommandBlock>
          <p>Now compute the SHA-256 hash of the app:</p>
          <CommandBlock>{`sha256sum ${APK}`}</CommandBlock>
          <p>Compare it with the hash printed on pigeon.lab. It should be exactly this:</p>
          <Hash value={APK_SHA256} label="Published by Pigeon" />
          <p>Comparing 64 characters by eye is tiring. Paste both here and let the lab compare:</p>
          <HashCompare />
        </>
      ),
      tasks: [{ id: "hash", text: <>Run <code>sha256sum {APK}</code></>, done: hashed(APK), hint: "Run cd ~/Downloads first, then the command." }],
    },
    {
      title: "Let the computer compare",
      body: () => (
        <>
          <p>
            <code>SHA256SUMS</code> is a small text file: one line per release file, with its hash and its name. Have a look:
          </p>
          <CommandBlock>cat SHA256SUMS</CommandBlock>
          <p>
            <code>sha256sum -c</code> reads that list, hashes each file it names, and tells you <strong>OK</strong> or{" "}
            <strong>FAILED</strong>. <code>--ignore-missing</code> skips files you didn’t download (the Windows installer).
          </p>
          <CommandBlock>sha256sum -c --ignore-missing SHA256SUMS</CommandBlock>
          <p>
            You should see <code>{APK}: OK</code>.
          </p>
        </>
      ),
      tasks: [{ id: "check", text: <>Get <code>{APK}: OK</code> from <code>sha256sum -c</code></>, done: ranCheck("SHA256SUMS") }],
    },
    {
      title: "A faster mirror?",
      body: () => (
        <>
          <p>
            Search engines often show download mirrors above the real site. Visit <code>fastmirror.lab</code> and download
            Pigeon from there. Careful: some of the big buttons are ads, not the download.
          </p>
          <OpenApp app="browser" args={{ url: "http://fastmirror.lab/" }}>
            Open fastmirror.lab
          </OpenApp>
          <p>Then hash the file you got:</p>
          <CommandBlock>{`sha256sum ${MIRROR_APK}`}</CommandBlock>
          <p>Compare it with the official hash from pigeon.lab:</p>
          <Hash value={MIRROR_APK_SHA256} compare={APK_SHA256} label="The mirror's file" copy={false} />
          <Hash value={APK_SHA256} label="Published by Pigeon" copy={false} />
          <Verdict ok={false} detail="Not one group in common. Even a one-bit change gives a completely different hash.">
            The mirror’s app is not Pigeon’s app.
          </Verdict>
        </>
      ),
      tasks: [
        { id: "mirror-apk", text: <>Download the app from fastmirror.lab</>, done: downloaded(MIRROR_APK) },
        { id: "mirror-hash", text: <>Hash it with <code>sha256sum</code></>, done: hashed(MIRROR_APK) },
      ],
    },
    {
      title: "“But the mirror's checksum says OK”",
      body: () => (
        <>
          <p>
            The mirror also offers its own checksum file, <code>SHA256SUMS.txt</code>. Download it from fastmirror.lab and
            check:
          </p>
          <CommandBlock>sha256sum -c SHA256SUMS.txt</CommandBlock>
          <p>
            It says <strong>OK</strong>! Of course it does: whoever changed the app also wrote that checksum file. A hash
            only helps if it comes from someone you trust, through a channel the attacker can’t touch.
          </p>
          <Callout tone="warn" title="The lesson">
            A hash from the same place as the file proves nothing. How do you know a hash really comes from the developer?
            With a <strong>signature</strong> — that’s lesson 9.
          </Callout>
        </>
      ),
      tasks: [{ id: "mirror-check", text: <>Run <code>sha256sum -c SHA256SUMS.txt</code> on the mirror’s files</>, done: ranCheck("SHA256SUMS.txt") }],
      quiz: {
        question: "The mirror's own SHA256SUMS.txt matches its apk. Is the apk safe?",
        options: [
          "Yes, the checksum matches",
          "No: the same person who could change the apk could also change the checksum next to it",
          "Only if the download was fast",
        ],
        answer: 1,
        explain: "A checksum proves the file matches the checksum, nothing more. It must come from a source you trust: the developer, ideally signed with their key.",
      },
    },
  ],
};

export default lesson;
