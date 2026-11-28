import { DEFAULT_RELAYS } from "../../nostr/config";
import { RelayEditor } from "../../nostr/ui";
import type { Lesson } from "../../os/types";
import { Callout, Code } from "../../os/ui/kit";

const lesson: Lesson = {
  id: "nostr-02-relays",
  course: "nostr-101",
  order: 2,
  title: "Relays",
  summary: "Relays store and pass on signed notes. Look at your relay list and change it.",
  steps: [
    {
      title: "What a relay is",
      body: () => (
        <>
          <p>
            A <strong>relay</strong> is a small server that does two things: it stores signed events (notes, profiles,
            likes…) and it sends them to anyone who asks.
          </p>
          <ul>
            <li>A relay can't post as you: it doesn't have your private key, and a fake note fails the signature check.</li>
            <li>A relay can refuse or delete your notes. So you use several, and you can switch any time.</li>
            <li>Anyone can run one. There is no “main” relay.</li>
          </ul>
          <p>
            Apps talk to relays over a WebSocket (a connection that stays open both ways) using a few simple messages.
            You'll see them in lesson 5.
          </p>
        </>
      ),
      quiz: {
        question: "A relay goes offline. What happens to your identity?",
        options: ["Your account is deleted with it", "You have to sign up again elsewhere", "Nothing: your identity is your key"],
        answer: 2,
        explain: "Relays only store copies. Your identity is your key, and the same notes sit on every relay you write to.",
      },
    },
    {
      title: "Your relay list",
      body: () => (
        <>
          <p>
            For this workshop the presenter runs a few temporary relays, and every new user starts with them:{" "}
            {DEFAULT_RELAYS.map((r, i) => (
              <span key={r}>
                {i > 0 && ", "}
                <Code>{r}</Code>
              </span>
            ))}
            . They are switched off after the workshop. Later you can use any public relay, or run your own.
          </p>
          <p>
            This list is shared: Chirp, flock.lab, the Relay Inspector and the terminal all read and write to the same
            relays. <strong>Read</strong> means “fetch notes from here”, <strong>write</strong> means “send my notes here”.
          </p>
          <RelayEditor />
          <Callout tone="tip">
            The status turns <em>open</em> once an app connects. If a relay shows <em>error</em>, check the address with
            the presenter.
          </Callout>
        </>
      ),
      tasks: [
        {
          id: "edit",
          text: "Change your relay list: add a relay (a suggestion is fine), or switch read/write",
          done: (e) => e.type === "nostr:relays",
          hint: "You can undo it right away: the task only checks that you changed something.",
        },
      ],
      quiz: {
        question: "You post from Chirp. Which relays get the note?",
        options: ["Chirp's own server, which shares it on", "Your relays that are marked write", "Every relay in the world, eventually"],
        answer: 1,
        explain: "Apps send your notes to your write relays. Other people read them from there.",
      },
    },
  ],
};

export default lesson;
