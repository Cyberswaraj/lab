import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "../os/persist";

interface FollowEvidence {
  owner: string;
  client: string;
  target: string;
}

// Provenance for the follows lesson, not completion/progress. Keep it across a refresh.
export const useNostrLessonEvidence = create<{
  confirmedFollows: Record<string, FollowEvidence>;
  newRelays: Record<string, string[]>;
}>()(
  persist(() => ({ confirmedFollows: {}, newRelays: {} }), { name: "lab:nostr-lesson-evidence", storage: idbStorage() }),
);

export function recordConfirmedFollow(profile: string, evidence: FollowEvidence) {
  useNostrLessonEvidence.setState((s) => ({ confirmedFollows: { ...s.confirmedFollows, [profile]: evidence } }));
}

export function recordExerciseRelays(profile: string, current: string[], added: string[]) {
  const existing = useNostrLessonEvidence.getState().newRelays[profile] ?? [];
  const next = [...new Set([...existing, ...added])].filter((relay) => current.includes(relay));
  if (next.length !== existing.length || next.some((relay, i) => relay !== existing[i])) {
    useNostrLessonEvidence.setState((s) => ({ newRelays: { ...s.newRelays, [profile]: next } }));
  }
}
