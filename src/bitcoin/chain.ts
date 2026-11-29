import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

// A deterministic classroom ledger, not Bitcoin serialization, consensus, or cryptographic authorization.
// The wallet owns outputs by local key derivation; only the wallet UI can submit payments.
const digest = (tag: string, value: unknown) => bytesToHex(sha256(utf8ToBytes(JSON.stringify([tag, value]))));
export const labAddress = (publicKey: string) => `lab1-${digest("address", publicKey).slice(0, 40)}`;
export const MERCHANT = labAddress("workshop merchant");
const DISPENSER = labAddress("genesis dispenser");
export const FAUCET = 100_000;
export const FEE = 1_000;
export const LESSON_PAYMENT = 25_000;

interface Outpoint { txid: string; vout: number }
interface Output { address: string; sats: number }
export type Coin = Outpoint & Output;
export interface Transaction {
  id: string;
  kind: "genesis" | "funding" | "payment";
  inputs: Outpoint[];
  outputs: Output[];
  fee: number;
  author?: string; // Local lesson evidence only; never part of public node responses or transaction IDs.
}
export interface Block { hash: string; height: number; previous: string | null; txids: string[] }
export interface Chain { blocks: Block[]; mempool: string[]; transactions: Record<string, Transaction> }

const transaction = (kind: Transaction["kind"], inputs: Outpoint[], outputs: Output[], fee = 0): Transaction =>
  ({ id: digest("tx", { inputs, outputs, fee }), kind, inputs, outputs, fee });
const block = (height: number, previous: string | null, txids: string[]): Block =>
  ({ hash: digest("block", { height, previous, txids }), height, previous, txids });

export function createChain(): Chain {
  const genesis = transaction("genesis", [], Array.from({ length: 32 }, () => ({ address: DISPENSER, sats: FAUCET })));
  return { blocks: [block(0, null, [genesis.id])], mempool: [], transactions: { [genesis.id]: genesis } };
}

const key = ({ txid, vout }: Outpoint) => `${txid}:${vout}`;
const coins = (tx: Transaction): Coin[] => tx.outputs.map((out, vout) => ({ ...out, txid: tx.id, vout }));

/** Confirmed, unspent outputs, excluding inputs already reserved by the mempool. */
export function UTXOs(chain: Chain): Coin[] {
  const confirmed = chain.blocks.flatMap((b) => b.txids).map((id) => chain.transactions[id]);
  const pending = chain.mempool.map((id) => chain.transactions[id]);
  const spent = new Set([...confirmed, ...pending].flatMap((tx) => tx.inputs.map(key)));
  return confirmed.flatMap(coins).filter((out) => !spent.has(key(out)));
}

export function balance(chain: Chain, address: string) {
  const total = (outs: Output[]) => outs.reduce((sum, out) => sum + (out.address === address ? out.sats : 0), 0);
  return { confirmed: total(UTXOs(chain)), pending: total(chain.mempool.flatMap((id) => chain.transactions[id].outputs)) };
}

export function confirmations(chain: Chain, id: string): number {
  const mined = chain.blocks.find((b) => b.txids.includes(id));
  return mined ? chain.blocks.length - mined.height : 0;
}

function requireAddress(address: string) {
  if (!/^lab1-[0-9a-f]{40}$/.test(address) || address === DISPENSER) throw new Error("Enter a valid lab address (lab1-…). Real addresses are not accepted.");
}

function wholeSats(sats: number): number {
  if (!Number.isSafeInteger(sats) || sats <= 0) throw new Error("Enter a positive whole number of lab sats.");
  return sats;
}

export function parseSats(input: string): number {
  return wholeSats(/^\d+$/.test(input.trim()) ? Number(input) : NaN);
}

function enqueue(chain: Chain, tx: Transaction): [Chain, Transaction] {
  return [{ ...chain, mempool: [...chain.mempool, tx.id], transactions: { ...chain.transactions, [tx.id]: tx } }, tx];
}

export function fundingFor(chain: Chain, address: string): Transaction | undefined {
  return Object.values(chain.transactions).find((tx) => tx.kind === "funding" && tx.outputs[0].address === address);
}

export function claim(chain: Chain, address: string): [Chain, Transaction] {
  requireAddress(address);
  if (address === MERCHANT) throw new Error("The workshop merchant cannot claim faucet coins.");
  if (fundingFor(chain, address)) throw new Error("This wallet has already claimed its test coins.");
  const coin = UTXOs(chain).find((out) => out.address === DISPENSER);
  if (!coin) throw new Error("The lab faucet is empty.");
  return enqueue(chain, transaction("funding", [{ txid: coin.txid, vout: coin.vout }], [{ address, sats: coin.sats }]));
}

export function send(chain: Chain, author: string, from: string, to: string, sats: number): [Chain, Transaction] {
  requireAddress(from);
  requireAddress(to);
  wholeSats(sats);
  const target = sats + FEE;
  const inputs: Outpoint[] = [];
  let sum = 0;
  for (const coin of UTXOs(chain)) {
    if (coin.address !== from) continue;
    inputs.push({ txid: coin.txid, vout: coin.vout });
    sum += coin.sats;
    if (sum >= target) break;
  }
  if (sum < target) throw new Error("Not enough confirmed lab sats for the amount and fee.");
  const outputs = [{ address: to, sats }];
  if (sum > target) outputs.push({ address: from, sats: sum - target });
  return enqueue(chain, { ...transaction("payment", inputs, outputs, FEE), author });
}

/** Include the whole mempool in one block. No proof-of-work or reward; the lab cannot mint more coins. */
export function mine(chain: Chain): Chain {
  const tip = chain.blocks[chain.blocks.length - 1];
  return { ...chain, mempool: [], blocks: [...chain.blocks, block(tip.height + 1, tip.hash, chain.mempool)] };
}
