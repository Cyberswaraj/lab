import { DEFAULT_RELAYS } from "../../nostr/config";
import { RelayEditor } from "../../nostr/ui";
import type { Lesson } from "../../os/types";
import { Callout, CommandBlock, OpenApp } from "../../os/ui/kit";

const isNew = (url: string) => !DEFAULT_RELAYS.includes(url);

const lesson: Lesson = {
  id: "nostr-08-follows",
  course: "nostr-101",
  order: 8,
  title: "Follows and many relays",
  summary: "Follow people in one app and see it in the others. Your follow list lives with you, on your relays.",
  steps: [
    {
      title: "Follow someone",
      body: () => (
        <>
          <p>
            Ask your neighbour for their npub, or find someone in the Global feed, and follow them in{" "}
            <OpenApp app="chirp">Chirp</OpenApp>, on flock.lab, or with:
          </p>
          <CommandBlock>nostr follow npub1…</CommandBlock>
          <p>
            Following signs a <strong>kind 3</strong> event: your whole follow list, as a list of public keys. Each time you
            follow or unfollow, the app publishes a new list that replaces the old one.
          </p>
        </>
      ),
      tasks: [{ id: "follow", text: "Follow someone", done: (e) => e.type === "nostr:followed" && e.follow }],
    },
    {
      title: "It follows you around",
      body: () => (
        <>
          <p>
            Now look at your follow list in a <em>different</em> client: your profile on flock.lab, Chirp's Home feed, or:
          </p>
          <CommandBlock>nostr follows</CommandBlock>
          <p>
            The same people are there. On other networks your follows belong to the app. On Nostr they are a signed event
            on your relays, so any app you use tomorrow gets them too.
          </p>
        </>
      ),
      tasks: [
        { id: "see", text: "See your follow list in another client", done: (e) => e.type === "nostr:viewed" && e.what === "follows" && e.mine },
      ],
      quiz: {
        question: "Why does your follow list live on relays, not in the app?",
        options: ["So the app can sell it", "So every app you use sees the same follows, and no app can hold them hostage", "It's faster"],
        answer: 1,
        explain: "Your follow list is a signed kind 3 event. Any app can read it; only you can change it.",
      },
    },
    {
      title: "Many relays",
      body: () => (
        <>
          <p>
            People don't all use the same relays. If your friend writes only to a relay you don't read, you won't see their
            notes. Add a public relay to your list:
          </p>
          <RelayEditor />
          <p>
            Your old notes don't move by themselves. Save your profile again in Chirp (or <code>nostr profile --set
            about="…"</code>) so the new relay gets your kind 0, and follow or unfollow someone so it gets your kind 3.
          </p>
          <Callout tone="tip">
            Real apps also publish a relay list (kind 10002) so others know where to find you. Using several relays means no
            single one can make you disappear.
          </Callout>
        </>
      ),
      tasks: [
        { id: "add", text: "Add a relay that isn't a workshop relay", done: (e) => e.type === "nostr:relays" && e.relays.some(isNew) },
        {
          id: "copy",
          text: "Publish your profile or follow list to it",
          done: (e) => e.type === "nostr:published" && (e.kind === 0 || e.kind === 3) && e.accepted > 0 && e.relays.some(isNew),
        },
      ],
    },
    {
      title: "After the workshop",
      body: () => (
        <>
          <p>What you did today works the same with real apps on your phone or laptop:</p>
          <ul>
            <li>A key pair is your identity. Make one in a real app and back up the nsec like seed words.</li>
            <li>Keep the nsec in a signer app or browser extension; give apps your npub, not your nsec.</li>
            <li>The workshop relays are switched off soon. Use public relays, or run your own: anyone can.</li>
            <li>Pick any app you like. Your profile, notes and follows come with you.</li>
          </ul>
        </>
      ),
      quiz: {
        question: "You switch to a new Nostr app next year. What do you need to bring?",
        options: ["An export file from the old app", "Your private key (ideally through a signer)", "A new account and your friends' emails"],
        answer: 1,
        explain: "Your key unlocks everything: profile, notes and follows are already on the relays.",
      },
    },
  ],
};

export default lesson;
