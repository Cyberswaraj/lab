import { os } from "../os/api";
import type { CommandIO, CommandManifest, Entry } from "../os/types";
import { bytesToText, errText, ext, printBytes, splitFlags, stdinBytes, styled } from "./lib/io";

/* Basic shell commands: ls cd pwd cat echo mkdir rm cp mv touch clear whoami open date. */

const fs = () => os.fs;
const base = (p: string) => p.split("/").pop() || "/";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const lsDate = (t: number) => {
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2)} ${hh}:${mm}`;
};

function printEntries(io: CommandIO, entries: Entry[], long: boolean) {
  const tty = ext(io).isTTY !== false;
  const user = io.profile.id;
  if (long) {
    const width = Math.max(1, ...entries.map((e) => String(e.kind === "file" ? e.data.length : 4096).length));
    for (const e of entries) {
      const size = String(e.kind === "file" ? e.data.length : 4096).padStart(width);
      io.print(`${e.kind === "dir" ? "drwxr-xr-x" : "-rw-r--r--"} 1 ${user} ${user} ${size} ${lsDate(e.mtime)} `);
      if (e.kind === "dir") styled(io, e.name, "dir");
      else io.print(e.name);
      io.print("\n");
    }
    return;
  }
  if (!tty) {
    for (const e of entries) io.println(e.name);
    return;
  }
  entries.forEach((e, i) => {
    const shown = /\s/.test(e.name) ? `'${e.name}'` : e.name;
    if (e.kind === "dir") styled(io, shown, "dir");
    else io.print(shown);
    io.print(i === entries.length - 1 ? "\n" : "  ");
  });
}

const ls: CommandManifest = {
  name: "ls",
  summary: "list the files in a folder",
  usage: "ls [-l] [-a] [PATH...]",
  run(args, io) {
    const { flags, operands } = splitFlags(args);
    const long = flags.has("-l");
    const all = flags.has("-a");
    const targets = operands.length ? operands : ["."];
    let code = 0;
    const files: Entry[] = [];
    const dirs: Entry[] = [];
    for (const t of targets) {
      const e = fs().stat(fs().resolve(t, io.cwd));
      if (!e) {
        io.error(`ls: cannot access '${t}': No such file or directory`);
        code = 2;
      } else if (e.kind === "dir") dirs.push({ ...e, name: t });
      else files.push({ ...e, name: t });
    }
    if (files.length) printEntries(io, files, long);
    dirs.forEach((d, i) => {
      if (targets.length > 1) io.println(`${files.length || i ? "\n" : ""}${d.name}:`);
      const list = fs()
        .list(d.path)
        .filter((e) => all || !e.name.startsWith("."));
      if (long) io.println(`total ${list.length}`);
      if (list.length) printEntries(io, list, long);
    });
    return code;
  },
};

const cd: CommandManifest = {
  name: "cd",
  summary: "change the current folder",
  usage: "cd [FOLDER]   (cd .. goes up, cd ~ goes home)",
  run(args, io) {
    const target = args[0] ?? "~";
    const p = fs().resolve(target, io.cwd);
    const e = fs().stat(p);
    if (!e) {
      io.error(`cd: ${target}: No such file or directory`);
      return 1;
    }
    if (e.kind !== "dir") {
      io.error(`cd: ${target}: Not a directory`);
      return 1;
    }
    io.setCwd(p);
    return 0;
  },
};

const pwd: CommandManifest = {
  name: "pwd",
  summary: "print the current folder",
  run(_args, io) {
    io.println(io.cwd);
    return 0;
  },
};

const cat: CommandManifest = {
  name: "cat",
  summary: "print the contents of files",
  usage: "cat FILE...",
  run(args, io) {
    if (!args.length) {
      const input = stdinBytes(io);
      if (input) printBytes(io, input);
      return 0;
    }
    let code = 0;
    for (const a of args) {
      if (a === "-") {
        const input = stdinBytes(io);
        if (input) printBytes(io, input);
        continue;
      }
      try {
        printBytes(io, fs().read(fs().resolve(a, io.cwd)));
      } catch (e) {
        io.error(`cat: ${a}: ${errText(e)}`);
        code = 1;
      }
    }
    return code;
  },
};

const echo: CommandManifest = {
  name: "echo",
  summary: "print text (echo hello > file.txt writes it to a file)",
  usage: "echo [-n] [TEXT...]",
  run(args, io) {
    let newline = true;
    let interp = false;
    while (args[0] && /^-[neE]+$/.test(args[0])) {
      if (args[0].includes("n")) newline = false;
      if (args[0].includes("e")) interp = true;
      args = args.slice(1);
    }
    let text = args.join(" ");
    if (interp) text = text.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\\\/g, "\\");
    io.print(text + (newline ? "\n" : ""));
    return 0;
  },
};

const mkdir: CommandManifest = {
  name: "mkdir",
  summary: "make a folder",
  usage: "mkdir [-p] FOLDER...",
  run(args, io) {
    const { flags, operands } = splitFlags(args);
    if (!operands.length) {
      io.error("mkdir: missing operand");
      return 1;
    }
    let code = 0;
    for (const o of operands) {
      const p = fs().resolve(o, io.cwd);
      const parent = p.slice(0, p.lastIndexOf("/")) || "/";
      if (fs().exists(p)) {
        if (flags.has("-p") && fs().stat(p)?.kind === "dir") continue;
        io.error(`mkdir: cannot create directory '${o}': File exists`);
        code = 1;
      } else if (!flags.has("-p") && !fs().exists(parent)) {
        io.error(`mkdir: cannot create directory '${o}': No such file or directory`);
        code = 1;
      } else {
        try {
          fs().mkdir(p);
        } catch (e) {
          io.error(`mkdir: cannot create directory '${o}': ${errText(e)}`);
          code = 1;
        }
      }
    }
    return code;
  },
};

const rm: CommandManifest = {
  name: "rm",
  summary: "delete files (rm -r for folders)",
  usage: "rm [-r] [-f] PATH...",
  run(args, io) {
    const { flags, operands } = splitFlags(args);
    const recursive = flags.has("-r") || flags.has("-R") || flags.has("--recursive");
    const force = flags.has("-f");
    if (!operands.length) {
      io.error("rm: missing operand");
      return 1;
    }
    let code = 0;
    for (const o of operands) {
      const p = fs().resolve(o, io.cwd);
      const e = fs().stat(p);
      if (!e) {
        if (!force) {
          io.error(`rm: cannot remove '${o}': No such file or directory`);
          code = 1;
        }
      } else if (e.kind === "dir" && !recursive) {
        io.error(`rm: cannot remove '${o}': Is a directory`);
        code = 1;
      } else if (p === "/" || p === "/home" || p === fs().home()) {
        io.error(`rm: refusing to remove '${o}'`);
        code = 1;
      } else fs().remove(p);
    }
    return code;
  },
};

function copyOrMove(name: "cp" | "mv", args: string[], io: CommandIO): number {
  const { flags, operands } = splitFlags(args);
  if (operands.length < 2) {
    io.error(`${name}: missing ${operands.length ? "destination file operand after '" + operands[0] + "'" : "file operand"}`);
    return 1;
  }
  const dest = operands.pop()!;
  const destPath = fs().resolve(dest, io.cwd);
  const destIsDir = fs().stat(destPath)?.kind === "dir";
  if (operands.length > 1 && !destIsDir) {
    io.error(`${name}: target '${dest}' is not a directory`);
    return 1;
  }
  let code = 0;
  for (const src of operands) {
    const from = fs().resolve(src, io.cwd);
    const e = fs().stat(from);
    if (!e) {
      io.error(`${name}: cannot stat '${src}': No such file or directory`);
      code = 1;
      continue;
    }
    const to = destIsDir ? `${destPath}/${base(from)}` : destPath;
    if (to === from) {
      io.error(`${name}: '${src}' and '${dest}' are the same file`);
      code = 1;
      continue;
    }
    if (to.startsWith(from + "/")) {
      io.error(`${name}: cannot ${name === "cp" ? "copy" : "move"} a directory, '${src}', into itself`);
      code = 1;
      continue;
    }
    try {
      if (name === "mv") {
        if (fs().exists(to)) {
          if (fs().stat(to)?.kind === "dir") throw new Error("Is a directory");
          fs().remove(to);
        }
        fs().rename(from, to);
      } else if (e.kind === "file") {
        if (fs().stat(to)?.kind === "dir") throw new Error("Is a directory");
        fs().write(to, e.data);
      } else {
        if (!flags.has("-r") && !flags.has("-R")) {
          io.error(`cp: -r not specified; omitting directory '${src}'`);
          code = 1;
          continue;
        }
        fs().mkdir(to);
        const walk = (dir: string, out: string) => {
          for (const c of fs().list(dir)) {
            if (c.kind === "dir") {
              fs().mkdir(`${out}/${c.name}`);
              walk(c.path, `${out}/${c.name}`);
            } else fs().write(`${out}/${c.name}`, c.data);
          }
        };
        walk(from, to);
      }
    } catch (err) {
      io.error(`${name}: cannot ${name === "cp" ? "create" : "move"} '${dest}': ${errText(err)}`);
      code = 1;
    }
  }
  return code;
}

const cp: CommandManifest = {
  name: "cp",
  summary: "copy files (cp -r for folders)",
  usage: "cp [-r] SOURCE... DEST",
  run: (args, io) => copyOrMove("cp", args, io),
};

const mv: CommandManifest = {
  name: "mv",
  summary: "move or rename files",
  usage: "mv SOURCE... DEST",
  run: (args, io) => copyOrMove("mv", args, io),
};

const touch: CommandManifest = {
  name: "touch",
  summary: "make an empty file",
  usage: "touch FILE...",
  run(args, io) {
    if (!args.length) {
      io.error("touch: missing file operand");
      return 1;
    }
    let code = 0;
    for (const a of args) {
      const p = fs().resolve(a, io.cwd);
      const e = fs().stat(p);
      try {
        if (!e) fs().write(p, new Uint8Array());
        else if (e.kind === "file") fs().write(p, e.data);
      } catch (err) {
        io.error(`touch: cannot touch '${a}': ${errText(err)}`);
        code = 1;
      }
    }
    return code;
  },
};

const clear: CommandManifest = {
  name: "clear",
  summary: "clear the screen (or press Ctrl+L)",
  run(_args, io) {
    io.clear();
    return 0;
  },
};

const whoami: CommandManifest = {
  name: "whoami",
  summary: "print your user name",
  run(_args, io) {
    io.println(io.profile.id);
    return 0;
  },
};

const open: CommandManifest = {
  name: "open",
  summary: "open a file or folder in its app (like double-clicking it)",
  usage: "open PATH",
  run(args, io) {
    if (!args.length) {
      io.error("open: missing file operand");
      return 1;
    }
    let code = 0;
    for (const a of args) {
      const p = fs().resolve(a, io.cwd);
      if (!fs().exists(p)) {
        io.error(`open: ${a}: No such file or directory`);
        code = 1;
      } else os.openFile(p);
    }
    return code;
  },
};

const date: CommandManifest = {
  name: "date",
  summary: "print the date and time",
  run(_args, io) {
    const d = new Date();
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()];
    const tz = Intl.DateTimeFormat("en", { timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "";
    io.println(`${day} ${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2)} ${d.toTimeString().slice(0, 8)} ${tz} ${d.getFullYear()}`);
    return 0;
  },
};

const head: CommandManifest = {
  name: "head",
  summary: "print the first lines of a file",
  usage: "head [-n N] [FILE]",
  run(args, io) {
    let n = 10;
    const files: string[] = [];
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "-n") n = Number(args[++i]);
      else if (/^-\d+$/.test(args[i])) n = Number(args[i].slice(1));
      else files.push(args[i]);
    }
    try {
      const data = files.length ? fs().read(fs().resolve(files[0], io.cwd)) : stdinBytes(io) ?? new Uint8Array();
      const lines = bytesToText(data).split("\n");
      io.print(lines.slice(0, n).join("\n") + (lines.length > n ? "\n" : ""));
      return 0;
    } catch (e) {
      io.error(`head: ${files[0]}: ${errText(e)}`);
      return 1;
    }
  },
};

export default [ls, cd, pwd, cat, echo, mkdir, rm, cp, mv, touch, clear, whoami, open, date, head];
