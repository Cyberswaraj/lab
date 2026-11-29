import { useState } from "react";
import { newNostrKeys, signNostrEvent } from "../../crypto/wallet";
import { useRelayLog } from "../../nostr/pool";
import { Json } from "../../nostr/ui";
import "./lesson.css";
import type { Lesson } from "../../os/types";
import { Code, OpenApp } from "../../os/ui/kit";

/**
 * The last relay messages, newest first. (A small local list instead of the shared FrameLog, whose auto-scroll
 * effect crashes in browsers where scrollIntoView returns a Promise.)
 */
function RecentFrames() {
  const frames = useRelayLog((s) => s.frames);
  const last = frames.slice(-12).reverse();
  if (!last.length) return <p className="nostrui-muted">No messages yet: open Chirp or flock.swaraj and they will show up here.</p>;
  return (
    <div className="nostr101-frames">
      {last.map((f) => (
        <div key={f.seq} className={`nostr101-frame is-${f.dir}`}>
          <span className="nostr101-frame-dir">{f.dir === "out" ? "→" : "←"}</span>
          <span className="nostr101-frame-type">{String(f.data[0])}</span>
          <span className="nostr101-frame-body">{JSON.stringify(f.data.slice(1)).slice(0, 90)}</span>
        </div>
      ))}
    </div>
  );
}

/** A sample note signed with a throwaway key, to read the fields. */
function SampleEvent() {
  const [ev] = useState(() => signNostrEvent(newNostrKeys().secretHex, "Hello Nostr!", Math.floor(Date.now() / 1000), 1, [["t", "cyberswaraj"]]));
  return <Json value={ev} />;
}

const lesson: Lesson = {
  id: "nostr-05-under-the-hood",
  course: "nostr-101",
  order: 5,
  title: "Under the hood",
  summary: "Turn on Advanced mode: see the raw event, recompute its id with SHA-256 and check its signature.",
  steps: [
    {
      title: "Advanced mode",
      body: () => (
        <>
          <p>
            Every Nostr app in the lab has an <strong>Advanced</strong> switch. It shows what the app sends to relays and
            what comes back, and each note as raw JSON.
          </p>
          <p>
            Turn it on in <OpenApp app="chirp">Chirp</OpenApp> or on flock.swaraj.
          </p>
        </>
      ),
      tasks: [{ id: "adv", text: "Turn on Advanced mode in Chirp or flock.swaraj", done: (e) => e.type === "nostr:advanced" && e.on }],
    },
    {
      title: "An event, field by field",
      body: () => (
        <>
          <p>Every note, profile and like is one of these. Here is a sample:</p>
          <SampleEvent />
          <ul>
            <li>
              <Code>pubkey</Code>: who wrote it (hex public key).
            </li>
            <li>
              <Code>created_at</Code>: when, in seconds since 1970. <Code>kind</Code>: what it is.
            </li>
            <li>
              <Code>tags</Code>: links to other events and people, hashtags. <Code>content</Code>: the text.
            </li>
            <li>
              <Code>id</Code>: the SHA-256 hash of all the above (lesson 3 of Cryptography 101).
            </li>
            <li>
              <Code>sig</Code>: a Schnorr signature of the id, made with the private key (lesson 9).
            </li>
          </ul>
          <p>Now open the raw JSON of one of your own notes in Chirp or flock.swaraj.</p>
        </>
      ),
      tasks: [{ id: "json", text: "Show a note's raw JSON in a client", done: (e) => e.type === "nostr:viewed" && e.what === "json" }],
    },
    {
      title: "Check it yourself",
      body: () => (
        <>
          <p>
            Under the JSON, press <strong>Check id and signature</strong>. The app writes the event as one exact line of
            text, hashes it with SHA-256 and compares the result with the <Code>id</Code>. Then it checks the signature
            against the <Code>pubkey</Code>.
          </p>
          <p>
            That is why a relay can't change your words: one changed letter gives a different hash, and the signature no
            longer fits. Every app checks this before showing a note.
          </p>
        </>
      ),
      tasks: [
        {
          id: "verify",
          text: "Check a note's id and signature",
          done: (e) => e.type === "nostr:verified" && e.ok,
        },
      ],
      quiz: {
        question: "A relay changes one word in your note but keeps the old id and sig. What happens?",
        options: ["Nobody notices: the signature still checks", "The id no longer matches, so apps reject it", "Only the relay's operator can see the change"],
        answer: 1,
        explain: "The id is the hash of the content, and the signature covers the id. Any change breaks the check.",
      },
    },
    {
      title: "Messages on the wire",
      body: () => (
        <>
          <p>
            These are the latest messages between your apps and the relays, live. Advanced mode in each app shows the full
            log; click a message there to see all of it.
          </p>
          <RecentFrames />
          <ul>
            <li>
              <Code>→ REQ</Code>: “send me events that match this filter”.
            </li>
            <li>
              <Code>← EVENT</Code>: one matching event. <Code>← EOSE</Code>: “that's all I have stored”.
            </li>
            <li>
              <Code>→ EVENT</Code>: “store my new event”. <Code>← OK</Code>: the relay's answer.
            </li>
            <li>
              <Code>→ CLOSE</Code>: “stop sending me updates”.
            </li>
          </ul>
          <p>That's the whole protocol for reading and posting. Next lesson: writing your own filters.</p>
        </>
      ),
    },
  ],
};

export default lesson;
