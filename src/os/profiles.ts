import type { Profile, ProfileId } from "./types";

export const PROFILES: Profile[] = [
  { id: "alice", name: "Alice", email: "alice@swaraj.lab", colour: "#ffb347" },
  { id: "bob", name: "Bob", email: "bob@swaraj.lab", colour: "#7fc8a9" },
  { id: "basanta", name: "Basanta", email: "basanta@swaraj.lab", colour: "#e6391a" },
];

export function profileById(id: ProfileId): Profile {
  const p = PROFILES.find((x) => x.id === id);
  if (!p) throw new Error(`unknown profile ${id}`);
  return p;
}
