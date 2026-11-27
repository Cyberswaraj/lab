import { useEffect, useMemo, useRef, useState } from "react";
import { os } from "../../os/api";
import { toyHash } from "../../crypto/toyhash";
import { bitDiff, sha256Bytes, toHex } from "../../crypto/sha256-trace";
import { HashText, useRecordWhenIdle } from "./common";
import { HashHistory } from "./ToyHash";

/** Live SHA-256 (and optionally the toy hash) of whatever the user types. */
export function QuickHash({
  initial = "hello",
  showToy = false,
  compact = false,
  via = "hashlab",
}: {
  initial?: string;
  showToy?: boolean;
  compact?: boolean;
  via?: string;
}) {
  const [input, setInput] = useState(initial);
  const sha = useMemo(() => toHex(sha256Bytes(input)), [input]);
  const toy = useMemo(() => toyHash(input), [input]);
  useRecordWhenIdle("sha256", input, sha, via);
  useRecordWhenIdle("toy", showToy ? input : "", toy, via);
  return (
    <div className={`hashlab-quick${compact ? " is-compact" : ""}`}>
      <input
        className="hashlab-input"
        value={input}
        spellCheck={false}
        placeholder="Type anything"
        aria-label="Text to hash"
        onChange={(e) => setInput(e.target.value)}
      />
      {showToy && (
        <div className="hashlab-quick-row">
          <span className="hashlab-label">Toy hash</span>
          <span className="hashlab-quick-toy">{toy}</span>
        </div>
      )}
      <div className="hashlab-quick-row">
        <span className="hashlab-label">SHA-256</span>
        <HashText hex={sha} className="hashlab-quick-sha" />
      </div>
      <p className="hashlab-footnote">
        64 hex characters = 256 bits. Same text, same hash, on every computer.
      </p>
      <HashHistory algorithm="sha256" limit={compact ? 3 : 5} />
    </div>
  );
}

const bitsOf = (bytes: Uint8Array) => Array.from(bytes).flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >> i) & 1));

/**
 * Avalanche: hash two texts and compare the digests bit by bit.
 * Emits {type:"custom", name:"hashlab:avalanche", data:{a, b, bits}} once both are typed and differ.
 */
export function AvalancheCompare({
  initialA = "cat",
  initialB = "car",
  compact = false,
  via = "hashlab",
}: {
  initialA?: string;
  initialB?: string;
  compact?: boolean;
  via?: string;
}) {
  const [a, setA] = useState(initialA);
  const [b, setB] = useState(initialB);
  const da = useMemo(() => sha256Bytes(a), [a]);
  const db = useMemo(() => sha256Bytes(b), [b]);
  const ha = toHex(da);
  const hb = toHex(db);
  const bitsA = bitsOf(da);
  const bitsB = bitsOf(db);
  const changed = bitDiff(da, db);
  const hexDiff = ha.split("").map((c, i) => c !== hb[i]);
  useRecordWhenIdle("sha256", a, ha, via);
  useRecordWhenIdle("sha256", b, hb, via);

  const lastEmit = useRef("");
  useEffect(() => {
    if (!a || !b || a === b) return;
    const id = setTimeout(() => {
      const key = `${a}\u0000${b}`;
      if (lastEmit.current === key) return;
      lastEmit.current = key;
      os.emit({ type: "custom", name: "hashlab:avalanche", data: { a, b, bits: changed } });
    }, 700);
    return () => clearTimeout(id);
  }, [a, b, changed]);

  const pct = Math.round((changed / 256) * 100);
  return (
    <div className={`hashlab-aval${compact ? " is-compact" : ""}`}>
      <div className="hashlab-aval-inputs">
        <label>
          <span className="hashlab-label">Text A</span>
          <input className="hashlab-input" value={a} spellCheck={false} onChange={(e) => setA(e.target.value)} />
          <HashText hex={ha} />
        </label>
        <label>
          <span className="hashlab-label">Text B</span>
          <input className="hashlab-input" value={b} spellCheck={false} onChange={(e) => setB(e.target.value)} />
          <HashText hex={hb} diff={hexDiff} />
        </label>
      </div>
      <div className="hashlab-aval-body">
        <div className="hashlab-bitgrid" aria-label="The 256 bits of the two hashes">
          {bitsA.map((bit, i) => (
            <span
              key={i}
              className={`hashlab-bit${bit !== bitsB[i] ? " is-diff" : bit ? " is-one" : ""}`}
              title={`bit ${i}: A=${bit} B=${bitsB[i]}`}
            />
          ))}
        </div>
        <div className="hashlab-aval-stats">
          <span className="hashlab-bignum">{changed}</span>
          <span className="hashlab-muted">of 256 bits are different ({pct}%)</span>
          {a === b ? (
            <p className="hashlab-aval-note is-ok">Same text, so exactly the same hash.</p>
          ) : (
            <p className="hashlab-aval-note">
              {differsByOne(a, b) ? "One character changed, " : "The texts differ, "}
              and about half of the bits flipped. Nothing in hash B hints at how close the texts are.
            </p>
          )}
          <span className="hashlab-legend">
            <i className="hashlab-bit is-diff" /> different bit <i className="hashlab-bit is-one" /> same, 1{" "}
            <i className="hashlab-bit" /> same, 0
          </span>
        </div>
      </div>
    </div>
  );
}

function differsByOne(a: string, b: string) {
  const x = [...a];
  const y = [...b];
  if (x.length === y.length) return x.filter((c, i) => c !== y[i]).length === 1;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  if (l.length - s.length !== 1) return false;
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  return s.slice(i).join("") === l.slice(i + 1).join("");
}
export { differsByOne };
