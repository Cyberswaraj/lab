import { useMemo } from "react";
import { create } from "zustand";
import { useMyRelays } from "../../nostr/identity";
import type { NostrEvent } from "../../crypto/wallet";
import type { Subscription } from "../../nostr/pool";
import { EMPTY_FORM, type FilterForm } from "./filter";

/* Relay Inspector session state (not persisted: ad-hoc relays are for this session only). */

export const CLIENT = "inspector";

export interface RunInfo {
  subId: string;
  mode: "live" | "once";
  relays: string[];
  sub: Subscription | null; // null once closed
  done: boolean; // every relay sent EOSE (or timed out)
  started: number;
}

interface InspectorState {
  tab: "query" | "publish";
  /** Extra relays added in the inspector only. */
  adhoc: string[];
  /** Relays switched off in the picker (everything else is on). */
  off: string[];
  form: FilterForm;
  jsonMode: boolean;
  jsonText: string;
  events: NostrEvent[];
  selected: string | null;
  run: RunInfo | null;
  wireOpen: boolean;
}

export const useInspector = create<InspectorState>()(() => ({
  tab: "query",
  adhoc: [],
  off: [],
  form: EMPTY_FORM,
  jsonMode: false,
  jsonText: "",
  events: [],
  selected: null,
  run: null,
  wireOpen: true,
}));

export const setI = (patch: Partial<InspectorState> | ((s: InspectorState) => Partial<InspectorState>)) => useInspector.setState(patch);

/** Relays the user ticked: their own list plus ad-hoc ones, minus the ones switched off. */
export function useRelayChoice() {
  const mine = useMyRelays();
  const adhoc = useInspector((s) => s.adhoc);
  const off = useInspector((s) => s.off);
  const all = useMemo(() => [...new Set([...mine.map((r) => r.url), ...adhoc])], [mine, adhoc]);
  const selected = useMemo(() => all.filter((u) => !off.includes(u)), [all, off]);
  return { all, selected, adhoc };
}

