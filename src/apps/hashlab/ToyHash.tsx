import { useMemo, useState } from "react";
import { TOY_MOD, TOY_MULT, TOY_START, formatToy, toyHashTrace } from "../../crypto/toyhash";
import { Btn, Icon, recordHash, showChar, useHashHistory, useInterval, type Algo } from "./common";

const MAX_LEN = 40;

/**
 * Step-by-step toy hash. `compact` fits the lessons sidebar.
 * Emits hash:computed (algorithm "toy") every time a run reaches the end.
 */
export function ToyHashVisualizer({
  initial = "hi",
  compact = false,
  via = "hashlab",
}: {
  initial?: string;
  compact?: boolean;
  via?: string;
}) {
  const [input, setInput] = useState(initial);
  const [pos, setPos] = useState(0); // steps done
  const [playing, setPlaying] = useState(false);
  const trace = useMemo(() => toyHashTrace(input), [input]);
  const n = trace.steps.length;
  const finished = n > 0 && pos >= n;

  const goTo = (p: number) => {
    const next = Math.max(0, Math.min(n, p));
    if (next === n && pos < n && n > 0) recordHash("toy", input, trace.digest, via);
    setPos(next);
    if (next >= n) setPlaying(false);
  };

  useInterval(playing, compact ? 750 : 850, () => goTo(pos + 1));

  const start = () => {
    if (!n) return;
    setPos(0);
    setPlaying(true);
  };

  const cur = pos > 0 ? trace.steps[pos - 1] : undefined;
  const running = pos > 0 ? trace.steps[pos - 1].after : TOY_START;

  return (
    <div className={`hashlab-toy${compact ? " is-compact" : ""}`}>
      <div className="hashlab-inputrow">
        <input
          className="hashlab-input"
          value={input}
          maxLength={MAX_LEN}
          spellCheck={false}
          placeholder="Type a word"
          aria-label="Text to hash"
          onChange={(e) => {
            setInput(e.target.value);
            setPos(0);
            setPlaying(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && start()}
        />
        <Btn primary onClick={start} disabled={!n}>
          {Icon.play} Hash it
        </Btn>
      </div>

      <div className="hashlab-controls">
        <Btn onClick={() => setPlaying(!playing)} disabled={!n || finished} title={playing ? "Pause" : "Play"}>
          {playing ? Icon.pause : Icon.play}
        </Btn>
        <Btn onClick={() => (setPlaying(false), goTo(pos - 1))} disabled={pos === 0} title="Step back">
          {Icon.back}
        </Btn>
        <Btn onClick={() => (setPlaying(false), goTo(pos + 1))} disabled={finished || !n} title="One step">
          {Icon.step}
        </Btn>
        <Btn onClick={() => goTo(n)} disabled={finished || !n} title="Jump to the end">
          {Icon.end}
        </Btn>
        <Btn onClick={() => (setPlaying(false), setPos(0))} disabled={pos === 0} title="Back to the start">
          {Icon.reset}
        </Btn>
        <span className="hashlab-stepcount">
          step {pos} of {n}
        </span>
      </div>

      <div className="hashlab-tiles" aria-label="Characters">
        {trace.steps.map((s, i) => (
          <div
            key={i}
            className={`hashlab-tile${i < pos - 1 ? " is-done" : ""}${i === pos - 1 ? " is-current" : ""}`}
          >
            <span className="hashlab-tile-char">{showChar(s.char)}</span>
            <span className="hashlab-tile-byte">{s.byte}</span>
          </div>
        ))}
        {!n && <p className="hashlab-muted">Type something to hash.</p>}
      </div>

      <div className="hashlab-toy-main">
        {!compact && <Recipe phase={cur ? 2 : 1} />}
        <div className="hashlab-calc" aria-live="polite">
          {!cur ? (
            <div className="hashlab-calc-start">
              <span className="hashlab-label">Start number</span>
              <span className="hashlab-bignum">{formatToy(TOY_START)}</span>
              <span className="hashlab-muted">Every toy hash starts at {TOY_START}.</span>
            </div>
          ) : (
            <>
              <span className="hashlab-label">
                Character {cur.index + 1}: “{showChar(cur.char)}” is number {cur.byte}
              </span>
              <div className="hashlab-calc-line">
                <span className="hashlab-num">{cur.before}</span>
                <span className="hashlab-op">×</span>
                <span className="hashlab-num">{TOY_MULT}</span>
                <span className="hashlab-op">=</span>
                <span className="hashlab-num">{cur.multiplied}</span>
              </div>
              <div className="hashlab-calc-line">
                <span className="hashlab-num">{cur.multiplied}</span>
                <span className="hashlab-op">+</span>
                <span className="hashlab-num is-byte">{cur.byte}</span>
                <span className="hashlab-op">=</span>
                <span className="hashlab-num">{cur.added}</span>
              </div>
              <div className="hashlab-calc-line">
                <span className="hashlab-muted">keep the last 3 digits:</span>
                <span className="hashlab-num">
                  <span className="hashlab-dropped">{String(cur.added).slice(0, -3)}</span>
                  <span className="hashlab-kept">{String(cur.added).slice(-3).padStart(3, "0")}</span>
                </span>
              </div>
            </>
          )}
        </div>
        <div className={`hashlab-result${finished ? " is-final" : ""}`}>
          <span className="hashlab-label">{finished ? "Toy hash" : "Running number"}</span>
          <span className="hashlab-bignum">{formatToy(running)}</span>
          {finished && <span className="hashlab-result-of">of “{input}”</span>}
        </div>
      </div>

      <HashHistory algorithm="toy" limit={compact ? 4 : 6} />
      {!compact && (
        <p className="hashlab-footnote">
          Only {TOY_MOD} possible results (000 to 999), so many different words share a hash. Try the Collisions tab.
        </p>
      )}
    </div>
  );
}

function Recipe({ phase }: { phase: 1 | 2 }) {
  return (
    <ol className="hashlab-recipe">
      <li className={phase === 1 ? "is-active" : ""}>Start with {TOY_START}.</li>
      <li className={phase === 2 ? "is-active" : ""}>
        For each character: multiply by {TOY_MULT}, add the character’s number, keep the last 3 digits.
      </li>
      <li>The number you end with is the hash.</li>
    </ol>
  );
}

/** "Your hashes": recent results, marking repeats (same input, same output) and collisions. */
export function HashHistory({ algorithm, limit = 6 }: { algorithm: Algo; limit?: number }) {
  const all = useHashHistory((s) => s.entries);
  const list = all.filter((e) => e.algorithm === algorithm);
  if (!list.length) return null;
  const shown = list.slice(-limit).reverse();
  return (
    <div className="hashlab-history">
      <span className="hashlab-label">Your {algorithm === "toy" ? "toy hashes" : "SHA-256 hashes"}</span>
      <ul>
        {shown.map((e) => {
          const earlier = list.filter((x) => x.id < e.id);
          const repeat = earlier.some((x) => x.input === e.input);
          const collision = earlier.find((x) => x.input !== e.input && x.digest === e.digest);
          return (
            <li key={e.id}>
              <span className="hashlab-history-input">“{e.input}”</span>
              <span className="hashlab-history-arrow">→</span>
              <span className="hashlab-history-digest">
                {algorithm === "toy" ? e.digest : `${e.digest.slice(0, 16)}…`}
              </span>
              {repeat && <span className="hashlab-tag is-ok">same as before</span>}
              {collision && <span className="hashlab-tag is-bad">same hash as “{collision.input}”</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
