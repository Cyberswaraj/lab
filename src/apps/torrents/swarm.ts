/*
 * The pretend swarm: named peers with fixed personalities. Honest peers send the real piece bytes; malicious ones
 * send corrupted bytes (the client catches them with SHA-1) or, for magnet links, a fake info dict.
 * Only the network is simulated: every hash shown in the client is computed for real on the bytes "received".
 */

export type PeerKind = "honest" | "corrupt" | "fake-meta";

export interface PeerProfile {
  id: string;
  name: string;
  addr: string; // documentation IP ranges (RFC 5737), never real hosts
  place: string;
  client: string;
  kind: PeerKind;
  /** Seconds per piece (before jitter). */
  pace: number;
  /** For "corrupt" peers: corrupt every n-th piece they send (1 = all). */
  corruptEvery?: number;
  /** Seconds after start before the peer connects. */
  joinAt: number;
  colour: string; // CSS colour for the piece grid
}

export const PEERS: PeerProfile[] = [
  { id: "kavya", name: "kavya-thinkpad", addr: "203.0.113.24:51413", place: "Bengaluru", client: "qBittorrent 5.1", kind: "honest", pace: 1.9, joinAt: 0.3, colour: "#7fc8a9" },
  { id: "rpi", name: "raspberrypi-mysuru", addr: "198.51.100.7:6881", place: "Mysuru", client: "Transmission 4.0", kind: "honest", pace: 3.2, joinAt: 0.6, colour: "#9fb7ff" },
  { id: "fastgrab", name: "fastgrab-mirror", addr: "192.0.2.66:6969", place: "unknown", client: "FastGrab 9.9", kind: "corrupt", corruptEvery: 1, pace: 0.6, joinAt: 0.8, colour: "#ff6b57" },
  { id: "library", name: "library-node-chennai", addr: "203.0.113.90:51000", place: "Chennai", client: "libtorrent 2.0", kind: "honest", pace: 2.3, joinAt: 1.0, colour: "#ffb347" },
  { id: "arjun", name: "arjun-desktop", addr: "198.51.100.142:49160", place: "Pune", client: "Deluge 2.1", kind: "honest", pace: 2.7, joinAt: 1.3, colour: "#d9a6ff" },
  { id: "freebies", name: "freebies-4u", addr: "192.0.2.13:8999", place: "unknown", client: "BitBoost 1.2", kind: "corrupt", corruptEvery: 2, pace: 1.1, joinAt: 2.2, colour: "#ff9a8a" },
  { id: "seedbox", name: "seedbox-frankfurt", addr: "203.0.113.201:6881", place: "Frankfurt", client: "rTorrent 0.10", kind: "honest", pace: 1.5, joinAt: 2.8, colour: "#f4e6c8" },
];

/** The peer that answers a magnet link with forged metadata. */
export const FAKE_META_PEER: PeerProfile = {
  id: "turbo",
  name: "turbo-dl.swaraj",
  addr: "192.0.2.200:1337",
  place: "unknown",
  client: "TurboDL 3.0",
  kind: "fake-meta",
  pace: 1,
  joinAt: 0.4,
  colour: "#ff6b57",
};

/** A corrupt peer is banned after this many pieces fail the hash check. */
export const BAN_AFTER = 2;

/** What a malicious peer slips into a piece. */
export const INJECTED = new TextEncoder().encode("<<free-download-booster.exe injected here>>");

export function corrupt(piece: Uint8Array, seed: number): Uint8Array {
  const out = piece.slice();
  const at = piece.length > INJECTED.length ? seed % (piece.length - INJECTED.length) : 0;
  out.set(INJECTED.subarray(0, Math.min(INJECTED.length, out.length)), at);
  // if the injection happened to match the original bytes, flip one bit so the corruption is real
  if (out.every((b, i) => b === piece[i])) out[0] ^= 1;
  return out;
}
