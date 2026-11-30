import type { Lesson } from "../../os/types";
import { Callout } from "../../os/ui/kit";
import { custom } from "../../privacy/checks";
import { ThreatModel } from "./ThreatModel";

const lesson: Lesson = {
  id: "privacy-06-threat-model",
  course: "privacy-101",
  order: 6,
  title: "Your threat model",
  summary: "Decide what you protect and from whom, save a plan you can follow, and avoid privacy fatigue.",
  apps: ["files", "texteditor"],
  steps: [
    {
      title: "Don’t burn out",
      body: () => <>
        <p>Privacy advice can feel endless: don’t click this, change that password, hackers everywhere. Many people give up. That’s called <strong>privacy fatigue</strong>.</p>
        <ul>
          <li>There’s no elitism in privacy. You don’t need GrapheneOS to start.</li>
          <li>Every step counts. Blocking trackers alone already changed your price in this course.</li>
          <li>Be as private as <strong>your</strong> life needs, not as private as possible.</li>
        </ul>
        <p>Working out what your life needs is called a <strong>threat model</strong>: what you want to protect, from whom, and how bad it would be if they got it.</p>
      </>,
    },
    {
      title: "Write yours",
      body: () => <>
        <p>Tick what matters to you. Your next steps fill in from what you tick. Save it, then open it in the Text Editor; it’s a normal file you can change.</p>
        <ThreatModel />
      </>,
      tasks: [
        { id: "save", text: "Save a threat model to ~/Documents/threat-model.txt", done: custom("privacy:threat-model", (d) => Array.isArray(d.who) && d.who.length > 0 && Array.isArray(d.what) && d.what.length > 0) },
        { id: "open", text: "Open threat-model.txt in the Text Editor", done: (e) => e.type === "file:opened" && e.app === "texteditor" && /\/home\/[^/]+\/Documents\/threat-model\.txt$/.test(e.path) },
      ],
    },
    {
      title: "Keep going",
      body: () => <>
        <p>A journalist and a student need different setups, and your own needs change too: a new job, a move, a protest coming up. Look at your threat model again when they do.</p>
        <p>Stay informed and do it with others: come to the next Cyberswaraj session and bring a friend’s phone to fix together.</p>
        <Callout title="Other courses">Tor & Web Privacy shows who can see your browsing, and Mesh & Off-grid Messaging shows how to talk when the network is down.</Callout>
      </>,
      quiz: {
        question: "Your cousin wants to “be private” but feels overwhelmed. What is the best first move?",
        options: [
          "Install GrapheneOS and Linux this weekend, before anything else",
          "Stop using phones and the internet until they understand it all",
          "Decide what they want to protect and from whom, then do one step",
        ],
        answer: 2,
        explain: "A threat model turns endless advice into a short list. Small steps that fit their life beat a perfect setup they abandon.",
      },
    },
  ],
};

export default lesson;
