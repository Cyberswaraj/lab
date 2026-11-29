import { get, update } from "idb-keyval";
import type { NostrEvent } from "../crypto/wallet";

export const CLOUD_HOST = "cloud.swaraj";
export const relayHost = (owner: string) => `relay.${owner.replace(/(-+)$/, (_, dashes: string) => `.x${dashes.length}`)}.swaraj`;
export const relayUrl = (owner: string) => `wss://${relayHost(owner)}`;

export interface CloudAccount {
  name: string;
  vm?: {
    ip: string;
    connected?: boolean;
    installed?: boolean;
    running?: boolean;
    tlsHost?: string;
    aRecord?: string;
  };
  events: NostrEvent[];
}

type Fleet = { nextIp: number; accounts: Record<string, CloudAccount> };
const KEY = "lab:relay-hosting";
const empty = (): Fleet => ({ nextIp: 1, accounts: {} });
const accountKey = (owner: string) => `user:${owner}`;
export const readFleet = async () => await get<Fleet>(KEY) ?? empty();
export const readAccount = async (owner: string) => (await readFleet()).accounts[accountKey(owner)];

interface Change { owner: string; event?: NostrEvent }
const watchers = new Set<(change: Change) => void>();
let channel: BroadcastChannel | undefined;
const dispatch = (change: Change) => { for (const watcher of watchers) watcher(change); };

function getChannel() {
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(KEY);
    channel.onmessage = ({ data }: MessageEvent<Change>) => dispatch(data);
  }
  return channel;
}

export function watchHosting(watcher: (change: Change) => void) {
  getChannel();
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}

function announce(change: Change) {
  dispatch(change);
  getChannel()?.postMessage(change);
}

/** A single lab-wide transaction allocates VM IPs and keeps routing and event writes consistent across tabs. */
export async function mutateHosting<T>(owner: string, action: (account: CloudAccount | undefined, fleet: Fleet) => T, event?: NostrEvent) {
  let result!: T;
  await update<Fleet>(KEY, (old) => {
    const fleet = old ?? empty();
    result = action(fleet.accounts[accountKey(owner)], fleet);
    return fleet;
  });
  if (!event || result === "stored" || result === "ephemeral") announce({ owner, event });
  return result;
}

export async function signUp(owner: string, name: string) {
  const clean = name.trim();
  if (!clean || clean.length > 64) throw new Error("Enter a fictitious name (1–64 characters).");
  await mutateHosting(owner, (account, fleet) => {
    if (!account) fleet.accounts[accountKey(owner)] = { name: clean, events: [] };
  });
}

export async function provision(owner: string) {
  await mutateHosting(owner, (account, fleet) => {
    if (!account) throw new Error("Create a simulated account first.");
    if (account.vm) return;
    if (fleet.nextIp > 253) throw new Error("This lab is out of simulated VM addresses.");
    account.vm = { ip: `192.0.2.${fleet.nextIp++}` };
  });
}

export async function saveARecord(owner: string, ip: string) {
  const fields = ip.split(".");
  if (fields.length !== 4 || !fields.every((field) => /^(0|[1-9]\d{0,2})$/.test(field) && Number(field) <= 255)) {
    throw new Error("Enter a valid IPv4 address.");
  }
  await configureVm(owner, (vm) => { vm.aRecord = ip; });
}

export async function configureVm<T>(owner: string, change: (vm: NonNullable<CloudAccount["vm"]>) => T) {
  return mutateHosting(owner, (account) => {
    if (!account?.vm) throw new Error("Provision your VM first.");
    return change(account.vm);
  });
}

/** Resolve the exact virtual hostname: DNS -> VM -> TLS route -> relay. */
export function resolveRelay(fleet: Fleet, url: URL) {
  for (const [key, account] of Object.entries(fleet.accounts)) {
    const owner = key.slice("user:".length);
    if (url.hostname !== relayHost(owner)) continue;
    const vm = account.vm;
    if (!vm?.aRecord) return { error: "No simulated DNS A record for this hostname." };
    if (vm.aRecord !== vm.ip) return { error: "The simulated A record does not point to the relay VM." };
    if (!vm.running) return { error: "The simulated relay service is stopped." };
    if (vm.tlsHost !== url.hostname) return { error: "No simulated TLS/WebSocket route for this hostname." };
    return { owner, account };
  }
  return { error: "No relay with that hostname exists in this lab." };
}
