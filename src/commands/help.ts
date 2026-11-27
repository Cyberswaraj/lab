import { os } from "../os/api";
import { commandByName, commands } from "../os/registry";
import type { CommandManifest } from "../os/types";
import { errText, splitFlags, stdinBytes, styled } from "./lib/io";

const help: CommandManifest = {
  name: "help",
  summary: "list the commands, or explain one: help gpg",
  usage: "help [COMMAND]",
  run(args, io) {
    if (args[0]) {
      const c = commandByName(args[0]);
      if (!c) {
        io.error(`help: no help topics match '${args[0]}'`);
        return 1;
      }
      styled(io, c.name, "accent");
      io.println(` - ${c.summary}`);
      if (c.usage) io.println("\n" + c.usage.replace(/^/gm, "  "));
      return 0;
    }
    io.println("Commands you can use here:\n");
    const list = [...commands].sort((a, b) => a.name.localeCompare(b.name));
    const width = Math.max(...list.map((c) => c.name.length)) + 2;
    for (const c of list) {
      styled(io, c.name.padEnd(width), "accent");
      io.println(c.summary);
    }
    io.println("\nType help COMMAND for more about one, e.g. help gpg.");
    io.println("Keys: Tab completes names, ↑ ↓ go through earlier commands, Ctrl+C stops, Ctrl+L clears.");
    return 0;
  },
};

/** hexdump -C / xxd: show the raw bytes of a file. */
function hexLines(data: Uint8Array, style: "hexdump" | "xxd", limit: number): string[] {
  const lines: string[] = [];
  for (let off = 0; off < data.length && lines.length < limit; off += 16) {
    const row = data.slice(off, off + 16);
    const ascii = [...row].map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("");
    if (style === "hexdump") {
      const hex = [...row].map((b) => b.toString(16).padStart(2, "0"));
      const left = hex.slice(0, 8).join(" ").padEnd(23);
      const right = hex.slice(8).join(" ").padEnd(23);
      lines.push(`${off.toString(16).padStart(8, "0")}  ${left}  ${right}  |${ascii}|`);
    } else {
      const pairs: string[] = [];
      for (let i = 0; i < 16; i += 2)
        pairs.push(i < row.length ? [...row.slice(i, i + 2)].map((b) => b.toString(16).padStart(2, "0")).join("") : "");
      lines.push(`${off.toString(16).padStart(8, "0")}: ${pairs.map((p) => p.padEnd(4)).join(" ")}  ${ascii}`);
    }
  }
  return lines;
}

function makeHex(name: "hexdump" | "xxd"): CommandManifest {
  return {
    name,
    summary: name === "xxd" ? "show the raw bytes of a file in hex" : "show the raw bytes of a file (use -C)",
    usage: `${name}${name === "hexdump" ? " -C" : ""} FILE`,
    run(args, io) {
      const { operands } = splitFlags(args);
      let data: Uint8Array;
      const file = operands[0];
      try {
        if (file) data = os.fs.read(os.fs.resolve(file, io.cwd));
        else data = stdinBytes(io) ?? new Uint8Array();
      } catch (e) {
        io.error(`${name}: ${file}: ${errText(e)}`);
        return 1;
      }
      const LIMIT = 256;
      for (const l of hexLines(data, name, LIMIT)) io.println(l);
      const rows = Math.ceil(data.length / 16);
      if (rows > LIMIT) styled(io, `… ${rows - LIMIT} more lines (${data.length} bytes in total)\n`, "muted");
      else if (name === "hexdump") io.println(data.length.toString(16).padStart(8, "0"));
      return 0;
    },
  };
}

export default [help, makeHex("hexdump"), makeHex("xxd")];
