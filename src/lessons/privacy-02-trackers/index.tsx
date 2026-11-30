import type { Lesson } from "../../os/types";
import { Callout, OpenApp } from "../../os/ui/kit";
import { custom, trackedPage } from "../../privacy/checks";

const counts = (d: Record<string, unknown>) => (d.counts ?? null) as { interest: number; pain: number; preference: number } | null;

const lesson: Lesson = {
  id: "privacy-02-trackers",
  course: "privacy-101",
  order: 2,
  title: "What a tracker learns",
  summary: "Read three ordinary pages and watch an ad network build a profile of your interests, worries and habits.",
  apps: ["browser"],
  steps: [
    {
      title: "One tag, many sites",
      body: () => <>
        <p>Free websites earn money from ads. To pick ads, a page loads a small piece of code (a <strong>tag</strong>) from an ad network. The tag sets a <strong>cookie</strong>, a random ID stored in your browser, and reports every page you open.</p>
        <p>The same ad network sits on thousands of sites. So it sees your ID on a health site, a game site and a shop, and joins them into one profile.</p>
        <Callout title="Simulated">In the lab, <strong>adnet.swaraj</strong> is the ad network and it lives only in this browser tab. The sites are fictional and nothing leaves your computer.</Callout>
      </>,
    },
    {
      title: "Browse like normal",
      body: () => <>
        <p>Read a few pages, the way you would on a normal evening:</p>
        <ol>
          <li>On <strong>askdoc.swaraj</strong>, open <em>Can’t sleep? What actually helps</em> and <em>Money stress at the end of the month</em>.</li>
          <li>On <strong>gamezone.swaraj</strong>, open the <em>Starfall Odyssey</em> review.</li>
        </ol>
        <p>Watch the ad box next to each article. It changes as AdNet learns about you.</p>
        <OpenApp app="browser" args={{ url: "http://askdoc.swaraj/" }}>Open askdoc.swaraj</OpenApp>
      </>,
      tasks: [
        { id: "sleep", text: "Read the sleep article on askdoc.swaraj", done: trackedPage("askdoc.swaraj/sleep"), hint: "If the shield in the browser toolbar is green, turn tracker blocking off for this exercise." },
        { id: "money", text: "Read the money article on askdoc.swaraj", done: trackedPage("askdoc.swaraj/money") },
        { id: "game", text: "Read the Starfall Odyssey review on gamezone.swaraj", done: trackedPage("gamezone.swaraj/starfall") },
      ],
    },
    {
      title: "Read your ad profile",
      body: () => <>
        <p>Open <strong>adnet.swaraj</strong>. Big ad companies have pages like this, though they show you only part of what they hold.</p>
        <OpenApp app="browser" args={{ url: "http://adnet.swaraj/" }}>Open adnet.swaraj</OpenApp>
        <p>AdNet sorts what it learned into three groups:</p>
        <ul>
          <li><strong>Interests:</strong> what you like, so brands can reach you.</li>
          <li><strong>Pain points:</strong> what worries you. Sleepless or broke people click on quick fixes and compare prices less.</li>
          <li><strong>Preferences and habits:</strong> when and how you browse and buy.</li>
        </ul>
        <p>You never typed “I can’t sleep” or “I’m short of money” into a form. Reading about it was enough.</p>
      </>,
      tasks: [
        {
          id: "profile",
          text: "See an AdNet profile with at least two pain points, one interest and one habit",
          done: custom("privacy:profile-viewed", (d) => { const c = counts(d); return !!c && c.pain >= 2 && c.interest >= 1 && c.preference >= 1; }),
        },
      ],
      quiz: {
        question: "You only read the money article, without searching or signing in. How did AdNet learn about your money worries?",
        options: [
          "askdoc.swaraj asked you about your salary in a hidden form",
          "Its tag on the page reported the visit under your cookie ID",
          "Your browser shared your bank details with every site",
        ],
        answer: 1,
        explain: "The page loaded AdNet’s tag, which sent the page you were reading along with your cookie ID. The topic of the page became a label in your profile.",
      },
    },
  ],
};

export default lesson;
