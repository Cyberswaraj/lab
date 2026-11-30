import type { ReactNode } from "react";
import type { Lesson } from "../../os/types";
import { Callout, OpenApp } from "../../os/ui/kit";
import { phone } from "../../privacy/checks";

const Src = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const lesson: Lesson = {
  id: "privacy-04-apps",
  course: "privacy-101",
  order: 4,
  title: "Harden and switch",
  summary: "Tighten the apps you already use, swap an app for its website, and move to private alternatives on a simulated phone.",
  apps: ["phone"],
  steps: [
    {
      title: "Start with what you have",
      body: () => <>
        <p>You don’t have to change everything at once. Start by fixing the settings of apps you already use.</p>
        <ol>
          <li>Open <strong>WhatsApp</strong> on the phone and turn on <strong>End-to-end encrypted backup</strong>. Without it, your chat backup sits in Google Drive or iCloud where it can be read.</li>
          <li>In <strong>Settings</strong>, turn on <strong>Lockdown mode</strong>. It switches off features attackers often abuse. On iPhone it’s called Lockdown Mode; Android has Advanced Protection.</li>
        </ol>
        <OpenApp app="phone">Open Phone</OpenApp>
        <Callout title="On your own devices">Turn on full-disk encryption on laptops too: FileVault on a Mac, BitLocker on Windows, LUKS on Linux.</Callout>
      </>,
      tasks: [
        { id: "backup", text: "Turn on WhatsApp’s end-to-end encrypted backup", done: phone((p) => p.whatsappBackupEncrypted) },
        { id: "lockdown", text: "Turn on Lockdown mode", done: phone((p) => p.lockdown) },
      ],
    },
    {
      title: "Use the website instead",
      body: () => <>
        <p>An app installed on your phone can ask for your contacts, location, camera and microphone, and keeps running its tracking code. The same service in a browser gets far less access.</p>
        <p>Open <strong>Instagram</strong> on the phone and choose <strong>Uninstall and add instagram.com to home screen</strong>. You keep Instagram, minus the app.</p>
      </>,
      tasks: [
        { id: "web", text: "Replace the Instagram app with instagram.com on the home screen", done: phone((p) => !p.installed.includes("instagram") && p.webApps.includes("instagram.com")) },
      ],
    },
    {
      title: "Switch to better tools",
      body: () => <>
        <p>Now replace the apps that see the most. Open the <strong>App Store</strong> on the phone:</p>
        <ul>
          <li><strong>Signal</strong> for chats. Run by a non-profit, keeps almost nothing about who talks to whom.</li>
          <li><strong>Proton Mail</strong> for email. Proton can’t read your mailbox.</li>
          <li><strong>Brave</strong> as the browser. Blocks trackers out of the box.</li>
          <li><strong>FUTO Keyboard</strong>: install it, then make it the default keyboard in Settings. It works offline, voice typing included.</li>
        </ul>
        <p>In <strong>Settings › Private DNS</strong>, choose <strong>dns.nextdns.io</strong>. NextDNS blocks tracker addresses for every app, and your mobile network no longer sees every site name you look up.</p>
      </>,
      tasks: [
        { id: "signal", text: "Install Signal", done: phone((p) => p.installed.includes("signal")) },
        { id: "proton", text: "Install Proton Mail", done: phone((p) => p.installed.includes("protonmail")) },
        { id: "brave", text: "Install Brave", done: phone((p) => p.installed.includes("brave")) },
        { id: "keyboard", text: "Make FUTO Keyboard the default keyboard", done: phone((p) => p.keyboard === "futo") },
        { id: "dns", text: "Set Private DNS to NextDNS", done: phone((p) => p.privateDns === "nextdns") },
      ],
    },
    {
      title: "Going further",
      body: () => <>
        <p>Prefer <strong>free and open-source software</strong> (FOSS): anyone can check what it does. When the popular Simple Mobile Tools apps were sold to an ad company in 2023, the community forked their code and carried on as <Src href="https://fossify.org/">Fossify</Src>. With closed apps, you can’t do that.</p>
        <p>Setups people move to once the basics are done:</p>
        <ul>
          <li><strong>Operating system:</strong> GrapheneOS on phones, Linux on computers.</li>
          <li><strong>App stores:</strong> F-Droid, Zapstore.</li>
          <li><strong>Browsers:</strong> Brave or LibreWolf every day; Mullvad Browser or Tor Browser for more privacy. Extensions: uBlock Origin, NoScript.</li>
          <li><strong>Search:</strong> DuckDuckGo, Brave Search, Startpage, Kagi, or your own SearXNG.</li>
          <li><strong>Network:</strong> a VPN such as Mullvad or Proton VPN; NextDNS, or your own Unbound resolver.</li>
          <li><strong>Messaging and social:</strong> Signal, Nostr, Briar, Bitchat.</li>
          <li><strong>AI:</strong> Brave Leo, Proton Lumo, or a model running on your own machine.</li>
          <li><strong>Notes and documents:</strong> LibreOffice, Anytype, Logseq.</li>
          <li><strong>Money:</strong> cash and Bitcoin.</li>
        </ul>
        <p>Before you sign up for something, check it on <Src href="https://tosdr.org/en/">ToS;DR</Src> (terms of service, summarised), find alternatives on <Src href="https://alternativeto.net/">AlternativeTo</Src>, and look up company behaviour on the <Src href="https://consumerrights.wiki/w/Main_Page">Consumer Rights Wiki</Src>.</p>
      </>,
      quiz: {
        question: "Why does using instagram.com in a browser leak less than the Instagram app?",
        options: [
          "The website shows fewer posts, so there is less to track",
          "The browser limits what the page can reach on your phone",
          "Instagram is not allowed to collect data from the website",
        ],
        answer: 1,
        explain: "The service still sees what you do on it, but a web page can’t read your contacts, track your location in the background or watch other apps.",
      },
    },
  ],
};

export default lesson;
