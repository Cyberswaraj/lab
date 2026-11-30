import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "../../os/persist";
import type { ProfileId } from "../../os/types";

/* A simulated Android-style phone, one per lab user. Nothing here touches a real device or app. */

export type PhoneAppId = "whatsapp" | "instagram" | "chrome" | "gmail" | "gboard" | "gallery" | "signal" | "protonmail" | "brave" | "futo";

export interface PhoneAppInfo {
  name: string;
  colour: string; // CSS colour token for the tile
  /** What the app is and what it means for privacy, one or two short sentences. */
  about: string;
  /** In the store (alternatives) rather than preinstalled. */
  store?: boolean;
  replaces?: PhoneAppId;
}

export const PHONE_APPS: Record<PhoneAppId, PhoneAppInfo> = {
  whatsapp: { name: "WhatsApp", colour: "var(--ok)", about: "Messages are end-to-end encrypted, but Meta still learns who you talk to and when. Chat backups to Google Drive are not end-to-end encrypted unless you turn that on." },
  instagram: { name: "Instagram", colour: "var(--accent)", about: "The app can ask for your contacts, location, camera and microphone, and runs its tracking code on your phone. The website in a browser gets far less." },
  chrome: { name: "Chrome", colour: "var(--highlight)", about: "Signed in to your Google account by default. Sends browsing data to Google." },
  gmail: { name: "Gmail", colour: "var(--bad)", about: "Your mail is stored readable on Google’s servers." },
  gboard: { name: "Gboard", colour: "var(--text-muted)", about: "A keyboard sees everything you type, in every app." },
  gallery: { name: "Gallery", colour: "var(--highlight)", about: "Your photos. Each one can carry the time, place and phone it was taken with." },
  signal: { name: "Signal", colour: "var(--accent)", store: true, replaces: "whatsapp", about: "Open-source, end-to-end encrypted messenger run by a non-profit. Keeps almost no data about who talks to whom." },
  protonmail: { name: "Proton Mail", colour: "var(--highlight)", store: true, replaces: "gmail", about: "End-to-end encrypted mail. Proton can’t read the contents of your mailbox." },
  brave: { name: "Brave", colour: "var(--accent)", store: true, replaces: "chrome", about: "Browser that blocks trackers and ads by default. Also has a privacy-focused AI assistant." },
  futo: { name: "FUTO Keyboard", colour: "var(--ok)", store: true, replaces: "gboard", about: "Keyboard that works fully offline, including voice typing. Your typing never leaves the phone." },
};

export const PRIVATE_DNS = { off: "Off", automatic: "Automatic", nextdns: "dns.nextdns.io" } as const;
export type PrivateDns = keyof typeof PRIVATE_DNS;

export interface PhoneState {
  installed: PhoneAppId[];
  webApps: string[]; // home-screen shortcuts to websites, e.g. "instagram.com"
  whatsappBackupEncrypted: boolean;
  airplane: boolean;
  allow2g: boolean;
  biometricUnlock: boolean;
  lockdown: boolean;
  location: boolean;
  privateDns: PrivateDns;
  keyboard: "gboard" | "futo";
  photoSent: boolean;
}

export const freshPhone = (): PhoneState => ({
  installed: ["whatsapp", "instagram", "chrome", "gmail", "gboard", "gallery"],
  webApps: [],
  whatsappBackupEncrypted: false,
  airplane: false,
  allow2g: true,
  biometricUnlock: true,
  lockdown: false,
  location: true,
  privateDns: "automatic",
  keyboard: "gboard",
  photoSent: false,
});

interface PhoneStore {
  byProfile: Record<ProfileId, PhoneState>;
}

export const usePhone = create<PhoneStore>()(
  persist(() => ({ byProfile: {} }), {
    name: "lab:phone",
    storage: idbStorage(),
    version: 1,
    partialize: (s) => ({ byProfile: s.byProfile }) as PhoneStore,
  }),
);

const FRESH = Object.freeze(freshPhone());
export const phoneOf = (s: PhoneStore, profile: ProfileId): PhoneState => s.byProfile[profile] ?? FRESH;

export function updatePhone(profile: ProfileId, patch: (p: PhoneState) => Partial<PhoneState>): PhoneState {
  const cur = phoneOf(usePhone.getState(), profile);
  const next = { ...cur, ...patch(cur) };
  usePhone.setState((s) => ({ byProfile: { ...s.byProfile, [profile]: next } }));
  return next;
}
