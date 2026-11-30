import type { ReactNode } from "react";
import type { Lesson } from "../../os/types";
import { Callout } from "../../os/ui/kit";

const Src = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const lesson: Lesson = {
  id: "privacy-01-why",
  course: "privacy-101",
  order: 1,
  title: "Why privacy matters",
  summary: "Four everyday reasons to care: your money, your things, your mind and your freedom.",
  apps: [],
  steps: [
    {
      title: "Not about hiding",
      body: () => <>
        <p>“I have nothing to hide” is the usual answer when privacy comes up. But privacy isn’t about hiding something bad. It’s about who gets to know you well enough to <strong>change what you pay, what you see and what you’re allowed to do</strong>.</p>
        <p>This course follows four questions:</p>
        <ol>
          <li><strong>Money:</strong> does what they know about you change your price?</li>
          <li><strong>Ownership:</strong> do you still control the things you paid for?</li>
          <li><strong>Your mind:</strong> who decides what you look at all day?</li>
          <li><strong>Power:</strong> what happens when this data meets people in charge?</li>
        </ol>
        <p>Then you’ll watch a tracker build a profile of you, see a shop change its price, and fix things on a simulated phone.</p>
      </>,
    },
    {
      title: "Money and ownership",
      body: () => <>
        <p><strong>Your data sets your price.</strong> Shops, insurers and lenders buy data to guess how much you’ll pay or how risky you are.</p>
        <ul>
          <li>Sony has been testing different PlayStation Store prices for different users on the same games: some people get bigger discounts than others (<Src href="https://psprices.com/news/sony-ab-testing-prices/">PSPrices</Src>).</li>
          <li>General Motors cars collected driving data that reached insurers through data brokers (<Src href="https://www.forbes.com/sites/rogerdooley/2024/03/12/your-driving-data-may-be-sold-to-insurers-general-motors-reveals/">Forbes</Src>).</li>
          <li>Companies sell health “risk scores” built from data people never knowingly shared (<Src href="https://www.politico.com/story/2019/02/03/health-risk-scores-opioid-abuse-1139978">Politico</Src>).</li>
        </ul>
        <p><strong>Do you own what you paid for?</strong> Products get worse once you’re locked in. Writer Cory Doctorow calls this <em>enshittification</em>.</p>
        <ul>
          <li>LG smart TVs were reported recording audio and scanning home networks for other devices (<Src href="https://www.notebookcheck.net/LG-smart-TVs-caught-logging-audio-with-screen-off-and-snooping-on-local-devices.1391214.0.html">Notebookcheck</Src>).</li>
          <li>Google plans to stop Android phones from installing apps by developers who haven’t registered with Google and shown ID (<Src href="https://keepandroidopen.org/">Keep Android Open</Src>).</li>
        </ul>
      </>,
    },
    {
      title: "Your mind and your freedom",
      body: () => <>
        <p><strong>Your mind.</strong> Free apps earn more the longer you scroll, and anger keeps people scrolling. “Rage bait” was Oxford’s word of the year for 2025 (<Src href="https://news.stanford.edu/stories/2025/12/rage-bait-explained-oxford-word-year">Stanford</Src>). In 2026 a US jury found Meta and YouTube negligent in a social media addiction case (<Src href="https://www.npr.org/2026/03/25/nx-s1-5746125/meta-youtube-social-media-trial-verdict">NPR</Src>).</p>
        <p><strong>Power.</strong> Data collected to sell ads doesn’t stay with advertisers:</p>
        <ul>
          <li>In 2026 the FBI director confirmed under oath that the FBI buys Americans’ location data from data brokers (<Src href="https://www.theguardian.com/us-news/2026/mar/18/kash-patel-fbi-location-data">The Guardian</Src>).</li>
          <li>Canadian banks froze accounts linked to the 2022 trucker protest (<Src href="https://www.newsweek.com/banks-have-begun-freezing-accounts-linked-trucker-protest-1680649">Newsweek</Src>).</li>
          <li>India has seen leaks of millions of people’s personal data (<Src href="https://www.bitdefender.com/en-us/blog/hotforsecurity/indias-biggest-data-breach-hacking-gang-claims-to-have-stolen-815-million-peoples-personal-information">Bitdefender</Src>) and frozen bank accounts of critics (<Src href="https://www.theguardian.com/world/2015/apr/10/greenpeace-bank-accounts-frozen-by-indian-government">The Guardian</Src>).</li>
          <li>Age-verification laws make everyone upload ID to use the internet (<Src href="https://www.eff.org/deeplinks/2025/12/10-not-so-hidden-dangers-age-verification">EFF</Src>).</li>
        </ul>
        <Callout title="The pattern">Data collected for one reason gets used for another, by someone you never agreed to share it with.</Callout>
      </>,
      quiz: {
        question: "A friend says: “I have nothing to hide.” Which reply fits this lesson?",
        options: [
          "Data about you can change your prices and what you see",
          "Only criminals need privacy, so they should be fine",
          "Privacy matters only to people who use the dark web",
        ],
        answer: 0,
        explain: "Privacy is about who knows enough to change your prices, your feed and your options, not about hiding wrongdoing.",
      },
    },
  ],
};

export default lesson;
