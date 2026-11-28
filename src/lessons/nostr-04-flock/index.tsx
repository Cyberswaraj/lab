import { myKeys } from "../../nostr/identity";
import type { Lesson } from "../../os/types";
import { OpenApp } from "../../os/ui/kit";

const FLOCK = "http://flock.lab/";

const lesson: Lesson = {
  id: "nostr-04-flock",
  course: "nostr-101",
  order: 4,
  title: "Same data, another client",
  summary: "Open flock.lab in the browser: your profile and notes are already there.",
  steps: [
    {
      title: "Open flock.lab",
      body: () => (
        <>
          <p>
            <strong>flock.lab</strong> is a different Nostr app: a website, made by different people, with its own look. Open
            it in the <OpenApp app="browser" args={{ url: FLOCK }}>Browser</OpenApp>.
          </p>
          <p>You never signed up there. Will it know you?</p>
        </>
      ),
      tasks: [{ id: "visit", text: "Open flock.lab in the Browser", done: (e) => e.type === "browser:navigated" && e.url.includes("flock.lab") }],
    },
    {
      title: "Find yourself",
      body: () => (
        <>
          <p>
            Open your own profile page on flock.lab. Your name, bio and the note from Chirp are there, and so are the other
            people in the room.
          </p>
          <p>
            Nothing was copied from Chirp to flock.lab. Both asked the <em>same relays</em> for events signed by{" "}
            <em>your key</em>, and each shows them its own way. (In the lab both apps share your key pair; in real life you
            would log in to the second app with your key or a signer.)
          </p>
        </>
      ),
      tasks: [
        {
          id: "me",
          text: "Open your own profile on flock.lab",
          done: (e) => e.type === "nostr:viewed" && e.client === "flock.lab" && e.what === "profile" && e.mine,
        },
      ],
    },
    {
      title: "Post here, see it there",
      body: () => (
        <>
          <p>
            Post a note (or reply in a thread) on flock.lab. Then switch to <OpenApp app="chirp">Chirp</OpenApp>: the note
            shows up there too.
          </p>
          <p>
            This is the big idea of Nostr: your identity and your data aren't locked in an app. If an app goes away, or you
            stop liking it, you take your key to another one and everything is still there.
          </p>
        </>
      ),
      tasks: [
        {
          id: "post",
          text: "Post a note or reply from flock.lab",
          done: (e) => e.type === "nostr:published" && e.client === "flock.lab" && e.kind === 1 && e.accepted > 0,
        },
        {
          id: "chirp",
          text: "Look at your profile in Chirp again",
          done: (e) => e.type === "nostr:viewed" && e.client === "chirp" && e.what === "profile" && (e.mine || e.pubkey === myKeys()?.pubkeyHex),
        },
      ],
      quiz: {
        question: "Why did flock.lab show your profile without any sign-up?",
        options: [
          "Chirp sent it your password",
          "It read the same signed events from the same relays",
          "flock.lab and Chirp are the same app",
        ],
        answer: 1,
        explain: "Apps on Nostr are just different windows onto the same signed events on relays.",
      },
    },
  ],
};

export default lesson;
