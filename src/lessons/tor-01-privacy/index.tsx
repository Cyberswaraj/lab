import { os } from "../../os/api";
import type { Lesson, LessonTask } from "../../os/types";
import { Button } from "../../os/ui/kit";
import type { Observer, RouteId } from "../../apps/privacy-lab/model";

const launch = () => os.openApp("privacy-lab");
const LabButton = () => <Button variant="secondary" onClick={launch}>Open Privacy Lab</Button>;
const task = (id: string, text: string, route: RouteId, observer: Observer, signedIn = false): LessonTask => ({
  id, text, done: (event) => event.type === "custom" && event.name === `privacy:inspect:${route}:${observer}:${signedIn ? "signed-in" : "signed-out"}`,
});

const lesson: Lesson = {
  id: "tor-01-privacy",
  course: "tor-101",
  order: 1,
  title: "Who can see your visit?",
  summary: "Read a mock newsroom story and see what changes as you switch between direct web, Tor exits, and an onion service.",
  apps: ["privacy-lab"],
  steps: [
    {
      title: "One story, different routes",
      body: () => <>
        <p>You’re reading an article at <strong>newsroom.swaraj</strong>, a fictional newsroom inside the lab. Compare routes by asking who can see your IP, which site you reached, what you read, and which account you used.</p>
        <p>The Privacy Lab only changes a diagram and a mock visit. It won’t open a site, send a request, connect to Tor, or make your real browsing anonymous.</p>
        <LabButton />
      </>,
    },
    {
      title: "Direct: what does HTTPS change?",
      body: () => <>
        <p>In the Privacy Lab, choose <strong>Direct HTTP</strong>, then select <strong>Local network / ISP</strong>. Switch to <strong>Direct HTTPS</strong> and select the same observer. Compare the <strong>Request and response</strong> row.</p>
        <p>HTTPS encrypts the connection to the site. That does not hide the destination IP, and the network may still learn the hostname from DNS or other connection metadata. The newsroom itself can still read the request.</p>
        <LabButton />
      </>,
      tasks: [
        task("direct-http", "Inspect the local network on Direct HTTP", "direct-http", "local"),
        task("direct-https", "Inspect the local network on Direct HTTPS", "direct-https", "local"),
      ],
    },
    {
      title: "Tor: compare the entry and exit",
      body: () => <>
        <p>Select the <strong>Exit relay</strong> first on <strong>Tor + HTTP</strong>, then on <strong>Tor + HTTPS</strong>. Does Tor alone protect the HTTP request after it leaves the circuit?</p>
        <p>Still on Tor + HTTPS, select the <strong>Entry guard</strong> and compare its view with the exit’s. The guard sees your IP, while the exit connects to the public site. The public site sees the exit IP instead of yours.</p>
        <LabButton />
      </>,
      tasks: [
        task("exit-http", "Inspect the exit relay on Tor + HTTP", "tor-http", "exit"),
        task("exit-https", "Inspect the exit relay on Tor + HTTPS", "tor-https", "exit"),
        task("guard-https", "Inspect the entry guard on Tor + HTTPS", "tor-https", "guard"),
      ],
    },
    {
      title: "Onion services and personal logins",
      body: () => <>
        <p>Choose <strong>Onion service</strong> and select the <strong>Rendezvous relay</strong>. Instead of a public exit, the reader’s circuit meets the newsroom’s circuit there. The address bar shows a fictional label, not a real onion address.</p>
        <p>Select <strong>Newsroom</strong> while signed out. Click <strong>Use mock personal account</strong> and watch the observer’s view update. Compare the <strong>Reader IP</strong> and <strong>Personal account</strong> rows.</p>
        <LabButton />
      </>,
      tasks: [
        task("rendezvous", "Inspect the rendezvous relay", "onion", "rendezvous"),
        task("before-login", "Inspect the onion newsroom before signing in", "onion", "newsroom"),
        task("after-login", "Inspect the onion newsroom after signing in", "onion", "newsroom", true),
      ],
    },
    {
      title: "Separate network privacy from identity",
      body: () => <>
        <p>HTTPS protects the contents in transit. Tor changes which network parties see the source and destination. Neither makes a personal login invisible to the site you sign in to.</p>
        <p>This model looks at one observer at a time. A party watching multiple points may compare timing and traffic patterns. Sites can also recognize accounts or browser identifiers, and a compromised device can undermine network protections.</p>
      </>,
      quiz: {
        question: "You sign in to your personal account on the newsroom’s onion service. What can the newsroom learn?",
        options: ["Nothing about the visitor because the visit never used a public exit.", "The newsroom can link the visit to that account.", "The newsroom can read your IP directly from the rendezvous relay."],
        answer: 1,
        explain: "The route can hide the reader’s IP from the endpoint in this model, but the account is information the reader chose to give the endpoint.",
      },
    },
  ],
};

export default lesson;
