import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { NostrEvent } from "../crypto/wallet";
import { idbStorage } from "../os/persist";

interface FollowEvidence {
  owner: string;
  client: string;
  eventId: string;
}

// Provenance for the follows lesson, not completion/progress. Keep it across a refresh.
export const useNostrLessonEvidence = create<{
  confirmedFollows: Record<string, FollowEvidence | undefined>;
  newRelays: Record<string, string[]>;
}>()(
  persist(() => ({ confirmedFollows: {}, newRelays: {} }), { name: "lab:nostr-lesson-evidence", storage: idbStorage() }),
);

export function recordConfirmedFollow(profile: string, evidence: FollowEvidence | undefined) {
  useNostrLessonEvidence.setState((s) => ({ confirmedFollows: { ...s.confirmedFollows, [profile]: evidence } }));
}

// Keep a session-only receipt for views that were already open when the follow was published.
const followReads = new Map<string, { list: Pick<NostrEvent, "id" | "pubkey" | "created_at">; clients: Set<string> }>();
const canonicalClient = (client: string) => client === "flock.lab" ? "flock.swaraj" : client;

export function recordFollowRead(profile: string, client: string, list: NostrEvent) {
  const previous = followReads.get(profile);
  if (previous?.list.pubkey === list.pubkey) {
    if (previous.list.id === list.id) {
      previous.clients.add(client);
      return;
    }
    // Replaceable events prefer the newest timestamp, then the lowest id for a tie.
    if (previous.list.created_at > list.created_at ||
      (previous.list.created_at === list.created_at && previous.list.id < list.id)) return;
  }
  const { id, pubkey, created_at } = list;
  followReads.set(profile, { list: { id, pubkey, created_at }, clients: new Set([client]) });
}

export function hasCrossClientFollowRead(profile: string, owner: string | undefined): boolean {
  const confirmed = useNostrLessonEvidence.getState().confirmedFollows[profile];
  const read = followReads.get(profile);
  return !!confirmed?.eventId && !!read && confirmed.owner === owner && read.list.pubkey === owner &&
    confirmed.eventId === read.list.id && [...read.clients].some((client) => canonicalClient(client) !== canonicalClient(confirmed.client));
}

export function recordExerciseRelays(profile: string, current: string[], added: string[]) {
  const existing = useNostrLessonEvidence.getState().newRelays[profile] ?? [];
  const next = [...new Set([...existing, ...added])].filter((relay) => current.includes(relay));
  if (next.length !== existing.length || next.some((relay, i) => relay !== existing[i])) {
    useNostrLessonEvidence.setState((s) => ({ newRelays: { ...s.newRelays, [profile]: next } }));
  }
}
