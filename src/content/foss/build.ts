import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

export const releaseSource = 'print "Hello, Lab!"';
export const releaseEpoch = 1735689600;
export const releasePath = "/src/hello-lab";

export const environments = [
  { name: "Builder A", epoch: 1735722000, path: "/home/ana/hello-lab" },
  { name: "Builder B", epoch: 1735819200, path: "/build/bo/hello-lab" },
] as const;

type Environment = { epoch: number; path: string };
export type Recipe = { freezeTime: boolean; normalizePath: boolean };

// Fixed publisher download, not produced by the rebuilding code. LAB v1, PRINT, field lengths,
// then UTF-8 fields: 1735689600 + LF + /src/hello-lab; Hello, Lab!
const publisherHex = "4c41420101190b313733353638393630300a2f7372632f68656c6c6f2d6c616248656c6c6f2c204c616221";
export const publisherArtifact = () => hexToBytes(publisherHex);

const header = [0x4c, 0x41, 0x42, 1, 1]; // Magic "LAB", version 1, opcode 1 (PRINT)
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Compile one bounded instruction. There is no JavaScript evaluation, I/O, or user-defined code execution. */
export function build(source: string, machine: Environment, recipe: Recipe) {
  const match = /^print "([^"\r\n]{1,80})"$/.exec(source.trim());
  if (!match) throw new Error('Use one line: print "your message" (1–80 characters; no inner quotes).');
  const epoch = recipe.freezeTime ? releaseEpoch : machine.epoch;
  const path = recipe.normalizePath ? releasePath : machine.path;
  const metadata = encoder.encode(`${epoch}\n${path}`);
  const message = encoder.encode(match[1]);
  if (metadata.length > 255) throw new Error("Build metadata is too long.");
  return Uint8Array.of(...header, metadata.length, message.length, ...metadata, ...message);
}

export function inspect(bytes: Uint8Array) {
  const [metaSize, messageSize] = bytes.subarray(header.length, header.length + 2);
  const metaStart = header.length + 2;
  const messageStart = metaStart + metaSize;
  if (!header.every((byte, i) => byte === bytes[i]) || !metaSize || !messageSize ||
    bytes.length !== messageStart + messageSize) {
    throw new Error("Not a valid Hello Lab artifact.");
  }
  const metadata = decoder.decode(bytes.subarray(metaStart, messageStart));
  const fields = /^(\d+)\n(\/[^\n]+)$/.exec(metadata);
  if (!fields) throw new Error("Not valid Hello Lab build metadata.");
  return { epoch: Number(fields[1]), path: fields[2], message: decoder.decode(bytes.subarray(messageStart)) };
}

/** Interpret the PRINT instruction in the byte artifact, not the source editor's string. */
export const run = (bytes: Uint8Array) => inspect(bytes).message;

export const digest = (bytes: Uint8Array) => bytesToHex(sha256(bytes));
export function compare(left: Uint8Array, right: Uint8Array) {
  const leftHash = digest(left);
  const rightHash = digest(right);
  return {
    leftHash, rightHash, sameSha256: leftHash === rightHash,
    sameBytes: left.length === right.length && left.every((byte, i) => byte === right[i]),
  };
}
