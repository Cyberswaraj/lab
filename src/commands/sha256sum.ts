import { sha1 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { os } from "../os/api";
import type { CommandIO, CommandManifest } from "../os/types";
import { bytesToText, errText, info, stdinBytes, styled } from "./lib/io";

/*
 * sha256sum / sha1sum, GNU coreutils compatible: "<hex>  <name>" lines, `-c` to check a sums file
 * (with --ignore-missing, --quiet, --status), "-" or no file reads stdin.
 */

type Algo = { name: "sha256" | "sha1"; hex: number; fn: (d: Uint8Array) => Uint8Array };

function readInput(name: string, io: CommandIO): Uint8Array {
  if (name === "-") return stdinBytes(io) ?? new Uint8Array();
  const p = os.fs.resolve(name, io.cwd);
  return os.fs.read(p);
}

function digest(algo: Algo, name: string, io: CommandIO): string {
  const data = readInput(name, io);
  const hex = bytesToHex(algo.fn(data));
  os.emit({
    type: "hash:computed",
    algorithm: algo.name,
    input: name === "-" ? "-" : os.fs.resolve(name, io.cwd),
    digest: hex,
    via: "terminal",
  });
  return hex;
}

function check(algo: Algo, cmd: string, files: string[], flags: Set<string>, io: CommandIO): number {
  const ignoreMissing = flags.has("--ignore-missing");
  const quiet = flags.has("--quiet");
  const status = flags.has("--status");
  const lineRe = new RegExp(`^\\\\?([0-9a-fA-F]{${algo.hex}}) [ *](.+)$`);
  const bsdRe = new RegExp(`^${algo.name.toUpperCase()} \\((.+)\\) = ([0-9a-fA-F]{${algo.hex}})$`);
  let failed = 0;
  let unreadable = 0;
  let improper = 0;
  let checked = 0;
  for (const file of files.length ? files : ["-"]) {
    let text: string;
    try {
      text = bytesToText(readInput(file, io));
    } catch (e) {
      io.error(`${cmd}: ${file}: ${errText(e)}`);
      return 1;
    }
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trimEnd();
      if (!line) continue;
      let expected: string, name: string;
      const m = lineRe.exec(line);
      const b = bsdRe.exec(line);
      if (m) [expected, name] = [m[1], m[2]];
      else if (b) [name, expected] = [b[1], b[2]];
      else {
        improper++;
        continue;
      }
      let actual: string;
      try {
        actual = digest(algo, name, io);
      } catch (e) {
        if (ignoreMissing && /No such file/.test(String(e))) continue;
        unreadable++;
        if (!status) {
          io.error(`${cmd}: ${name}: ${errText(e)}`);
          styled(io, `${name}: FAILED open or read\n`, "bad");
        }
        continue;
      }
      checked++;
      const ok = actual.toLowerCase() === expected.toLowerCase();
      if (!ok) failed++;
      if (status) continue;
      if (ok && !quiet) styled(io, `${name}: OK\n`, "ok");
      if (!ok) styled(io, `${name}: FAILED\n`, "bad");
    }
  }
  if (!status) {
    if (improper)
      io.error(`${cmd}: WARNING: ${improper} line${improper > 1 ? "s are" : " is"} improperly formatted`);
    if (unreadable)
      io.error(`${cmd}: WARNING: ${unreadable} listed file${unreadable > 1 ? "s" : ""} could not be read`);
    if (failed)
      io.error(`${cmd}: WARNING: ${failed} computed checksum${failed > 1 ? "s" : ""} did NOT match`);
    if (!checked && !failed && !unreadable) {
      if (ignoreMissing) io.error(`${cmd}: ${files[0] ?? "-"}: no file was verified`);
      else if (improper) io.error(`${cmd}: ${files[0] ?? "-"}: no properly formatted checksum lines found`);
    }
  }
  return failed || unreadable || !checked ? 1 : 0;
}

function makeSum(cmd: string, algo: Algo): CommandManifest {
  const usage = `${cmd} FILE...      print the hash of each file\n${cmd} -c SUMSFILE  check files against a list of hashes  (--ignore-missing skips files you don't have)`;
  return {
    name: cmd,
    summary: `print or check ${algo.name.toUpperCase()} fingerprints (hashes) of files`,
    usage,
    run(args, io) {
      const flags = new Set<string>();
      const files: string[] = [];
      for (const a of args) {
        if (a === "-c" || a === "--check") flags.add("-c");
        else if (a.startsWith("--")) flags.add(a);
        else if (a.startsWith("-") && a !== "-") {
          for (const c of a.slice(1)) flags.add("-" + c);
        } else files.push(a);
      }
      const unknown = [...flags].filter(
        (f) => !["-c", "-b", "-t", "--ignore-missing", "--quiet", "--status", "--strict", "--warn", "-w", "--help"].includes(f),
      );
      if (flags.has("--help")) {
        io.println(`Usage: ${usage}`);
        return 0;
      }
      if (unknown.length) {
        io.error(`${cmd}: invalid option -- '${unknown[0].replace(/^-+/, "")}'`);
        info(io, `Try '${cmd} FILE' or '${cmd} -c SUMSFILE'.`);
        return 1;
      }
      if (flags.has("-c")) return check(algo, cmd, files, flags, io);
      let code = 0;
      for (const f of files.length ? files : ["-"]) {
        try {
          if (f !== "-" && os.fs.stat(os.fs.resolve(f, io.cwd))?.kind === "dir") throw new Error("Is a directory");
          const hex = digest(algo, f, io);
          io.print(`${hex}  ${f}\n`);
        } catch (e) {
          io.error(`${cmd}: ${f}: ${errText(e)}`);
          code = 1;
        }
      }
      return code;
    },
  };
}

export default [
  makeSum("sha256sum", { name: "sha256", hex: 64, fn: sha256 }),
  makeSum("sha1sum", { name: "sha1", hex: 40, fn: sha1 }),
];
