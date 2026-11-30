import { create } from "zustand";
import { persist } from "zustand/middleware";
import { idbStorage } from "../os/persist";
import type { ProfileId } from "../os/types";

/*
 * AdNet: the simulated ad tracker behind the Privacy 101 sites (askdoc, gamezone, bazaar, adnet .swaraj).
 * Pages that embed it call `track()`. The browser keeps one AdNet cookie per lab user; AdNet keeps a profile per
 * cookie. Clearing cookies gives the browser a fresh ID but leaves the old profile on AdNet's side. Blocking
 * stops the browser from loading AdNet at all. Nothing here touches the network.
 */

export type SignalKind = "interest" | "pain" | "preference";
export interface Signal {
  kind: SignalKind;
  label: string;
}

/** Every tracked page and what AdNet infers from a visit to it. */
export const TRACKED_PAGES: Record<string, { title: string; signals: Signal[] }> = {
  "askdoc.swaraj/sleep": {
    title: "Can’t sleep? What actually helps",
    signals: [{ kind: "pain", label: "Trouble sleeping" }, { kind: "interest", label: "Health" }, { kind: "preference", label: "Browses after midnight" }],
  },
  "askdoc.swaraj/money": {
    title: "Money stress at the end of the month",
    signals: [{ kind: "pain", label: "Money worries" }, { kind: "interest", label: "Personal finance" }],
  },
  "gamezone.swaraj/starfall": {
    title: "Starfall Odyssey review",
    signals: [{ kind: "interest", label: "Gaming" }, { kind: "preference", label: "Plays on PlayStation" }],
  },
  "gamezone.swaraj/deals": {
    title: "This week’s game deals",
    signals: [{ kind: "interest", label: "Gaming" }, { kind: "preference", label: "Hunts for discounts" }],
  },
  "bazaar.swaraj/starfall": {
    title: "Bazaar: Starfall Odyssey",
    signals: [{ kind: "interest", label: "Gaming" }, { kind: "preference", label: "Ready to buy" }],
  },
};

export interface Visit {
  page: string; // key of TRACKED_PAGES
  at: number;
}

interface UserState {
  cookie?: string;
  blocking: boolean;
  /** AdNet's database: profiles by cookie ID. Survives clearing cookies; that is the point. */
  profiles: Record<string, Visit[]>;
}

interface AdnetState {
  byProfile: Record<ProfileId, UserState>;
}

const FRESH: UserState = Object.freeze({ blocking: false, profiles: {} });
const fresh = () => FRESH; // a stable object, so React selectors don't loop

export const useAdnet = create<AdnetState>()(
  persist(() => ({ byProfile: {} }), {
    name: "lab:privacy-adnet",
    storage: idbStorage(),
    version: 1,
    partialize: (s) => ({ byProfile: s.byProfile }) as AdnetState,
  }),
);

export const userState = (s: AdnetState, profile: ProfileId): UserState => s.byProfile[profile] ?? fresh();

function update(profile: ProfileId, patch: (u: UserState) => Partial<UserState>) {
  useAdnet.setState((s) => {
    const u = userState(s, profile);
    return { byProfile: { ...s.byProfile, [profile]: { ...u, ...patch(u) } } };
  });
}

const newCookie = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");

/** A page with the AdNet tag loaded. Returns false when the browser blocked the tracker. */
export function track(profile: ProfileId, page: string): { tracked: boolean; cookie?: string } {
  const u = userState(useAdnet.getState(), profile);
  if (u.blocking) return { tracked: false };
  const cookie = u.cookie ?? newCookie();
  const visits = u.profiles[cookie] ?? [];
  const last = visits[visits.length - 1];
  const next = last?.page === page ? visits : [...visits, { page, at: Date.now() }];
  update(profile, (cur) => ({ cookie, profiles: { ...cur.profiles, [cookie]: next } }));
  return { tracked: true, cookie };
}

export const setBlocking = (profile: ProfileId, blocking: boolean) => update(profile, () => ({ blocking }));
export const clearCookies = (profile: ProfileId) => update(profile, () => ({ cookie: undefined }));

export interface Inferred {
  label: string;
  from: string[]; // page titles
}
export type AdProfile = Record<SignalKind, Inferred[]>;

export function inferProfile(visits: Visit[]): AdProfile {
  const out: AdProfile = { interest: [], pain: [], preference: [] };
  for (const v of visits) {
    const page = TRACKED_PAGES[v.page];
    if (!page) continue;
    for (const s of page.signals) {
      const list = out[s.kind];
      const hit = list.find((i) => i.label === s.label);
      if (!hit) list.push({ label: s.label, from: [page.title] });
      else if (!hit.from.includes(page.title)) hit.from.push(page.title);
    }
  }
  return out;
}

export const hasLabel = (p: AdProfile, label: string) => Object.values(p).some((l) => l.some((i) => i.label === label));

/** How a shop that buys AdNet's segments sets its price. Made-up numbers; real shops don't show their rules. */
export const PRICE_RULES = [
  { label: "Gaming", pct: 15, why: "Keen gamers pay more for a new release" },
  { label: "Trouble sleeping", pct: 10, why: "Tired, late-night shoppers compare prices less" },
  { label: "Ready to buy", pct: 5, why: "Came back to the product page" },
] as const;

export function personalPrice(base: number, profile: AdProfile | null) {
  const factors = profile ? PRICE_RULES.filter((r) => hasLabel(profile, r.label)) : [];
  const pct = factors.reduce((n, f) => n + f.pct, 0);
  return { price: Math.round((base * (100 + pct)) / 100 / 10) * 10 - 1, base: base - 1, factors };
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
