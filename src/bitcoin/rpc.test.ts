import { expect, it } from "vitest";
import { claim, createChain, labAddress, mine, send, MERCHANT } from "./chain";
import { runRpc } from "./rpc";

it("reads the same transaction in the mempool and in its block without exposing local metadata", () => {
  const from = labAddress("Alice's public key");
  const [pending, tx] = send(mine(claim(createChain(), from)[0]), "alice-private-profile", from, MERCHANT, 25000);
  expect(runRpc(pending, ["getrawmempool"])).toEqual([tx.id]);
  const query = ["getrawtransaction", tx.id, "1"];
  expect(runRpc(pending, query)).toMatchObject({ txid: tx.id, confirmations: 0, fee_sats: 1000 });
  const mined = mine(pending);
  const hash = runRpc(mined, ["getblockhash", "2"]);
  expect(runRpc(mined, ["getblock", String(hash)])).toMatchObject({ height: 2, tx: [tx.id] });
  expect(runRpc(mined, ["getblockchaininfo"])).toMatchObject({ chain: "lab-regtest", blocks: 2, bestblockhash: hash });
  const result = runRpc(mined, query);
  expect(result).toMatchObject({ confirmations: 1, blockhash: hash });
  expect(JSON.stringify(result)).not.toContain("alice-private-profile");
  expect(runRpc(mined, ["getrawmempool"])).toEqual([]);
});

it("rejects arbitrary methods, network flags and malformed or missing lookups", () => {
  const chain = createChain();
  for (const args of [["sendrawtransaction", "data"], ["-rpcconnect=example.org", "getblockchaininfo"], ["getrawmempool", "garbage"]]) {
    expect(() => runRpc(chain, args)).toThrow(/Unsupported/);
  }
  expect(() => runRpc(chain, ["getrawtransaction", "constructor", "1"])).toThrow(/transaction/i);
  expect(() => runRpc(chain, ["getblockhash", "1e0"])).toThrow(/height/);
  expect(() => runRpc(chain, ["getblockhash", "1"])).toThrow(/height/);
});
