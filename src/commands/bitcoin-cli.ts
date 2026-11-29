import { RPC_METHODS, runRpc } from "../bitcoin/rpc";
import { useBitcoin } from "../bitcoin/store";
import { os } from "../os/api";
import type { CommandManifest } from "../os/types";

const command: CommandManifest = {
  name: "bitcoin-cli",
  summary: "query the local Bitcoin lab node (read-only simulation)",
  usage: RPC_METHODS.map((method) => `bitcoin-cli ${method}`).join("\n"),
  run(args, io) {
    try {
      if (!useBitcoin.persist.hasHydrated()) throw new Error("The lab chain is still loading. Try again in a moment.");
      const state = useBitcoin.getState();
      const value = runRpc(state.chain, args);
      io.println(typeof value === "string" ? value : JSON.stringify(value, null, 2));
      if (args[0] === "getrawtransaction" && os.profile().id === io.profile.id) state.recordRpcRead(io.profile.id, args[1]);
      return 0;
    } catch (e) {
      io.error(`bitcoin-cli: ${e instanceof Error ? e.message : String(e)}`);
      return 1;
    }
  },
};
export default command;
