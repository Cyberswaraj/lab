import { useEffect, useMemo } from "react";
import { useWallet } from "../../apps/wallet/store";
import { confirmations, fundingFor, labAddress } from "../../bitcoin/chain";
import { useBitcoin, useBitcoinReady, workshopPayment } from "../../bitcoin/store";
import { deriveWallet } from "../../crypto/wallet";
import { useProfile } from "../../os/api";
import { useLessons } from "../../os/lessons";

export function useExercise() {
  const { id } = useProfile();
  const mnemonic = useWallet((s) => s.wallets[id]?.mnemonic);
  const address = useMemo(() => mnemonic ? labAddress(deriveWallet(mnemonic, 1).addresses[0].publicKeyHex) : "", [mnemonic]);
  const chain = useBitcoin((s) => s.chain);
  const rpcReads = useBitcoin((s) => s.rpcReads[id]);
  const ready = useBitcoinReady();
  const funding = ready && address ? fundingFor(chain, address) : undefined;
  const payment = ready && address ? workshopPayment(chain, id, address) : undefined;
  return {
    funded: !!funding && confirmations(chain, funding.id) > 0,
    payment,
    mined: !!payment && confirmations(chain, payment.id) > 0,
    queried: !!payment && !!rpcReads?.[payment.id],
  };
}

/** Re-evaluate ledger-backed evidence when the step opens, including work already done in Free Play. */
export function useCredit(key: string, eligible: boolean) {
  const checked = useLessons((s) => s.doneTasks[key]);
  const markTask = useLessons((s) => s.markTask);
  useEffect(() => {
    if (eligible && !checked) markTask(key);
  }, [key, eligible, checked, markTask]);
}
