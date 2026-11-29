import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "../os/persist";
import { claim, confirmations, createChain, LESSON_PAYMENT, MERCHANT, mine, send, type Chain, type Transaction } from "./chain";

interface Saved {
  chain: Chain;
  rpcReads: Record<string, Record<string, true>>;
}

interface State extends Saved {
  claim(address: string): Transaction;
  send(profile: string, from: string, to: string, sats: number): Transaction;
  mine(): void;
  recordRpcRead(profile: string, txid: string): void;
}

export const useBitcoin = create<State>()(persist((set, get) => ({
  chain: createChain(),
  rpcReads: {},
  claim(address) {
    const [chain, tx] = claim(get().chain, address);
    set({ chain });
    return tx;
  },
  send(profile, from, to, sats) {
    const [chain, tx] = send(get().chain, profile, from, to, sats);
    set({ chain });
    return tx;
  },
  mine() {
    set({ chain: mine(get().chain) });
  },
  recordRpcRead(profile, txid) {
    const { chain, rpcReads } = get();
    if (chain.transactions[txid]?.author !== profile || !confirmations(chain, txid) || rpcReads[profile]?.[txid]) return;
    set({ rpcReads: { ...rpcReads, [profile]: { ...rpcReads[profile], [txid]: true } } });
  },
}), {
  name: "lab:bitcoin",
  storage: idbStorage<Saved>(),
  partialize: ({ chain, rpcReads }): Saved => ({ chain, rpcReads }),
}));

export function useBitcoinReady() {
  return useSyncExternalStore(useBitcoin.persist.onFinishHydration, useBitcoin.persist.hasHydrated);
}

/** Find the first qualifying workshop payment by this user, paid from their current wallet. */
export function workshopPayment(chain: Chain, profile: string, address: string) {
  return Object.values(chain.transactions).find((tx) =>
    tx.kind === "payment" && tx.author === profile && tx.outputs[0].address === MERCHANT && tx.outputs[0].sats === LESSON_PAYMENT &&
    tx.inputs.every(({ txid, vout }) => chain.transactions[txid].outputs[vout].address === address),
  );
}
