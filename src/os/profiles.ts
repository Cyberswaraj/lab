import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { canonicalMailAddress, labMailAddress } from "./mail-address";
import { idbStorage } from "./persist";
import type { Profile, ProfileId } from "./types";

/*
 * Local users. Nobody is hardcoded: the first visit shows "Create your user", later visits a login screen.
 * Passwords are stored as SHA-256 hex. This is a toy lock for a teaching lab, not real security.
 */

export interface UserRecord extends Profile {
  passwordHash?: string;
  created: number;
}

interface UsersState {
  users: UserRecord[];
  add(user: UserRecord): void;
}

export const useUsers = create<UsersState>()(
  persist(
    (set) => ({
      users: [],
      add: (user) => set((s) => ({ users: [...s.users, user] })),
    }),
    {
      name: "lab:users",
      storage: idbStorage(),
      version: 2,
      migrate: (persisted, version) => {
        const state = persisted as UsersState;
        if (version !== 1) return state;
        return { users: state.users.map((user) => ({ ...user, email: canonicalMailAddress(user.email) })) };
      },
      partialize: (s) => ({ users: s.users }) as UsersState,
    },
  ),
);

/** Avatar colours offered at setup (data, not theme: they identify people). */
export const AVATAR_COLOURS = ["#ffb347", "#7fc8a9", "#e6391a", "#8ab4f8", "#d7a6ff", "#f4e6c8", "#ff8fa3", "#c8d66f"];

export const USERNAME_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;

export const hashPassword = (password: string) => bytesToHex(sha256(new TextEncoder().encode(password)));

/** Suggest a username from a display name: "Priya S." -> "priya-s". */
export const suggestUsername = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);

/** Returns an error message, or null when the username is fine. */
export function validateUsername(username: string): string | null {
  if (!username) return "Pick a username.";
  if (!USERNAME_RE.test(username)) return "Use lowercase letters, digits and dashes (max 32).";
  if (useUsers.getState().users.some((u) => u.id === username)) return "That username is taken.";
  return null;
}

const toProfile = ({ id, name, email, colour }: Profile): Profile => ({ id, name, email, colour });

export const listProfiles = (): Profile[] => useUsers.getState().users.map(toProfile);

export const userRecord = (id: ProfileId) => useUsers.getState().users.find((u) => u.id === id);

/** Profile for a username. Never throws: an unknown id gets a neutral placeholder so stray callers don't crash. */
export function profileById(id: ProfileId): Profile {
  const u = userRecord(id);
  if (u) return toProfile(u);
  return { id, name: id || "Nobody", email: labMailAddress(id || "nobody"), colour: AVATAR_COLOURS[0] };
}

export const hasPassword = (id: ProfileId) => !!userRecord(id)?.passwordHash;

export const checkPassword = (id: ProfileId, password: string) => {
  const u = userRecord(id);
  return !!u && (!u.passwordHash || u.passwordHash === hashPassword(password));
};
