import { expect, it } from "vitest";
import { balance, claim, confirmations, createChain, FAUCET, labAddress, MERCHANT, mine, parseSats, send, UTXOs, FEE } from "./chain";

const alice = labAddress("02" + "a".repeat(64));
const bob = labAddress("03" + "a".repeat(64));

it("funds a wallet from a finite genesis UTXO and confirms it only when mined", () => {
  const a = createChain();
  expect(a).toEqual(createChain());
  expect(balance(a, alice)).toEqual({ confirmed: 0, pending: 0 });
  const [b, tx] = claim(a, alice);
  expect(tx.outputs).toEqual([{ address: alice, sats: FAUCET }]);
  expect(balance(b, alice)).toEqual({ confirmed: 0, pending: FAUCET });
  expect(confirmations(b, tx.id)).toBe(0);
  expect(() => claim(b, alice)).toThrow(/already claimed/);
  expect(() => send(b, "alice", alice, bob, 1)).toThrow(/confirmed/);
  const c = mine(b);
  expect(balance(c, alice)).toEqual({ confirmed: FAUCET, pending: 0 });
  expect(confirmations(c, tx.id)).toBe(1);
  expect(confirmations(mine(c), tx.id)).toBe(2);
  expect(c).toEqual(mine(claim(createChain(), alice)[0]));
});

it("locks spent inputs, creates change, and makes payments available to the recipient on mining", () => {
  const funded = mine(claim(createChain(), alice)[0]);
  const [pending, tx] = send(funded, "alice", alice, bob, 25_000);
  expect(tx.outputs).toEqual([{ address: bob, sats: 25_000 }, { address: alice, sats: FAUCET - 25_000 - FEE }]);
  expect(tx.fee).toBe(FEE);
  expect(balance(pending, alice)).toEqual({ confirmed: 0, pending: FAUCET - 25_000 - FEE });
  expect(balance(pending, bob)).toEqual({ confirmed: 0, pending: 25_000 });
  expect(() => send(pending, "alice", alice, MERCHANT, 1)).toThrow(/confirmed/);
  const settled = mine(pending);
  expect(settled.mempool).toHaveLength(0);
  expect(settled.blocks.at(-1)?.txids).toEqual([tx.id]);
  expect(balance(settled, bob)).toEqual({ confirmed: 25_000, pending: 0 });
  expect(UTXOs(settled).reduce((sum, out) => sum + out.sats, 0)).toBe(UTXOs(funded).reduce((sum, out) => sum + out.sats, 0) - FEE);
});

it("rejects live-looking addresses, invalid amounts and overdrafts without altering the chain", () => {
  const funded = mine(claim(createChain(), alice)[0]);
  const snapshot = structuredClone(funded);
  expect(() => send(funded, "alice", alice, "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", 1)).toThrow(/lab address/);
  expect(() => claim(funded, "invalid")).toThrow(/lab address/);
  expect(() => send(funded, "alice", alice, bob, FAUCET)).toThrow(/confirmed/);
  expect(() => send(funded, "alice", alice, bob, 1.25)).toThrow(/whole/);
  for (const value of ["0", "1.25", "1e4", "-1", "9007199254740992"]) expect(() => parseSats(value)).toThrow(/whole/);
  expect(parseSats(" 25000 ")).toBe(25_000);
  expect(funded).toEqual(snapshot);
});

it("does not mint more coins when the faucet runs dry", () => {
  let chain = createChain();
  for (const output of UTXOs(chain)) [chain] = claim(chain, labAddress(output.vout.toString()));
  expect(() => claim(chain, bob)).toThrow(/empty/);
  expect(() => claim(chain, bob)).toThrow(/empty/);
});
