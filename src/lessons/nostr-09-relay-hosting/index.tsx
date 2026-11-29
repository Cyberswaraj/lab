import { get, update } from "idb-keyval";
import { useEffect, useState } from "react";
import { verifyNostrEvent, type NostrEvent } from "../../crypto/wallet";
import { CLOUD_HOST, relayHost, relayUrl } from "../../hosting/state";
import { useCloudAccount } from "../../hosting/use-cloud-account";
import { setMyRelays, useMyKeys, useMyRelays } from "../../nostr/identity";
import { useRelayLog, type Frame } from "../../nostr/pool";
import { os, useProfile } from "../../os/api";
import { useLessons } from "../../os/lessons";
import type { Lesson } from "../../os/types";
import { Button, Callout } from "../../os/ui/kit";

const ID = "nostr-09-relay-hosting";
const NOTE = "Hello from my relay";
const openCloud = () => os.openApp("browser", { url: `http://${CLOUD_HOST}/` });
const CloudButton = () => <Button onClick={openCloud}>Open cloud.swaraj</Button>;
const TerminalButton = ({ input }: { input?: string }) => <Button onClick={() => os.openApp("terminal", { input })}>Open Terminal</Button>;
const taskKey = (step: number, task: string) => `${ID}/${step}/${task}`;

function useHostingTasks(step: number, tasks: Record<string, boolean>) {
  const { id } = useProfile();
  useEffect(() => {
    if (os.profile().id !== id) return;
    const { markTask, doneTasks } = useLessons.getState();
    for (const [task, result] of Object.entries(tasks)) {
      const key = taskKey(step, task);
      if (result && !doneTasks[key]) markTask(key);
    }
  }, [step, id, tasks]);
}

function CloudStep() {
  const { id } = useProfile();
  const account = useCloudAccount(id)?.account;
  useHostingTasks(0, { account: !!account, vm: !!account?.vm });
  return <>
    <p>A relay runs as a service on a computer. Here you'll rent a <strong>simulated virtual machine (VM)</strong>: a computer you can manage without buying hardware.</p>
    <p>Open the cloud console. Make up an account name, create the simulated account, then click <strong>Provision VM</strong>. Find the new VM's IPv4 address.</p>
    <CloudButton />
    <Callout tone="tip">No real account, fee or internet server. Your VM and hosted relay live only in this browser's lab.</Callout>
  </>;
}

function SshStep() {
  const { id } = useProfile();
  const vm = useCloudAccount(id)?.account?.vm;
  const command = vm ? `ssh lab@${vm.ip}` : undefined;
  useHostingTasks(1, { ssh: !!vm?.connected, start: !!vm?.running, tls: vm?.tlsHost === relayHost(id) });
  return <>
    <p>SSH gives you a shell on a remote computer. In the lab Terminal, run <code>{command ?? "ssh lab@<VM IPv4>"}</code>. This opens a pretend remote shell; no SSH traffic or credentials are used.</p>
    <TerminalButton input={command} />
    <ol>
      <li><code>relay install</code> adds the relay software.</li>
      <li><code>relay start</code> starts it on the VM's internal port <code>7777</code>.</li>
      <li><code>relay route {relayHost(id)}</code> models a reverse proxy accepting secure WebSocket connections on port <code>443</code> and forwarding them to the relay.</li>
      <li>Run <code>exit</code> to return to the lab Terminal.</li>
    </ol>
    <p>These are training commands, not Linux deployment commands. On a real server you'd install a relay, configure WebSocket upgrades on the proxy and arrange a trusted TLS certificate for the hostname.</p>
  </>;
}

function DnsStep() {
  const { id } = useProfile();
  const vm = useCloudAccount(id)?.account?.vm;
  useHostingTasks(2, { dns: !!vm && vm.aRecord === vm.ip });
  return <>
    <p>DNS is the address book. In <strong>cloud.swaraj → DNS</strong>, save an <strong>A record</strong> for <code>{relayHost(id)}</code>, pointing to <code>{vm?.ip ?? "your VM's IPv4 address"}</code>.</p>
    <CloudButton />
    <p>The simulated <code>{relayUrl(id)}</code> works only when the A record points at the right VM, its relay service is running, and the matching TLS route is configured.</p>
  </>;
}

/** Credit the actual accepted note and an exact-id Inspector replay, not a send or subscription attempt. */
function noteProof(frames: Frame[], url: string, previous: string[], author?: string) {
  const sent = new Set<string>();
  const accepted = new Set(previous);
  const recent = new Set<string>();
  const queries = new Map<string, string>();
  const replayed = new Set<string>();
  let read = false;
  for (const { relay, dir, client, data } of frames) {
    if (relay !== url) continue;
    const [type, key, payload] = data;
    if (dir === "out" && client === "cli" && type === "EVENT") {
      const note = key as NostrEvent;
      if (note?.pubkey === author && note?.kind === 1 && note.content === NOTE) sent.add(note.id);
    } else if (dir === "in" && type === "OK" && typeof key === "string" && sent.has(key) && payload === true) {
      accepted.add(key);
      recent.add(key);
    } else if (client === "inspector" && typeof key === "string") {
      if (type === "REQ" && dir === "out" && data.length === 3) {
        const filter = payload as { ids?: string[] } | undefined;
        if (filter?.ids?.length === 1 && accepted.has(filter.ids[0])) queries.set(key, filter.ids[0]);
      } else if (type === "EVENT" && dir === "in") {
        const note = payload as NostrEvent;
        if (note?.id && queries.get(key) === note.id && verifyNostrEvent(note)) replayed.add(key);
      } else if (type === "EOSE" && dir === "in" && replayed.has(key)) {
        read = true;
      }
    }
  }
  return { recent, read };
}

/** Save acknowledged IDs separately from the bounded frame log so a reload between write and read works. */
function useNoteProof(owner: string, author: string | undefined, frames: Frame[]) {
  const key = author ? `lab:relay-hosting-proof:${owner}:${author}` : undefined;
  const [saved, setSaved] = useState<{ key: string; ids: string[] }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    void get<string[]>(key).then((ids) => { if (active) setSaved({ key, ids: ids ?? [] }); }).catch(() => {});
    return () => { active = false; };
  }, [key]);
  const ids = key && saved?.key === key ? saved.ids : undefined;
  const { recent, read } = noteProof(frames, relayUrl(owner), ids ?? [], author);
  const newIds = ids?.length ? [...recent].filter((id) => !ids.includes(id)) : [...recent];
  const delta = newIds.join(",");
  useEffect(() => {
    // Wait for the read before updating, and only persist IDs that aren't there already.
    if (!key || !ids || !delta) return;
    let active = true;
    let next: string[];
    // Kind 1 notes are bounded by the hosting relay's storage cap.
    void update<string[]>(key, (old) => (next = [...new Set([...(old ?? []), ...delta.split(",")])]))
      .then(() => { if (active) setSaved({ key, ids: next }); }).catch(() => {});
    return () => { active = false; };
  }, [key, ids, delta]);
  return { ok: (ids?.length ?? 0) > 0, read: !!ids?.length && read };
}

function TestStep() {
  const { id } = useProfile();
  const key = useMyKeys();
  const url = relayUrl(id);
  const relays = useMyRelays();
  const configured = relays.some((relay) => relay.url === url && relay.read && relay.write);
  const frames = useRelayLog((state) => state.frames);
  const command = `nostr event -k 1 -c "${NOTE}" ${url}`;
  const proof = useNoteProof(id, key?.pubkeyHex, frames);
  useHostingTasks(3, { ...proof, configured: proof.read && configured });
  return <>
    <p>Send a signed note using the normal Nostr client. If you don't have a lab Nostr key yet, run <code>nostr key new</code> first. Don't use a real secret key for this exercise.</p>
    <p>Run <code>{command}</code>. The explicit URL sends only to this relay, not to any other configured relays. Look for <code>OK</code> and copy the event's <code>id</code> from the JSON.</p>
    <TerminalButton input={key ? command : undefined} />
    <p>Open Relay Inspector. Add <code>{url}</code> under Relays, leaving only it checked. Choose <strong>Edit as JSON</strong>, enter <code>{'[{"ids":["PASTE_EVENT_ID_HERE"]}]'}</code> with the copied ID, then click <strong>Send REQ</strong>. The relay sends the stored <code>EVENT</code> and then <code>EOSE</code> (end of stored events).</p>
    <Button onClick={() => os.openApp("inspector")}>Open Relay Inspector</Button>
    <p>After verifying your note, enable this relay for the next lessons. The lab keeps any other relays you already added.</p>
    <Button disabled={!proof.read || configured} onClick={() => setMyRelays([...relays.filter((relay) => relay.url !== url), { url, read: true, write: true }])}>
      {configured ? "Practice relay enabled" : "Enable practice relay"}
    </Button>
    <p>Other Nostr clients <em>inside this lab</em> can use the same URL. External clients cannot reach it. Keep your practice note off public relays by selecting only the simulated relay when sending.</p>
  </>;
}

const lesson: Lesson = {
  id: ID,
  course: "nostr-101",
  apps: ["browser", "terminal", "inspector"],
  order: 3,
  title: "Host a Nostr relay",
  summary: "Practice VM, SSH, DNS and TLS setup; send a signed note through your browser-hosted relay.",
  steps: [
    { title: "Get a VM", body: CloudStep, tasks: [
      { id: "account", text: "Create a simulated account" },
      { id: "vm", text: "Provision a VM" },
    ] },
    { title: "Set up the service", body: SshStep, tasks: [
      { id: "ssh", text: "Connect to your VM" },
      { id: "start", text: "Start the relay service" },
      { id: "tls", text: "Configure the TLS route" },
    ] },
    { title: "Point DNS at the VM", body: DnsStep, tasks: [{ id: "dns", text: "Point the A record at your VM" }], quiz: {
      question: "What does the A record do?",
      options: ["Maps the hostname to an IPv4 address", "Provides a certificate for the hostname", "Forwards WebSocket traffic to the relay"],
      answer: 0,
      explain: "DNS supplies the IP address. A separate TLS endpoint secures the connection and a proxy can forward it to the relay.",
    } },
    { title: "Send and read a note", body: TestStep, tasks: [
      { id: "ok", text: "Get an OK for your signed note" },
      { id: "read", text: "Read the same event in Relay Inspector" },
      { id: "configured", text: "Enable the practice relay for the next lessons" },
    ] },
  ],
};

export default lesson;
