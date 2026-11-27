import { useEffect, useRef, type ReactNode } from "react";
import { create } from "zustand";
import { os } from "../../os/api";

export type Algo = "toy" | "sha256";

export interface HistoryEntry {
  id: number;
  algorithm: Algo;
  input: string;
  digest: string;
}

/** Hashes computed in this session (shared by the app and the lesson widgets, not persisted). */
export const useHashHistory = create<{ entries: HistoryEntry[] }>()(() => ({ entries: [] }));
let historyId = 0;

/** Record a finished hash: emits hash:computed and adds it to the session history. */
export function recordHash(algorithm: Algo, input: string, digest: string, via: string) {
  useHashHistory.setState((s) => ({
    entries: [...s.entries.slice(-49), { id: ++historyId, algorithm, input, digest }],
  }));
  os.emit({ type: "hash:computed", algorithm, input, digest, via });
}

/** Debounced recordHash for live inputs: fires once the user stops typing. */
export function useRecordWhenIdle(algorithm: Algo, input: string, digest: string, via: string, delay = 700) {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!input) return;
    const id = setTimeout(() => {
      if (last.current === input) return;
      last.current = input;
      recordHash(algorithm, input, digest, via);
    }, delay);
    return () => clearTimeout(id);
  }, [algorithm, input, digest, via, delay]);
}

/** A hash in mono, broken into groups of `group` characters. `diff` marks characters to highlight. */
export function HashText({
  hex,
  group = 8,
  diff,
  className = "",
}: {
  hex: string;
  group?: number;
  diff?: boolean[];
  className?: string;
}) {
  const groups: ReactNode[] = [];
  for (let i = 0; i < hex.length; i += group) {
    const chars = hex.slice(i, i + group).split("");
    groups.push(
      <span key={i} className="hashlab-hashgroup">
        {diff
          ? chars.map((c, j) => (
              <span key={j} className={diff[i + j] ? "hashlab-diffchar" : undefined}>
                {c}
              </span>
            ))
          : chars.join("")}
      </span>,
    );
  }
  return <span className={`hashlab-hash ${className}`}>{groups}</span>;
}

export function Btn({
  children,
  onClick,
  primary,
  disabled,
  title,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`hashlab-btn${primary ? " is-primary" : ""} ${className}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
    </button>
  );
}

/** Icons for the player controls (16px, currentColor). */
export const Icon = {
  play: (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
    </svg>
  ),
  pause: (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" fill="currentColor" />
    </svg>
  ),
  step: (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path d="M3 2.5v11l7-5.5zM11 2.5h2v11h-2z" fill="currentColor" />
    </svg>
  ),
  back: (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path d="M13 2.5v11L6 8zM3 2.5h2v11H3z" fill="currentColor" />
    </svg>
  ),
  end: (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path d="M1.5 2.5v11L7.5 8zM7.5 2.5v11l6-5.5zM13.5 2.5h1.5v11h-1.5z" fill="currentColor" />
    </svg>
  ),
  reset: (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path
        d="M8 2.5a5.5 5.5 0 1 1-5.2 3.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M1.8 2.2v4.3h4.3z" fill="currentColor" />
    </svg>
  ),
};

/** Run `tick` every `ms` while `running`. */
export function useInterval(running: boolean, ms: number, tick: () => void) {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => ref.current(), ms);
    return () => clearInterval(id);
  }, [running, ms]);
}

/** Show the character for a byte in a friendly way. */
export const showChar = (c: string) => (c === " " ? "␣" : c === "\n" ? "↵" : c === "\t" ? "⇥" : c);
