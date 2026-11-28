import { myKeys } from "../../nostr/identity";
import { Json } from "../../nostr/ui";
import type { Lesson, NostrFilter, OsEvent } from "../../os/types";
import { Code, OpenApp } from "../../os/ui/kit";

const inspectorReq = (e: OsEvent, test: (f: NostrFilter) => boolean) =>
  e.type === "nostr:subscribed" && e.client === "inspector" && e.filters.some(test);

const lesson: Lesson = {
  id: "nostr-06-filters",
  course: "nostr-101",
  order: 6,
  title: "Filters",
  summary: "What apps ask relays for. Build filters in the Relay Inspector and watch REQ, EVENT and EOSE.",
  steps: [
    {
      title: "Asking a relay",
      body: () => (
        <>
          <p>
            A relay doesn't push a feed at you. The app sends a <strong>filter</strong>: a small JSON object that says
            which events it wants. For example, “the last 10 notes by these two people”:
          </p>
          <Json value={{ kinds: [1], authors: ["<pubkey 1>", "<pubkey 2>"], limit: 10 }} />
          <ul>
            <li>
              <Code>kinds</Code>, <Code>authors</Code>, <Code>ids</Code>: lists; an event matches if it is any of them.
            </li>
            <li>
              <Code>#t</Code>, <Code>#p</Code>, <Code>#e</Code>: tags (hashtags, people, events).
            </li>
            <li>
              <Code>since</Code> / <Code>until</Code>: a time window. <Code>limit</Code>: how many to send at most.
            </li>
          </ul>
          <p>Chirp's Home feed is just such a filter, with the people you follow as authors.</p>
        </>
      ),
    },
    {
      title: "Your own notes",
      body: () => (
        <>
          <p>
            Open the <OpenApp app="inspector">Relay Inspector</OpenApp>, a tool for developers. Build a filter for your own
            notes: kind <Code>1</Code>, author = you. Send it.
          </p>
          <p>
            Watch the log: your <Code>REQ</Code> goes out, the relay answers with one <Code>EVENT</Code> per matching note,
            then <Code>EOSE</Code> (“end of stored events”). The subscription stays open: new matching notes keep arriving
            until you send <Code>CLOSE</Code>.
          </p>
        </>
      ),
      tasks: [
        { id: "open", text: "Open the Relay Inspector", done: (e) => e.type === "app:opened" && e.app === "inspector" },
        {
          id: "mine",
          text: "Ask for your own notes (kind 1, author = you)",
          done: (e) => {
            const me = myKeys()?.pubkeyHex;
            return !!me && inspectorReq(e, (f) => !!f.authors?.includes(me) && (!f.kinds || f.kinds.includes(1)));
          },
        },
      ],
    },
    {
      title: "Other filters",
      body: () => (
        <>
          <p>Try a few more and see what comes back:</p>
          <ul>
            <li>
              The 5 newest notes from anyone: kinds <Code>1</Code>, limit <Code>5</Code>.
            </li>
            <li>
              Notes with a hashtag: <Code>#t</Code> = <Code>cyberswaraj</Code>.
            </li>
            <li>
              Profiles (kind <Code>0</Code>) from the last hour: since = one hour ago.
            </li>
          </ul>
        </>
      ),
      tasks: [
        { id: "limit", text: "Send a filter with a limit", done: (e) => inspectorReq(e, (f) => typeof f.limit === "number") },
        {
          id: "tag-or-time",
          text: "Send a filter with a tag or a time window",
          done: (e) => inspectorReq(e, (f) => f.since !== undefined || f.until !== undefined || Object.keys(f).some((k) => k.startsWith("#"))),
        },
      ],
    },
    {
      title: "A fake event",
      body: () => (
        <>
          <p>
            The Inspector can also sign and send a raw event. Write one, press <strong>Sign</strong>, then{" "}
            <strong>Tamper</strong> (it changes the content after signing) and send it.
          </p>
          <p>
            The relay checks the id and the signature, finds they don't match, and answers <Code>OK false</Code>. Nobody can
            put words in your mouth.
          </p>
        </>
      ),
      tasks: [
        {
          id: "send",
          text: "Send a tampered event from the Inspector and receive a relay rejection",
          done: (e) => e.type === "nostr:tamper-rejected" && e.pubkey === myKeys()?.pubkeyHex,
        },
      ],
      quiz: {
        question: "What does EOSE from a relay mean?",
        options: ["The relay is about to close the connection", "Your filter was wrong and nothing matched", "Stored matches are done; new ones come live"],
        answer: 2,
        explain: "EOSE = End Of Stored Events. Apps use it to stop showing the loading spinner.",
      },
    },
  ],
};

export default lesson;
