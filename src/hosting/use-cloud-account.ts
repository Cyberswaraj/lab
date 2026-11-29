import { useEffect, useState } from "react";
import { readAccount, watchHosting, type CloudAccount } from "./state";

/** Host account data is read independently of whichever user owns the active windows. */
export function useCloudAccount(owner: string) {
  const [view, setView] = useState<{ owner: string; account?: CloudAccount; error?: string }>();
  useEffect(() => {
    let version = 0;
    let active = true;
    const reload = () => {
      const request = ++version;
      void readAccount(owner).then((account) => {
        if (active && request === version) setView({ owner, account });
      }, () => {
        if (active && request === version) setView({ owner, error: "Could not open this lab's browser storage." });
      });
    };
    const stop = watchHosting((change) => { if (change.owner === owner && !change.event) reload(); });
    reload();
    return () => { active = false; stop(); };
  }, [owner]);
  return view?.owner === owner ? view : undefined;
}
