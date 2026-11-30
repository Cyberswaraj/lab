import { useEffect, useState } from "react";
import { os, useProfile } from "../os/api";
import { inferProfile, track, useAdnet, userState, type AdProfile } from "./adnet";

/** Loads the AdNet tag once when a page mounts. Returns whether AdNet saw the visit. */
export function useTrackerTag(page: string): { tracked: boolean; done: boolean } {
  const profile = useProfile();
  const [state, setState] = useState({ tracked: false, done: false });
  useEffect(() => {
    const r = track(profile.id, page);
    setState({ tracked: r.tracked, done: true });
    os.emit({ type: "custom", name: "privacy:page", data: { page, tracked: r.tracked } });
  }, [profile.id, page]);
  return state;
}

/** The AdNet profile tied to the browser's current cookie (null if there is no cookie yet). */
export function useCurrentAdProfile(): { cookie?: string; blocking: boolean; profile: AdProfile | null; others: number } {
  const profile = useProfile();
  const u = useAdnet((s) => userState(s, profile.id));
  const visits = u.cookie ? u.profiles[u.cookie] ?? [] : null;
  return {
    cookie: u.cookie,
    blocking: u.blocking,
    profile: visits ? inferProfile(visits) : null,
    others: Object.keys(u.profiles).filter((c) => c !== u.cookie).length,
  };
}

const ADS: { label: string; ad: string; tagline: string }[] = [
  { label: "Trouble sleeping", ad: "DreamWell gummies", tagline: "Fall asleep tonight. 40% off for night owls." },
  { label: "Money worries", ad: "QuickCash loans", tagline: "Money in 10 minutes. No questions asked." },
  { label: "Gaming", ad: "Starfall Odyssey", tagline: "The game you were reading about. Buy now at bazaar.swaraj." },
];

/** A banner chosen from what AdNet knows. Shows a generic ad when the tracker is blocked or knows nothing. */
export function AdSlot({ className, tracked }: { className?: string; tracked: boolean }) {
  const { profile } = useCurrentAdProfile();
  const all = profile ? [...profile.pain, ...profile.interest].map((i) => i.label) : [];
  const pick = tracked ? ADS.find((a) => all.includes(a.label)) : undefined;
  return (
    <aside className={className} aria-label="Advertisement">
      <small>Ad{pick ? " · picked for you by adnet.swaraj" : ""}</small>
      <strong>{pick ? pick.ad : "Fresh mangoes from local farms"}</strong>
      <span>{pick ? pick.tagline : "A plain ad: the same for every reader."}</span>
    </aside>
  );
}
