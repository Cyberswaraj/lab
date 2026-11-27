import type { CommandIO, CommandManifest, OsEvent, Path, Profile, Vfs } from "../../os/types";
import type { ExtIO, OutKind } from "../../commands/lib/io";
import { bytesToText } from "../../commands/lib/io";

/*
 * A tiny POSIX-ish shell: quotes, backslash escapes, `|` pipes, `>`/`>>` redirection, `;` and `&&`, `*`/`?` globs.
 * Pure logic: the Terminal component supplies the host (screen output, prompts) and the dependencies.
 */

export type Token = { t: "word"; v: string; glob: boolean } | { t: "op"; v: "|" | ">" | ">>" | ";" | "&&" };

export function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  let cur = "";
  let has = false; // a word is being built (handles "" as an empty argument)
  let glob = false;
  const push = () => {
    if (has) out.push({ t: "word", v: cur, glob });
    cur = "";
    has = false;
    glob = false;
  };
  while (i < line.length) {
    const c = line[i];
    if (c === " " || c === "\t") {
      push();
      i++;
    } else if (c === "'") {
      const end = line.indexOf("'", i + 1);
      if (end < 0) throw new Error("unexpected end of line: missing closing '");
      cur += line.slice(i + 1, end);
      has = true;
      i = end + 1;
    } else if (c === '"') {
      i++;
      has = true;
      while (i < line.length && line[i] !== '"') {
        if (line[i] === "\\" && i + 1 < line.length && /["\\$`]/.test(line[i + 1])) i++;
        cur += line[i++];
      }
      if (i >= line.length) throw new Error('unexpected end of line: missing closing "');
      i++;
    } else if (c === "\\") {
      if (i + 1 < line.length) cur += line[i + 1];
      has = true;
      i += 2;
    } else if (c === "|" || c === ";") {
      push();
      out.push({ t: "op", v: c });
      i++;
    } else if (c === "&" && line[i + 1] === "&") {
      push();
      out.push({ t: "op", v: "&&" });
      i += 2;
    } else if (c === ">") {
      push();
      if (line[i + 1] === ">") {
        out.push({ t: "op", v: ">>" });
        i += 2;
      } else {
        out.push({ t: "op", v: ">" });
        i++;
      }
    } else if (c === "#" && !has) {
      break; // comment
    } else {
      if (c === "*" || c === "?") glob = true;
      cur += c;
      has = true;
      i++;
    }
  }
  push();
  return out;
}

export interface SimpleCommand {
  argv: { v: string; glob: boolean }[];
  redirect?: { path: string; append: boolean };
}
export interface Pipeline {
  stages: SimpleCommand[];
  /** How this pipeline joins to the previous one. */
  join: ";" | "&&";
}

export function parse(line: string): Pipeline[] {
  const tokens = tokenize(line);
  const pipelines: Pipeline[] = [];
  let pipe: Pipeline = { stages: [], join: ";" };
  let cmd: SimpleCommand = { argv: [] };
  const endCmd = () => {
    if (!cmd.argv.length) {
      if (cmd.redirect) throw new Error("syntax error: missing command before >");
      return false;
    }
    pipe.stages.push(cmd);
    cmd = { argv: [] };
    return true;
  };
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.t === "word") cmd.argv.push({ v: tok.v, glob: tok.glob });
    else if (tok.v === ">" || tok.v === ">>") {
      const next = tokens[++i];
      if (!next || next.t !== "word") throw new Error(`syntax error near unexpected token \`${next?.v ?? "newline"}'`);
      cmd.redirect = { path: next.v, append: tok.v === ">>" };
    } else if (tok.v === "|") {
      if (!endCmd()) throw new Error("syntax error near unexpected token `|'");
    } else {
      if (!endCmd() && !pipe.stages.length) throw new Error(`syntax error near unexpected token \`${tok.v}'`);
      pipelines.push(pipe);
      pipe = { stages: [], join: tok.v };
    }
  }
  endCmd();
  if (pipe.stages.length) pipelines.push(pipe);
  else if (pipe.join === "&&") throw new Error("syntax error: unexpected end of line after &&");
  return pipelines;
}

/** Expand a glob in the last path segment (`*.txt`, `Downloads/*.apk`). No match: keep the word as typed (like bash). */
export function expandGlob(word: string, cwd: Path, fs: Vfs): string[] {
  const slash = word.lastIndexOf("/");
  const dirPart = slash >= 0 ? word.slice(0, slash + 1) : "";
  const pattern = word.slice(slash + 1);
  if (!/[*?]/.test(pattern) || /[*?]/.test(dirPart)) return [word];
  const dir = fs.resolve(dirPart || ".", cwd);
  const re = new RegExp("^" + pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  const hits = fs
    .list(dir)
    .map((e) => e.name)
    .filter((n) => re.test(n) && (pattern.startsWith(".") || !n.startsWith(".")))
    .sort();
  return hits.length ? hits.map((n) => dirPart + n) : [word];
}

/* ------------------------------------------------------------------ */

export interface ShellHost {
  cwd: Path;
  setCwd(path: Path): void;
  profile: Profile;
  write(kind: OutKind, chunk: string | Uint8Array): void;
  prompt(question: string, opts?: { secret?: boolean }): Promise<string>;
  clear(): void;
}

export interface ShellDeps {
  fs: Vfs;
  findCommand(name: string): CommandManifest | undefined;
  emit(event: OsEvent): void;
}

type Chunk = string | Uint8Array;

function concat(chunks: Chunk[]): Uint8Array {
  const enc = new TextEncoder();
  const parts = chunks.map((c) => (typeof c === "string" ? enc.encode(c) : c));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Run one input line. Returns the exit code of the last command. */
export async function runLine(line: string, host: ShellHost, deps: ShellDeps): Promise<number> {
  let pipelines: Pipeline[];
  try {
    pipelines = parse(line);
  } catch (e) {
    host.write("err", `lsh: ${(e as Error).message}\n`);
    return 2;
  }
  let code = 0;
  for (const pipe of pipelines) {
    if (pipe.join === "&&" && code !== 0) continue;
    code = await runPipeline(pipe, line, host, deps);
  }
  return code;
}

async function runPipeline(pipe: Pipeline, line: string, host: ShellHost, deps: ShellDeps): Promise<number> {
  let stdin: Uint8Array | undefined;
  let code = 0;
  for (let i = 0; i < pipe.stages.length; i++) {
    const stage = pipe.stages[i];
    const last = i === pipe.stages.length - 1;
    const argv = stage.argv.flatMap((a) => (a.glob ? expandGlob(a.v, host.cwd, deps.fs) : [a.v]));
    const [name, ...args] = argv;
    const captured: Chunk[] = [];
    const toScreen = last && !stage.redirect;
    const out = (chunk: Chunk, kind: OutKind = "out") => {
      captured.push(chunk);
      if (toScreen) host.write(kind, chunk);
    };
    const io: ExtIO = {
      cwd: host.cwd,
      setCwd: (p) => {
        host.setCwd(p);
        io.cwd = p;
      },
      profile: host.profile,
      stdin: stdin ? bytesToText(stdin) : undefined,
      stdinBytes: stdin,
      isTTY: toScreen,
      print: (t) => out(t),
      println: (t = "") => out(t + "\n"),
      printBytes: (b) => out(b),
      styled: (t, kind) => out(t, kind),
      error: (t) => host.write("err", t.endsWith("\n") ? t : t + "\n"),
      info: (t) => host.write("info", t.endsWith("\n") ? t : t + "\n"),
      prompt: (q, o) => host.prompt(q, o),
      clear: () => host.clear(),
    };
    const cmd = deps.findCommand(name);
    if (!cmd) {
      host.write("err", `${name}: command not found\n`);
      if (name && /^[A-Z]/.test(name) && deps.findCommand(name.toLowerCase()))
        host.write("info", `Commands are lower case: try ${name.toLowerCase()}\n`);
      code = 127;
    } else {
      try {
        code = await cmd.run(args, io as CommandIO);
      } catch (e) {
        if ((e as Error)?.name === "AbortError") {
          code = 130;
        } else {
          host.write("err", `${name}: ${(e as Error)?.message ?? e}\n`);
          code = 1;
        }
      }
    }
    const bytes = concat(captured);
    if (stage.redirect) {
      try {
        const target = deps.fs.resolve(stage.redirect.path, host.cwd);
        const prev = stage.redirect.append && deps.fs.exists(target) ? deps.fs.read(target) : new Uint8Array();
        deps.fs.write(target, concat([prev, bytes]));
      } catch (e) {
        host.write("err", `lsh: ${stage.redirect.path}: ${(e as Error).message.replace(/^.*: /, "")}\n`);
        code = 1;
      }
    }
    deps.emit({
      type: "terminal:command",
      line,
      cmd: name,
      args,
      exitCode: code,
      output: bytesToText(bytes),
    });
    stdin = bytes;
  }
  return code;
}

/* ------------------------------------------------------------------ */
/* Tab completion                                                      */
/* ------------------------------------------------------------------ */

/** Complete the word under the cursor (at the end of `input`). Returns the new input and the candidates. */
export function complete(
  input: string,
  cwd: Path,
  fs: Vfs,
  commandNames: string[],
): { input: string; candidates: string[] } {
  const m = /(^|[\s|;>&])([^\s|;>&]*)$/.exec(input)!;
  const word = m[2];
  const before = input.slice(0, input.length - word.length);
  const isCommand = /(^|[|;&])\s*$/.test(before);
  let candidates: string[];
  let prefixDir = "";
  if (isCommand && !word.includes("/")) {
    candidates = commandNames.filter((n) => n.startsWith(word)).map((n) => n + " ");
  } else {
    const slash = word.lastIndexOf("/");
    prefixDir = slash >= 0 ? word.slice(0, slash + 1) : "";
    const stem = word.slice(slash + 1);
    let dir: Path;
    try {
      dir = fs.resolve(prefixDir || ".", cwd);
    } catch {
      return { input, candidates: [] };
    }
    const entry = fs.stat(dir);
    if (!entry || entry.kind !== "dir") return { input, candidates: [] };
    candidates = fs
      .list(dir)
      .filter((e) => e.name.startsWith(stem) && (stem.startsWith(".") || !e.name.startsWith(".")))
      .map((e) => (e.kind === "dir" ? e.name + "/" : e.name + " "));
  }
  if (!candidates.length) return { input, candidates };
  // Candidates end in "/" (dir) or " " (file, command): escape only the name part.
  const quote = (c: string) => {
    const tail = c.endsWith(" ") ? " " : "";
    return c.slice(0, c.length - tail.length).replace(/([\s'"\\|;&>()*?])/g, "\\$1") + tail;
  };
  if (candidates.length === 1) return { input: before + prefixDir + quote(candidates[0]), candidates };
  let lcp = candidates[0].trimEnd();
  for (const c of candidates) while (!c.startsWith(lcp)) lcp = lcp.slice(0, -1);
  const stemLen = word.length - prefixDir.length;
  const grown = lcp.length > stemLen ? before + prefixDir + quote(lcp) : input;
  return { input: grown, candidates: candidates.map((c) => c.trimEnd()) };
}
