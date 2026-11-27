import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  H0,
  REG_NAMES,
  bin32,
  hex32,
  sha256Hex,
  sha256Trace,
  type BlockTrace,
  type Sha256Trace,
} from "../../crypto/sha256-trace";
import { toyHashTrace } from "../../crypto/toyhash";
import { Btn, HashText, Icon, recordHash, showChar, useInterval } from "./common";

type Frame =
  | { kind: "input" }
  | { kind: "pad" }
  | { kind: "load"; block: number }
  | { kind: "sched"; block: number; t: number }
  | { kind: "round"; block: number; t: number }
  | { kind: "add"; block: number }
  | { kind: "done" };

const MAX_BLOCKS = 4;
export const SHA_VIS_VIA = "hashlab:sha256-visualiser";

function buildFrames(trace: Sha256Trace): Frame[] {
  const f: Frame[] = [{ kind: "input" }, { kind: "pad" }];
  trace.blocks.forEach((_, block) => {
    f.push({ kind: "load", block });
    for (let t = 16; t < 64; t++) f.push({ kind: "sched", block, t });
    for (let t = 0; t < 64; t++) f.push({ kind: "round", block, t });
    f.push({ kind: "add", block });
  });
  f.push({ kind: "done" });
  return f;
}

const SPEEDS = [
  { label: "Slow", ms: 900 },
  { label: "Normal", ms: 280 },
  { label: "Fast", ms: 70 },
  { label: "Turbo", ms: 16 },
];

const PHASE_LABEL: Record<Frame["kind"], string> = {
  input: "Input",
  pad: "Padding",
  load: "Message schedule",
  sched: "Message schedule",
  round: "Compression rounds",
  add: "Add up",
  done: "Done",
};

/** The full SHA-256 walkthrough: padding, blocks, message schedule, 64 rounds, digest. */
export function Sha256Visualizer({ initial = "abc", via = SHA_VIS_VIA }: { initial?: string; via?: string }) {
  const [input, setInput] = useState(initial);
  useEffect(() => setInput(initial), [initial]);
  const trace = useMemo(() => sha256Trace(input), [input]);
  const tooBig = trace.blocks.length > MAX_BLOCKS;
  const frames = useMemo(() => (tooBig ? [] : buildFrames(trace)), [trace, tooBig]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const last = frames.length - 1;
  const frame: Frame = frames[Math.min(idx, last)] ?? { kind: "input" };

  useEffect(() => {
    setIdx(0);
    setPlaying(false);
  }, [input]);

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(last, i));
    if (next === last && idx < last) recordHash("sha256", input, trace.hex, via);
    setIdx(next);
    if (next >= last) setPlaying(false);
  };
  useInterval(playing, SPEEDS[speed].ms, () => goTo(idx + 1));

  const block = "block" in frame ? trace.blocks[frame.block] : undefined;
  const nBlocks = trace.blocks.length;

  return (
    <div className="hashlab-sha">
      <div className="hashlab-sha-top">
        <input
          className="hashlab-input"
          value={input}
          maxLength={200}
          spellCheck={false}
          placeholder="Type a message"
          aria-label="Message to hash"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !tooBig && setPlaying(true)}
        />
        <div className="hashlab-controls">
          <Btn primary onClick={() => (idx >= last ? (setIdx(0), setPlaying(true)) : setPlaying(!playing))} disabled={tooBig}>
            {playing ? Icon.pause : Icon.play} {playing ? "Pause" : idx >= last ? "Replay" : "Play"}
          </Btn>
          <Btn onClick={() => (setPlaying(false), goTo(idx - 1))} disabled={idx === 0} title="Step back">
            {Icon.back}
          </Btn>
          <Btn onClick={() => (setPlaying(false), goTo(idx + 1))} disabled={idx >= last || tooBig} title="One step">
            {Icon.step}
          </Btn>
          <Btn onClick={() => goTo(last)} disabled={idx >= last || tooBig} title="Fast-forward to the end">
            {Icon.end}
          </Btn>
          <Btn onClick={() => (setPlaying(false), setIdx(0))} disabled={idx === 0} title="Back to the start">
            {Icon.reset}
          </Btn>
          <select
            className="hashlab-select"
            value={speed}
            aria-label="Speed"
            onChange={(e) => setSpeed(Number(e.target.value))}
          >
            {SPEEDS.map((s, i) => (
              <option key={s.label} value={i}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tooBig ? (
        <p className="hashlab-sha-warn">
          That message needs {nBlocks} blocks. The visualiser shows up to {MAX_BLOCKS}; use a shorter message.
        </p>
      ) : (
        <>
          <Timeline frames={frames} idx={idx} onJump={(i) => (setPlaying(false), goTo(i))} nBlocks={nBlocks} />
          <div className="hashlab-sha-stage" key={frame.kind === "round" || frame.kind === "sched" ? "live" : idx}>
            {frame.kind === "input" && <InputPanel trace={trace} />}
            {frame.kind === "pad" && <PadPanel trace={trace} />}
            {(frame.kind === "load" || frame.kind === "sched") && block && (
              <SchedulePanel block={block} t={frame.kind === "load" ? 15 : frame.t} nBlocks={nBlocks} />
            )}
            {frame.kind === "round" && block && <RoundPanel block={block} t={frame.t} nBlocks={nBlocks} />}
            {frame.kind === "add" && block && <AddPanel block={block} nBlocks={nBlocks} />}
            {frame.kind === "done" && <DonePanel trace={trace} input={input} steps={frames.length} />}
          </div>
          <DigestStrip trace={trace} frame={frame} />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Timeline({
  frames,
  idx,
  onJump,
  nBlocks,
}: {
  frames: Frame[];
  idx: number;
  onJump(i: number): void;
  nBlocks: number;
}) {
  // Group consecutive frames of the same phase (and block) into segments.
  const segs: { kind: Frame["kind"]; start: number; len: number; block?: number }[] = [];
  frames.forEach((f, i) => {
    const kind = f.kind === "load" ? "sched" : f.kind;
    const block = "block" in f ? f.block : undefined;
    const prev = segs[segs.length - 1];
    if (prev && prev.kind === kind && prev.block === block) prev.len++;
    else segs.push({ kind, start: i, len: 1, block });
  });
  const cur = frames[idx];
  return (
    <div className="hashlab-timeline">
      <div className="hashlab-timeline-bar" role="group" aria-label="Steps">
        {segs.map((s) => {
          const done = Math.max(0, Math.min(s.len, idx - s.start + 1));
          return (
            <button
              key={s.start}
              type="button"
              className={`hashlab-seg is-${s.kind}`}
              style={{ flexGrow: Math.max(s.len, 3) }}
              title={`${PHASE_LABEL[s.kind]}${s.block !== undefined && nBlocks > 1 ? `, block ${s.block + 1}` : ""}`}
              onClick={() => onJump(s.start)}
            >
              <span className="hashlab-seg-fill" style={{ width: `${(done / s.len) * 100}%` }} />
            </button>
          );
        })}
      </div>
      <div className="hashlab-timeline-meta">
        <span className="hashlab-phase">
          {PHASE_LABEL[cur.kind]}
          {"block" in cur && nBlocks > 1 ? ` · block ${cur.block + 1} of ${nBlocks}` : ""}
          {cur.kind === "round" ? ` · round ${cur.t + 1} of 64` : ""}
          {cur.kind === "sched" ? ` · word W${cur.t}` : ""}
        </span>
        <span className="hashlab-stepcount">
          step {idx + 1} of {frames.length}
        </span>
      </div>
    </div>
  );
}

function Explain({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="hashlab-explain">
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function InputPanel({ trace }: { trace: Sha256Trace }) {
  const chars = useMemo(() => {
    const out: { c: string; bytes: number[] }[] = [];
    const enc = new TextEncoder();
    for (const c of new TextDecoder().decode(trace.input)) out.push({ c, bytes: [...enc.encode(c)] });
    return out;
  }, [trace]);
  const shown = chars.slice(0, 24);
  return (
    <>
      <Explain title="1. Turn the text into bits">
        A computer stores every character as a number, and every number as bits (0s and 1s). Your message is{" "}
        {trace.input.length} bytes, which is <strong>{trace.bitLength} bits</strong>. SHA-256 only ever sees these bits.
      </Explain>
      <div className="hashlab-bytes">
        {shown.map((ch, i) => (
          <div key={i} className="hashlab-byte">
            <span className="hashlab-byte-char">{showChar(ch.c)}</span>
            {ch.bytes.map((b, j) => (
              <span key={j} className="hashlab-byte-detail">
                <span className="hashlab-byte-hex">{b.toString(16).padStart(2, "0")}</span>
                <span className="hashlab-byte-bits">{b.toString(2).padStart(8, "0")}</span>
              </span>
            ))}
          </div>
        ))}
        {chars.length > shown.length && <span className="hashlab-muted">… and {chars.length - shown.length} more</span>}
        {!chars.length && <span className="hashlab-muted">The empty message: zero bits. It still has a hash.</span>}
      </div>
    </>
  );
}

function PadPanel({ trace }: { trace: Sha256Trace }) {
  const msgBits = trace.bitLength;
  const total = trace.padded.length * 8;
  const zeroBits = total - msgBits - 1 - 64;
  return (
    <>
      <Explain title="2. Pad it to whole 512-bit blocks">
        SHA-256 eats its input in blocks of exactly 512 bits. After your {msgBits} bits it adds a single{" "}
        <b className="hashlab-k-sep">1</b>, then <b className="hashlab-k-zero">{zeroBits} zeros</b>, then{" "}
        <b className="hashlab-k-len">the length ({msgBits})</b> written in the last 64 bits. That gives{" "}
        {trace.blocks.length === 1 ? "one block" : `${trace.blocks.length} blocks`}.
      </Explain>
      <div className="hashlab-padblocks">
        {trace.blocks.map((b) => (
          <div key={b.index} className="hashlab-padblock">
            {trace.blocks.length > 1 && <span className="hashlab-label">Block {b.index + 1}</span>}
            <div className="hashlab-padgrid">
              {Array.from({ length: 512 }, (_, i) => {
                const g = b.index * 512 + i;
                const bit = (trace.padded[g >> 3] >> (7 - (g & 7))) & 1;
                const cls =
                  g < msgBits ? "msg" : g === msgBits ? "sep" : g >= total - 64 ? "len" : "zero";
                return <span key={i} className={`hashlab-pbit is-${cls}${bit ? " is-1" : ""}`} />;
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="hashlab-legend">
        <i className="hashlab-pbit is-msg is-1" /> your message <i className="hashlab-pbit is-sep is-1" /> the 1
        <i className="hashlab-pbit is-zero" /> zeros <i className="hashlab-pbit is-len is-1" /> length
        <span className="hashlab-muted"> · bright square = 1, dim = 0</span>
      </div>
    </>
  );
}

function SchedulePanel({ block, t, nBlocks }: { block: BlockTrace; t: number; nBlocks: number }) {
  const step = block.schedule[t];
  const inputs = t >= 16 ? { [t - 2]: "t−2", [t - 7]: "t−7", [t - 15]: "t−15", [t - 16]: "t−16" } : {};
  return (
    <>
      <Explain title={`3. Stretch the block into 64 words${nBlocks > 1 ? ` (block ${block.index + 1})` : ""}`}>
        The 512-bit block is cut into 16 words of 32 bits (W0 to W15). Then 48 more words are made, each one by
        mixing four earlier words: rotating their bits, XOR-ing and adding. This is the <em>message schedule</em>.
      </Explain>
      <div className="hashlab-sched">
        {block.schedule.map((s) => {
          const role = inputs[s.t];
          const state = s.t > t ? "is-pending" : s.t === t && t >= 16 ? "is-current" : s.t < 16 ? "is-block" : "is-made";
          return (
            <div key={s.t} className={`hashlab-word ${state}${role ? " is-input" : ""}`}>
              <span className="hashlab-word-name">
                W{s.t}
                {role && <em>{role}</em>}
              </span>
              <span className="hashlab-word-hex">{s.t > t ? "········" : hex32(s.w)}</span>
            </div>
          );
        })}
      </div>
      {t >= 16 ? (
        <div className="hashlab-formula">
          <div>
            W{t} = σ1(W{t - 2}) + W{t - 7} + σ0(W{t - 15}) + W{t - 16}
          </div>
          <div className="hashlab-formula-vals">
            = {hex32(step.s1!)} + {hex32(block.schedule[t - 7].w)} + {hex32(step.s0!)} +{" "}
            {hex32(block.schedule[t - 16].w)} = <b>{hex32(step.w)}</b>
          </div>
          <div className="hashlab-muted">σ0, σ1: rotate the word’s bits three different ways and XOR the results.</div>
        </div>
      ) : (
        <div className="hashlab-formula">
          <div>W0 … W15 are simply the block, 32 bits at a time.</div>
        </div>
      )}
    </>
  );
}

const cellBg = (v: number) => {
  const hue = Math.round(((v >>> 24) / 255) * 100);
  const light = 30 + Math.round((((v >>> 16) & 0xff) / 255) * 70);
  return `color-mix(in oklab, color-mix(in oklab, var(--highlight) ${hue}%, var(--accent-strong)) ${light}%, var(--pupil))`;
};

function Bits32({ v }: { v: number }) {
  const s = bin32(v);
  return (
    <span className="hashlab-bits32" aria-hidden>
      {s.split("").map((b, i) => (
        <i key={i} className={b === "1" ? "is-1" : ""} />
      ))}
    </span>
  );
}

function RoundPanel({ block, t, nBlocks }: { block: BlockTrace; t: number; nBlocks: number }) {
  const r = block.rounds[t];
  return (
    <>
      <Explain title={`4. Round ${t + 1} of 64${nBlocks > 1 ? ` (block ${block.index + 1})` : ""}`}>
        Eight 32-bit registers, a to h, are stirred 64 times. Each round mixes in one word W{t} and one constant K{t}.
        Only <b>a</b> and <b>e</b> get new values; the others move down one place.
      </Explain>
      <div className="hashlab-round">
        <div className="hashlab-regs">
          {REG_NAMES.map((name, i) => {
            const fresh = i === 0 || i === 4;
            return (
              <div key={name} className={`hashlab-reg${fresh ? " is-new" : ""}`}>
                <span className="hashlab-reg-name">{name}</span>
                <span className="hashlab-reg-hex">{hex32(r.after[i])}</span>
                <Bits32 v={r.after[i]} />
                <span className="hashlab-reg-from">{fresh ? "new" : `was ${REG_NAMES[i - 1]}`}</span>
              </div>
            );
          })}
        </div>
        <div className="hashlab-roundmath">
          <Row k="Σ1(e)" v={r.S1} />
          <Row k="Ch(e,f,g)" v={r.ch} />
          <Row k={`K${t}`} v={r.k} />
          <Row k={`W${t}`} v={r.w} />
          <Row k="temp1 = h + Σ1 + Ch + K + W" v={r.temp1} strong />
          <Row k="Σ0(a)" v={r.S0} />
          <Row k="Maj(a,b,c)" v={r.maj} />
          <Row k="temp2 = Σ0 + Maj" v={r.temp2} strong />
          <Row k="new a = temp1 + temp2" v={r.after[0]} accent />
          <Row k="new e = d + temp1" v={r.after[4]} accent />
        </div>
        <div className="hashlab-heat" aria-label="Registers after each round">
          <div className="hashlab-heat-head">
            {REG_NAMES.map((n) => (
              <span key={n}>{n}</span>
            ))}
          </div>
          <div className="hashlab-heat-grid">
            {block.rounds.map((rr) =>
              rr.after.map((v, i) => (
                <span
                  key={`${rr.t}-${i}`}
                  className={rr.t === t ? "is-current" : undefined}
                  style={rr.t <= t ? { background: cellBg(v) } : undefined}
                />
              )),
            )}
          </div>
          <span className="hashlab-muted">64 rounds</span>
        </div>
      </div>
    </>
  );
}

function Row({ k, v, strong, accent }: { k: string; v: number; strong?: boolean; accent?: boolean }) {
  return (
    <div className={`hashlab-mrow${strong ? " is-strong" : ""}${accent ? " is-accent" : ""}`}>
      <span>{k}</span>
      <code>{hex32(v)}</code>
    </div>
  );
}

function AddPanel({ block, nBlocks }: { block: BlockTrace; nBlocks: number }) {
  const final = block.rounds[63].after;
  const more = block.index + 1 < nBlocks;
  return (
    <>
      <Explain title="5. Add the result to the running hash">
        After 64 rounds, each register is added to the hash value we started this block with.{" "}
        {more
          ? `There is another block, so it starts from these eight words.`
          : "This was the last block: these eight words, side by side, are the SHA-256 hash."}
        {block.index === 0 && " (The very first starting values are fixed numbers taken from square roots of primes.)"}
      </Explain>
      <table className="hashlab-addtable">
        <thead>
          <tr>
            <th />
            <th>start value</th>
            <th />
            <th>after 64 rounds</th>
            <th />
            <th>new value</th>
          </tr>
        </thead>
        <tbody>
          {REG_NAMES.map((n, i) => (
            <tr key={n}>
              <td className="hashlab-reg-name">H{i}</td>
              <td>{hex32(block.hIn[i])}</td>
              <td className="hashlab-op">+</td>
              <td>{hex32(final[i])}</td>
              <td className="hashlab-op">=</td>
              <td className="is-accent">{hex32(block.hOut[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function DonePanel({ trace, input, steps }: { trace: Sha256Trace; input: string; steps: number }) {
  const ok = sha256Hex(input) === trace.hex;
  const toySteps = toyHashTrace(input).steps.length;
  return (
    <>
      <Explain title="Done: the SHA-256 hash">
        Every computer that runs these exact steps on “{input.length > 40 ? input.slice(0, 40) + "…" : input}” gets
        exactly this result. Change one character and you get a completely different one.
      </Explain>
      <div className="hashlab-done-digest">
        <HashText hex={trace.hex} />
      </div>
      <p className={`hashlab-check ${ok ? "is-ok" : "is-bad"}`}>
        {ok ? "✓ Same as the lab’s fast SHA-256 (and as sha256sum on any computer)." : "✗ Mismatch (this is a bug)."}
      </p>
      <div className="hashlab-compare">
        <div>
          <span className="hashlab-bignum">{toySteps}</span>
          <span className="hashlab-muted">steps for the toy hash</span>
        </div>
        <div>
          <span className="hashlab-bignum">{steps}</span>
          <span className="hashlab-muted">steps here</span>
        </div>
        <div>
          <span className="hashlab-bignum">{(trace.blocks.length * 64).toLocaleString("en-IN")}</span>
          <span className="hashlab-muted">rounds, each a dozen bit operations</span>
        </div>
      </div>
    </>
  );
}

function DigestStrip({ trace, frame }: { trace: Sha256Trace; frame: Frame }) {
  let words: number[] = [...H0];
  let label = "Starting values";
  if (frame.kind === "done") {
    words = trace.blocks[trace.blocks.length - 1].hOut;
    label = "SHA-256";
  } else if ("block" in frame) {
    const b = trace.blocks[frame.block];
    if (frame.kind === "add") {
      words = b.hOut;
      label = frame.block + 1 === trace.blocks.length ? "SHA-256" : "Hash so far";
    } else {
      words = b.hIn;
      label = frame.block === 0 ? "Starting values" : "Hash so far";
    }
  }
  const isFinal = label === "SHA-256";
  return (
    <div className={`hashlab-strip${isFinal ? " is-final" : ""}`}>
      <span className="hashlab-label">{label}</span>
      <HashText hex={words.map(hex32).join("")} />
    </div>
  );
}
