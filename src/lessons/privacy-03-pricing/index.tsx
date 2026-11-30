import type { Lesson } from "../../os/types";
import { Callout, OpenApp } from "../../os/ui/kit";
import { custom } from "../../privacy/checks";

const lesson: Lesson = {
  id: "privacy-03-pricing",
  course: "privacy-101",
  order: 3,
  title: "Same game, different price",
  summary: "See a shop price a game from your ad profile, then block the tracker and clear cookies to get the plain price.",
  apps: ["browser"],
  steps: [
    {
      title: "Prices that follow you",
      body: () => <>
        <p>When a shop can buy your profile, it can show you a different price from the next person. This is called <strong>personalised</strong> or <strong>dynamic pricing</strong>.</p>
        <p>Sony has been testing different PlayStation Store prices for different users on the same games. Insurers price cover using driving and health data. Shops have been accused of showing higher prices to people on iPhones.</p>
        <p>Do the previous lesson first: the shop here uses the profile AdNet built there.</p>
      </>,
    },
    {
      title: "Check your price",
      body: () => <>
        <p>Open the Starfall Odyssey page on <strong>bazaar.swaraj</strong> and note the price. Then open <strong>Lab X-ray</strong> under the price to see which AdNet labels pushed it up.</p>
        <OpenApp app="browser" args={{ url: "http://bazaar.swaraj/starfall" }}>Open bazaar.swaraj</OpenApp>
        <Callout title="Made-up numbers">bazaar.swaraj adds a fixed percentage per label. Real shops use secret models and don’t show them, which is why it’s so hard to notice.</Callout>
      </>,
      tasks: [
        { id: "personal", text: "See a price raised by your ad profile", done: custom("privacy:price", (d) => d.personalised === true), hint: "No markup? Read the articles from the previous lesson with tracker blocking off, then reload the shop." },
      ],
    },
    {
      title: "Hide from the tracker",
      body: () => <>
        <p>Click the <strong>shield</strong> in the browser toolbar, to the left of Downloads:</p>
        <ol>
          <li>Turn on <strong>Block trackers</strong>. Real browsers do this with Brave Shields or the uBlock Origin extension.</li>
          <li>Click <strong>Clear cookies and site data</strong>. Your browser forgets its AdNet ID.</li>
          <li>Open the Starfall Odyssey page again and compare the price.</li>
        </ol>
      </>,
      tasks: [
        { id: "block", text: "Turn on tracker blocking", done: custom("privacy:blocking", (d) => d.on === true) },
        { id: "clear", text: "Clear the AdNet cookie", done: custom("privacy:cookies-cleared", (d) => d.had === true) },
        { id: "plain", text: "See the plain price with the tracker blocked", done: custom("privacy:price", (d) => d.tracked === false && d.personalised === false) },
      ],
    },
    {
      title: "What did that fix?",
      body: () => <>
        <p>Open <strong>adnet.swaraj</strong> again. It no longer recognises your browser, but it says it still keeps your <strong>old profile</strong>. Clearing cookies cuts the link from now on. It doesn’t delete what was already collected.</p>
        <OpenApp app="browser" args={{ url: "http://adnet.swaraj/" }}>Open adnet.swaraj</OpenApp>
        <p>Trackers have other ways to recognise you:</p>
        <ul>
          <li><strong>Logging in:</strong> your account is a better ID than any cookie.</li>
          <li><strong>Fingerprinting:</strong> your screen size, fonts and settings together are often unique. Brave, Mullvad Browser and Tor Browser try to make everyone look the same.</li>
          <li><strong>Your IP address:</strong> a VPN or Tor hides it from the site.</li>
          <li><strong>Apps:</strong> an app can collect far more than a web page. That’s the next lesson.</li>
        </ul>
      </>,
      tasks: [
        { id: "forgotten", text: "See that AdNet no longer recognises your browser", done: custom("privacy:profile-viewed", (d) => d.cookie === null) },
      ],
      quiz: {
        question: "You cleared your cookies. What happened to the profile AdNet had already built?",
        options: [
          "AdNet deleted it, because the cookie it belonged to is gone",
          "The shop now shows the plain price to everyone in your city",
          "AdNet keeps it; it just can’t link your new visits to it",
        ],
        answer: 2,
        explain: "The profile lives on AdNet’s servers. Clearing cookies only removes the ID from your browser, so new visits start a fresh, unlinked profile.",
      },
    },
  ],
};

export default lesson;
