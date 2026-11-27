import { useState } from "react";
import { os } from "../../os/api";
import { TOY_MOD, findToyCollisions, toyHash } from "../../crypto/toyhash";
import { Btn } from "./common";

/**
 * Collision hunt: brute-force short lowercase words until some share the toy hash of the input.
 * Emits {type:"custom", name:"hashlab:collision", data:{input, digest, matches}}.
 */
export function CollisionHunt({ initial = "cat", compact = false }: { initial?: string; compact?: boolean }) {
  const [input, setInput] = useState(initial);
  const [result, setResult] = useState<{ for: string; matches: string[]; tried: number; ms: number } | null>(null);
  const digest = input ? toyHash(input) : "";

  const hunt = () => {
    if (!input) return;
    const t0 = performance.now();
    const { matches, tried } = findToyCollisions(input, { limit: compact ? 6 : 12 });
    const ms = performance.now() - t0;
    setResult({ for: input, matches, tried, ms });
    os.emit({ type: "custom", name: "hashlab:collision", data: { input, digest, matches } });
  };

  const current = result && result.for === input ? result : null;

  return (
    <div className={`hashlab-coll${compact ? " is-compact" : ""}`}>
      <div className="hashlab-inputrow">
        <input
          className="hashlab-input"
          value={input}
          maxLength={40}
          spellCheck={false}
          placeholder="Type a word"
          aria-label="Word"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && hunt()}
        />
        <Btn primary onClick={hunt} disabled={!input}>
          Find collisions
        </Btn>
      </div>
      <div className="hashlab-coll-target">
        <span className="hashlab-muted">Toy hash of “{input}”</span>
        <span className="hashlab-bignum">{digest || "—"}</span>
      </div>
      {current ? (
        <>
          <p className="hashlab-coll-summary">
            {current.matches.length ? (
              <>
                Found <strong>{current.matches.length}</strong> other words with the same hash after trying{" "}
                {current.tried.toLocaleString("en-IN")} words ({Math.max(1, Math.round(current.ms))} ms).
              </>
            ) : (
              <>No short lowercase word matched. Try another word.</>
            )}
          </p>
          <ul className="hashlab-coll-list">
            {current.matches.map((m) => (
              <li key={m}>
                <span className="hashlab-coll-word">{m}</span>
                <span className="hashlab-coll-hash">{toyHash(m)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="hashlab-muted">
          The toy hash has only {TOY_MOD} possible results. The computer tries short words (a, b, …, aa, ab, …) until
          it finds some with the same hash.
        </p>
      )}
    </div>
  );
}
