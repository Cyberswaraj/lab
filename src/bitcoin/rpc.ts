import { confirmations, type Chain } from "./chain";

export const RPC_METHODS = [
  "getblockchaininfo", "getrawmempool", "getblockhash HEIGHT", "getblock HASH", "getrawtransaction TXID 1",
];

/** Read-only subset with lab JSON, not a Core client or wire-compatible RPC. */
export function runRpc(chain: Chain, [method, ...args]: string[]): unknown {
  if (method === "getblockchaininfo" && !args.length) {
    const tip = chain.blocks[chain.blocks.length - 1];
    return { chain: "lab-regtest", blocks: tip.height, bestblockhash: tip.hash };
  }
  if (method === "getrawmempool" && !args.length) return [...chain.mempool];
  if (method === "getblockhash" && args.length === 1) {
    const block = /^\d+$/.test(args[0]) && chain.blocks[Number(args[0])];
    if (!block) throw new Error("Block height not found.");
    return block.hash;
  }
  if (method === "getblock" && args.length === 1) {
    const block = chain.blocks.find((b) => b.hash === args[0]);
    if (!block) throw new Error("Block hash not found.");
    return { hash: block.hash, height: block.height, previousblockhash: block.previous, tx: block.txids };
  }
  if (method === "getrawtransaction" && args.length === 2 && args[1] === "1") {
    const tx = /^[0-9a-f]{64}$/.test(args[0]) && chain.transactions[args[0]];
    if (!tx) throw new Error("Transaction ID not found.");
    return {
      txid: tx.id,
      confirmations: confirmations(chain, tx.id),
      blockhash: chain.blocks.find((b) => b.txids.includes(tx.id))?.hash ?? null,
      vin: tx.inputs,
      vout: tx.outputs.map((out, n) => ({ n, address: out.address, value_sats: out.sats })),
      fee_sats: tx.fee,
    };
  }
  throw new Error("Unsupported lab RPC method or arguments. Type help bitcoin-cli.");
}
