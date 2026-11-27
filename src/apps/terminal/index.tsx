import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { bytesToText, tildify, type OutKind } from "../../commands/lib/io";
import { os, useProfile } from "../../os/api";
import { commandByName, commands } from "../../os/registry";
import type { AppManifest, AppProps } from "../../os/types";
import { complete, runLine, type ShellHost } from "./shell";
import "./terminal.css";

/*
 * Terminal. Args: { cwd?: string, input?: string } (start folder, text pre-typed at the prompt).
 * The shell logic lives in ./shell.ts; this file is the screen, the prompt and the keyboard.
 */

type SegKind = OutKind | "hint" | "ps-user" | "ps-path" | "ps-dollar" | "cmd" | "plain";
interface Seg {
  kind: SegKind;
  text: string;
}
interface Ask {
  question: string;
  secret: boolean;
  resolve(v: string): void;
  reject(e: Error): void;
}

const HOST = "swaraj-lab";
const MAX_SEGS = 3000;
/** Command history per user, kept while the page is open. */
const histories = new Map<string, string[]>();

const BANNER: Seg[] = [
  { kind: "accent", text: "Swaraj Lab terminal" },
  { kind: "muted", text: " · a small Linux-style shell running in your browser\n" },
  { kind: "muted", text: "Type " },
  { kind: "plain", text: "help" },
  { kind: "muted", text: " to see the commands. Tab completes names, ↑ ↓ bring back earlier commands.\n\n" },
];

/** Colour gpg's status lines: hints, good and bad results. */
function classifyInfo(line: string): SegKind {
  if (line.startsWith("hint: ")) return "hint";
  if (/Good signature|: OK$/.test(line)) return "ok";
  if (/BAD signature|failed|Can't check|No public key|No secret key|WARNING/.test(line)) return "bad";
  return "info";
}

function Terminal({ args, setTitle }: AppProps) {
  const profile = useProfile();
  const home = os.fs.home(profile.id);
  const startCwd = typeof args.cwd === "string" && os.fs.stat(os.fs.resolve(args.cwd, home))?.kind === "dir" ? os.fs.resolve(args.cwd, home) : home;
  const [cwd, setCwdState] = useState(startCwd);
  const cwdRef = useRef(cwd);
  const [segs, setSegs] = useState<Seg[]>(BANNER);
  const [input, setInput] = useState(typeof args.input === "string" ? args.input : "");
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [answer, setAnswer] = useState("");
  const histPos = useRef<number | null>(null);
  const draft = useRef("");
  const screenRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const history = () => {
    if (!histories.has(profile.id)) histories.set(profile.id, []);
    return histories.get(profile.id)!;
  };

  // setTitle is a new function on every render: keep it in a ref so the effect runs only when the title changes.
  const setTitleRef = useRef(setTitle);
  setTitleRef.current = setTitle;
  useEffect(() => setTitleRef.current(`${profile.id}@${HOST}: ${tildify(cwd, home)}`), [cwd, home, profile.id]);
  useEffect(() => {
    if (typeof args.input === "string") setInput(args.input);
  }, [args.input]);

  const append = useCallback((add: Seg[]) => {
    setSegs((prev) => {
      const out = prev.slice();
      for (const s of add) {
        if (!s.text) continue;
        const last = out[out.length - 1];
        if (last && last.kind === s.kind) out[out.length - 1] = { kind: s.kind, text: last.text + s.text };
        else out.push(s);
      }
      return out.length > MAX_SEGS ? out.slice(out.length - MAX_SEGS) : out;
    });
  }, []);

  const write = useCallback(
    (kind: OutKind, chunk: string | Uint8Array) => {
      const text = typeof chunk === "string" ? chunk : bytesToText(chunk);
      if (kind === "info") append(text.split(/(?<=\n)/).map((line) => ({ kind: classifyInfo(line), text: line })));
      else append([{ kind, text }]);
    },
    [append],
  );

  const setCwd = useCallback((p: string) => {
    cwdRef.current = p;
    setCwdState(p);
  }, []);

  const promptSegs = (dir: string): Seg[] => [
    { kind: "ps-user", text: `${profile.id}@${HOST}` },
    { kind: "plain", text: ":" },
    { kind: "ps-path", text: tildify(dir, home) },
    { kind: "ps-dollar", text: "$ " },
  ];

  /** Make sure the next thing starts on a new line (like zsh does after output without a final newline). */
  const newlineIfNeeded = () =>
    setSegs((prev) => {
      const last = prev[prev.length - 1];
      return last && !last.text.endsWith("\n") ? [...prev, { kind: "plain", text: "\n" }] : prev;
    });

  // Scroll to the bottom and keep the prompt focused.
  useLayoutEffect(() => {
    const el = screenRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [segs, ask, busy]);
  useEffect(() => {
    if (!busy || ask) inputRef.current?.focus();
  }, [busy, ask]);

  const run = async (line: string) => {
    append([...promptSegs(cwdRef.current), { kind: "cmd", text: line + "\n" }]);
    setInput("");
    histPos.current = null;
    const trimmed = line.trim();
    if (!trimmed) return;
    const h = history();
    if (h[h.length - 1] !== line) h.push(line);
    setBusy(true);
    const host: ShellHost = {
      get cwd() {
        return cwdRef.current;
      },
      setCwd,
      profile: os.profile(),
      write,
      clear: () => setSegs([]),
      prompt: (question, opts) =>
        new Promise<string>((resolve, reject) => {
          newlineIfNeeded();
          const nl = question.lastIndexOf("\n");
          if (nl >= 0) append([{ kind: "info", text: question.slice(0, nl + 1) }]);
          setAnswer("");
          setAsk({ question: question.slice(nl + 1), secret: !!opts?.secret, resolve, reject });
        }),
    };
    try {
      await runLine(line, host, { fs: os.fs, findCommand: commandByName, emit: os.emit });
    } catch (e) {
      write("err", `${(e as Error).message}\n`);
    }
    setAsk(null);
    newlineIfNeeded();
    setBusy(false);
  };

  const finishAsk = (value: string, cancelled = false) => {
    if (!ask) return;
    append([
      { kind: "info", text: ask.question },
      { kind: "cmd", text: cancelled ? "^C\n" : ask.secret ? "\n" : value + "\n" },
    ]);
    const a = ask;
    setAsk(null);
    setAnswer("");
    if (cancelled) {
      const err = new Error("cancelled");
      err.name = "AbortError";
      a.reject(err);
    } else a.resolve(value);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && e.key.toLowerCase() === "c" && !window.getSelection()?.toString()) {
      e.preventDefault();
      if (ask) finishAsk(answer, true);
      else if (!busy) {
        append([...promptSegs(cwdRef.current), { kind: "cmd", text: input + "^C\n" }]);
        setInput("");
      }
      return;
    }
    if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      setSegs([]);
      return;
    }
    if (ask) {
      if (e.key === "Enter") {
        e.preventDefault();
        finishAsk(answer);
      }
      return;
    }
    if (busy) return;
    if (e.key === "Enter") {
      e.preventDefault();
      void run(input);
    } else if (e.key === "Tab") {
      e.preventDefault();
      const r = complete(input, cwdRef.current, os.fs, commands.map((c) => c.name));
      if (r.input !== input) setInput(r.input);
      else if (r.candidates.length > 1)
        append([...promptSegs(cwdRef.current), { kind: "cmd", text: input + "\n" }, { kind: "muted", text: r.candidates.join("   ") + "\n" }]);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const h = history();
      if (!h.length) return;
      if (histPos.current === null) {
        if (e.key === "ArrowDown") return;
        draft.current = input;
        histPos.current = h.length;
      }
      const next = histPos.current + (e.key === "ArrowUp" ? -1 : 1);
      if (next < 0) return;
      if (next >= h.length) {
        histPos.current = null;
        setInput(draft.current);
      } else {
        histPos.current = next;
        setInput(h[next]);
      }
    }
  };

  const focus = () => {
    if (!window.getSelection()?.toString()) inputRef.current?.focus();
  };

  return (
    <div className="terminal" onMouseUp={focus}>
      <div className="terminal-screen" ref={screenRef}>
        <pre className="terminal-out">
          {segs.map((s, i) => (
            <span key={i} className={`terminal-k-${s.kind}`}>
              {s.text}
            </span>
          ))}
        </pre>
        {(ask || !busy) && (
          <div className="terminal-line">
            {ask ? (
              <span className="terminal-k-info">{ask.question}</span>
            ) : (
              promptSegs(cwd).map((s, i) => (
                <span key={i} className={`terminal-k-${s.kind}`}>
                  {s.text}
                </span>
              ))
            )}
            <input
              ref={inputRef}
              className={`terminal-input${ask?.secret ? " is-secret" : ""}`}
              value={ask ? answer : input}
              onChange={(e) => (ask ? setAnswer(e.target.value) : setInput(e.target.value))}
              onKeyDown={onKey}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              aria-label={ask ? ask.question : "Command"}
            />
            {ask?.secret && <span className="terminal-secret-note">typing is hidden{answer ? ` · ${answer.length} typed` : ""}</span>}
          </div>
        )}
        {busy && !ask && <div className="terminal-busy" aria-label="Running" />}
      </div>
    </div>
  );
}

const manifest: AppManifest = {
  id: "terminal",
  name: "Terminal",
  icon: (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
      <path d="M7 9.5l3 2.5-3 2.5M12.5 15h4.5" />
    </svg>
  ),
  component: Terminal,
  defaultSize: { width: 820, height: 520 },
  order: 50,
};

export default manifest;
