import type { Lesson } from "../../os/types";
import { Callout, OpenApp } from "../../os/ui/kit";

const lesson: Lesson = {
  id: "nostr-03-chirp",
  course: "nostr-101",
  order: 3,
  title: "Profile and first note in Chirp",
  summary: "Set your name and bio (kind 0) and post your first note (kind 1) with the Chirp app.",
  steps: [
    {
      title: "Open Chirp",
      body: () => (
        <>
          <p>
            <OpenApp app="chirp">Chirp</OpenApp> is a Nostr app that looks like a classic social network: a feed, profiles,
            likes and replies. It uses your identity and relays from the last two lessons.
          </p>
          <p>
            Look at the <strong>Global</strong> feed: notes from everyone on your relays, which today means the people in
            this room.
          </p>
        </>
      ),
      tasks: [{ id: "open", text: "Open Chirp", done: (e) => e.type === "app:opened" && e.app === "chirp" }],
    },
    {
      title: "Your profile",
      body: () => (
        <>
          <p>
            In Chirp, open <strong>Settings</strong> and fill in your profile: a name and a short bio. A picture link is
            optional. Then save.
          </p>
          <p>
            Saving signs a <strong>kind 0</strong> event (kind = the type of an event; 0 means profile) and sends it to your
            relays. There is no sign-up: the relays just store your signed profile.
          </p>
          <Callout tone="tip">Use a name people here will recognise, so they can find and follow you later.</Callout>
        </>
      ),
      tasks: [
        {
          id: "profile",
          text: "Save your profile in Chirp",
          done: (e) => e.type === "nostr:published" && e.client === "chirp" && e.kind === 0 && e.accepted > 0,
          hint: "If no relay accepted it, check your relay list in Chirp's Settings.",
        },
      ],
    },
    {
      title: "Your first note",
      body: () => (
        <>
          <p>
            Go back to <strong>Home</strong> or <strong>Global</strong> and post a note. Say hello, and add a hashtag like{" "}
            <code>#cyberswaraj</code> if you like.
          </p>
          <p>
            A note is a <strong>kind 1</strong> event. Chirp signs it with your private key and sends it to each of your
            write relays, which answer “OK” if they stored it.
          </p>
        </>
      ),
      tasks: [
        {
          id: "note",
          text: "Post a note from Chirp",
          done: (e) => e.type === "nostr:note-action" && e.client === "chirp" && e.action === "post",
        },
        {
          id: "like",
          text: "Like or reply to someone else's note",
          done: (e) => e.type === "nostr:note-action" && e.client === "chirp" && (e.action === "like" || e.action === "reply") &&
            !!e.targetPubkey && e.targetPubkey !== e.pubkey,
          hint: "Use Like or Reply on another person's note. At least one relay must accept the action.",
        },
      ],
      quiz: {
        question: "Your profile and your notes: what are they on Nostr?",
        options: ["Signed events stored on relays", "Rows in Chirp's own database", "Files kept in your browser's storage"],
        answer: 0,
        explain: "Everything on Nostr is a signed event. The kind number says what it is: 0 = profile, 1 = note, 7 = like.",
      },
    },
  ],
};

export default lesson;
