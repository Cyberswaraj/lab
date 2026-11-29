import type { Evidence } from "../../apps/mesh-lab/messenger";
import type { Lesson, OsEvent } from "../../os/types";
import { Callout, OpenApp } from "../../os/ui/kit";

const objective = (name: Evidence) => (e: OsEvent) => e.type === "custom" && e.name === `mesh:${name}`;

const lesson: Lesson = {
  id: "mesh-01-off-grid",
  course: "mesh-101",
  order: 1,
  title: "Message without the internet",
  summary: "Learn a route from an announcement, reroute over radio, and retry a message after a partition.",
  apps: ["mesh-lab"],
  steps: [
    {
      title: "Who sends, and who forwards?",
      body: () => <>
        <p>Field Team needs to get a message to Shelter Desk. They can’t reach each other directly. Instead, nearby transport nodes can forward packets one hop at a time.</p>
        <p>The two messaging <strong>endpoints</strong> make or receive messages. The <strong>transport nodes</strong> (Ridge, Repeater and Town) forward traffic. Local Wi-Fi connects each endpoint to its nearest transport node. Between Ridge and Town, the internet uplink is one option; a pair of LoRa radio links is another.</p>
        <p>In Reticulum, a destination can send an <strong>announce</strong>. Transport nodes can pass it on and remember how to get back to the destination. <a href="https://reticulum.network/manual/understanding.html#the-announce-mechanism-in-detail" target="_blank" rel="noreferrer">Reticulum Manual: The Announce Mechanism</a>.</p>
        <Callout title="A model, not a radio app">Mesh Lab uses simulated links and instant announcements. It does not send real messages or model Reticulum packets, cryptography, radio range or timing.</Callout>
      </>,
    },
    {
      title: "Run the outage drill",
      body: () => <>
        <OpenApp app="mesh-lab">Open Mesh Lab</OpenApp>
        <ol>
          <li>Leave <strong>Field Team</strong> as sender. Click <strong>Announce Shelter Desk</strong> and look for the learned path. Send a short message; check that it was delivered through the internet uplink.</li>
          <li><strong>Cut internet uplink</strong> and send a second message. Check that its path goes through Repeater over both LoRa links.</li>
          <li>Keep the uplink down and <strong>Cut ridge radio</strong>. Send another message. Its outbox row says <strong>Queued at sender</strong>, not delivered. Try announcing Shelter Desk again: this cannot repair a broken crossing.</li>
          <li><strong>Restore ridge radio</strong> without restoring the internet. The sending app retries the queued message. Check that the same outbox row now reads <strong>Delivered after retry</strong>.</li>
        </ol>
        <p>When a link changes, this model reruns announcements from endpoints that already sent one. Try changing the sender to see whether the reverse route has been announced.</p>
      </>,
      tasks: [
        { id: "learn", text: "Learn a route from a destination announcement", done: objective("discovered") },
        { id: "internet", text: "Deliver a message across the internet uplink", done: objective("uplink-delivery") },
        { id: "radio", text: "Deliver a message over radio with the uplink down", done: objective("off-grid") },
        { id: "queue", text: "Queue a message during the partition", done: objective("partition-queued") },
        { id: "retry", text: "Deliver that queued message over the restored radio route", done: objective("partition-recovered") },
      ],
    },
    {
      title: "A route is not a guarantee",
      body: () => <>
        <p>Losing the internet didn’t split the mesh because the radio path still crossed the gap. Losing the last crossing did split it: local links could still work, but no chain of working links reached the other side.</p>
        <p>An announcement tells nodes where to forward. It does not carry a queued message across a missing link. The app in this exercise kept the message at the sender and retried once it learned a working route. That queue is a feature of this lab’s messaging app, not a guarantee made by the routing layer.</p>
      </>,
      quiz: {
        question: "Both crossings are down. What let the queued message reach Shelter Desk?",
        options: ["A new announce crossed the gap before any link was restored", "A transport node delivered the message directly over its local Wi-Fi", "A radio path returned and the sender retried"],
        answer: 2,
        explain: "The message stayed at the sending app until a complete path existed again. Local links on either side were not enough.",
      },
    },
  ],
};

export default lesson;
