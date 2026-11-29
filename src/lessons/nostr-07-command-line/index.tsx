import { myKeys } from "../../nostr/identity";
import type { Lesson, OsEvent } from "../../os/types";
import { CommandBlock, OpenApp } from "../../os/ui/kit";

const nostrCmd = (e: OsEvent, sub: string) => e.type === "terminal:command" && e.cmd === "nostr" && e.args[0] === sub && e.exitCode === 0;

const lesson: Lesson = {
  id: "nostr-07-command-line",
  course: "nostr-101",
  order: 7,
  title: "From the command line",
  summary: "The same identity and data in the terminal: nostr whoami, nostr req, nostr post.",
  steps: [
    {
      title: "Who am I?",
      body: () => (
        <>
          <p>
            A third kind of client: a command in the <OpenApp app="terminal">Terminal</OpenApp>. It works like{" "}
            <em>nak</em>, a tool Nostr developers use. Start with:
          </p>
          <CommandBlock>nostr whoami</CommandBlock>
          <p>
            Same npub, same relays as in Chirp. <code>nostr help</code> lists everything it can do.
          </p>
        </>
      ),
      tasks: [{ id: "whoami", text: "Run nostr whoami", done: (e) => nostrCmd(e, "whoami") }],
    },
    {
      title: "Ask the relays",
      body: () => (
        <>
          <p>Fetch your last 5 notes. The first line shows the filter it sends; then each event is one line of JSON:</p>
          <CommandBlock>nostr req -k 1 -a me -l 5</CommandBlock>
          <p>
            <code>-k</code> is the kind, <code>-a</code> the author (<code>me</code>, or anyone's npub), <code>-l</code> the
            limit. Add <code>--pretty</code> to make the JSON easier to read, or <code>--stream</code> to keep listening for
            new notes (Enter stops it).
          </p>
        </>
      ),
      tasks: [
        {
          id: "req",
          text: "Fetch your own notes with nostr req",
          done: (e) => {
            const me = myKeys()?.pubkeyHex;
            return e.type === "nostr:subscribed" && e.client === "cli" && !!me && e.filters.some((f) => f.authors?.includes(me));
          },
        },
      ],
    },
    {
      title: "Post from the terminal",
      body: () => (
        <>
          <CommandBlock>nostr post "Hello from the terminal!"</CommandBlock>
          <p>
            It prints the signed event, then each relay's answer. Now look at <OpenApp app="chirp">Chirp</OpenApp>: the note
            is there, next to the ones you posted with the mouse.
          </p>
          <p>Then check a note's id and signature, piping one command into the next:</p>
          <CommandBlock>nostr req -k 1 -a me -l 1 | nostr verify</CommandBlock>
        </>
      ),
      tasks: [
        {
          id: "post",
          text: "Post a note with nostr post",
          done: (e) => e.type === "nostr:published" && e.client === "cli" && e.kind === 1 && e.accepted > 0,
        },
        { id: "verify", text: "Verify an event with nostr verify", done: (e) => e.type === "nostr:verified" && e.client === "cli" && e.ok },
      ],
      quiz: {
        question: "The terminal, Chirp and flock.swaraj all show your note. Why?",
        options: ["They read the same events from the relays", "They share one database inside the lab", "The terminal copies notes into the apps"],
        answer: 0,
        explain: "Three clients, one identity, one set of events on the relays. The client is only how you look at them.",
      },
    },
  ],
};

export default lesson;
