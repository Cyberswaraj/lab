import { ext } from "./lib/io";
import { configureVm, readAccount, relayHost } from "../hosting/state";
import type { CommandManifest } from "../os/types";

const help = "Training commands: relay install | relay start | relay status | relay route <hostname> | exit";

const ssh: CommandManifest = {
  name: "ssh",
  summary: "Open a simulated SSH session to your cloud.swaraj VM",
  usage: "ssh lab@<VM IPv4 address>",
  async run(args, io) {
    if (ext(io).isTTY === false) {
      io.error("Simulated SSH needs an interactive Terminal.\n");
      return 1;
    }
    const owner = io.profile.id;
    const vm = (await readAccount(owner))?.vm;
    if (!vm || args.length !== 1 || args[0] !== `lab@${vm.ip}`) {
      io.error("No simulated VM at that address for this profile. Use ssh lab@<VM IPv4 address> from cloud.swaraj. No network connection was attempted.\n");
      return 1;
    }
    await configureVm(owner, (vm) => { vm.connected = true; });
    io.println("Connected to simulated VM. No SSH packets or credentials are used.");
    io.println(help);
    try {
      for (;;) {
        const words = (await io.prompt(`lab@${vm.ip}:~$ `)).trim().split(/\s+/);
        const [command, action, host] = words;
        if (!command) continue;
        if (command === "exit" && words.length === 1) break;
        if (command === "help" && words.length === 1) { io.println(help); continue; }
        if (command !== "relay" || !["install", "start", "status", "route"].includes(action) || words.length !== (action === "route" ? 3 : 2)) {
          io.error(`${help}\n`);
          continue;
        }
        try {
          const message = await configureVm(owner, (current) => {
            if (action === "status") return current.running ? "Relay service is running." : current.installed ? "Relay is installed but stopped." : "Relay is not installed.";
            if (action === "install") {
              current.installed = true;
              return "Installed the simulated Nostr relay (no package download).";
            }
            if (!current.installed) throw new Error("Install the relay first: relay install");
            if (action === "start") {
              current.running = true;
              return "Relay service is running on the VM's internal port 7777 (simulated).";
            }
            if (host !== relayHost(owner)) throw new Error(`Use your assigned relay hostname: ${relayHost(owner)}`);
            if (!current.running) throw new Error("Start the relay first: relay start");
            current.tlsHost = host;
            return `TLS route configured (simulated): ${host}:443 → relay:7777. No certificate was issued.`;
          });
          io.println(message);
        } catch (error) {
          io.error(`${error instanceof Error ? error.message : "Failed to update the simulated VM."}\n`);
        }
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") throw error;
    }
    io.println("Disconnected from simulated VM. You are back in the lab Terminal.");
    return 0;
  },
};

export default ssh;
