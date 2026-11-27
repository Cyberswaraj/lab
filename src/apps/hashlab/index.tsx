import { useEffect, useState } from "react";
import type { AppManifest, AppProps } from "../../os/types";
import { CollisionHunt } from "./Collisions";
import { AvalancheCompare, QuickHash } from "./QuickHash";
import { Sha256Visualizer } from "./Sha256Viz";
import { ToyHashVisualizer } from "./ToyHash";
import "./hashlab.css";

/*
 * Hash Lab. Open with args { tab?: "toy" | "sha256" | "avalanche" | "collisions" | "quick", input?: string }.
 */

export type HashLabTab = "toy" | "collisions" | "quick" | "sha256" | "avalanche";

const TABS: { id: HashLabTab; label: string; blurb: string }[] = [
  { id: "toy", label: "Toy hash", blurb: "A tiny hash you could do by hand" },
  { id: "collisions", label: "Collisions", blurb: "Different words, same toy hash" },
  { id: "quick", label: "SHA-256", blurb: "Hash anything, instantly" },
  { id: "sha256", label: "Inside SHA-256", blurb: "Every step, one at a time" },
  { id: "avalanche", label: "Avalanche", blurb: "Change one letter, compare bits" },
];

function HashLab({ args, setTitle }: AppProps) {
  const argTab = TABS.some((t) => t.id === args.tab) ? (args.tab as HashLabTab) : undefined;
  const argInput = typeof args.input === "string" ? args.input : undefined;
  const [tab, setTab] = useState<HashLabTab>(argTab ?? "toy");
  useEffect(() => {
    if (argTab) setTab(argTab);
  }, [argTab, args]);
  useEffect(() => setTitle(`Hash Lab · ${TABS.find((t) => t.id === tab)!.label}`), [tab, setTitle]);

  return (
    <div className="hashlab">
      <nav className="hashlab-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`hashlab-tab${tab === t.id ? " is-active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            <span className="hashlab-tab-label">{t.label}</span>
            <span className="hashlab-tab-blurb">{t.blurb}</span>
          </button>
        ))}
      </nav>
      <div className="hashlab-body">
        {tab === "toy" && <ToyHashVisualizer key={argInput} initial={argInput ?? "hi"} />}
        {tab === "collisions" && <CollisionHunt key={argInput} initial={argInput ?? "cat"} />}
        {tab === "quick" && <QuickHash key={argInput} initial={argInput ?? "hello"} showToy />}
        {tab === "sha256" && <Sha256Visualizer initial={argInput ?? "abc"} />}
        {tab === "avalanche" && <AvalancheCompare />}
      </div>
    </div>
  );
}

const icon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
    <path d="M9 3 7 21M17 3l-2 18M4 8.5h17M3 15.5h17" />
  </svg>
);

const manifest: AppManifest = {
  id: "hashlab",
  name: "Hash Lab",
  icon,
  component: HashLab,
  defaultSize: { width: 900, height: 620 },
  singleInstance: true,
  order: 60,
};

export default manifest;
