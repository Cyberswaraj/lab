import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "../../os/persist";
import type { ProfileId } from "../../os/types";

/* One demo wallet per local user, keyed by username. Only the words are stored; everything else is derived. */

export interface SavedWallet {
  mnemonic: string;
  fingerprint: string;
  created: number;
  restored: boolean;
}

interface WalletState {
  wallets: Record<ProfileId, SavedWallet>;
  save(user: ProfileId, w: SavedWallet): void;
  forget(user: ProfileId): void;
}

export const useWallet = create<WalletState>()(
  persist(
    (set) => ({
      wallets: {},
      save: (user, w) => set((s) => ({ wallets: { ...s.wallets, [user]: w } })),
      forget: (user) =>
        set((s) => {
          const wallets = { ...s.wallets };
          delete wallets[user];
          return { wallets };
        }),
    }),
    { name: "lab:wallet", storage: idbStorage(), version: 1, partialize: (s) => ({ wallets: s.wallets }) as WalletState },
  ),
);

/** Other users whose wallet has this fingerprint (same words). */
export const sameWalletUsers = (fingerprint: string, except: ProfileId) =>
  Object.entries(useWallet.getState().wallets)
    .filter(([u, w]) => u !== except && w.fingerprint === fingerprint)
    .map(([u]) => u);
