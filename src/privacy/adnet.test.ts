import { describe, expect, it, vi } from "vitest";

vi.mock("../os/persist", () => ({
  idbStorage: () => ({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }),
}));
import { clearCookies, inferProfile, personalPrice, setBlocking, track, useAdnet, userState } from "./adnet";

describe("AdNet", () => {
  it("joins visits on different sites into one profile", () => {
    const p = inferProfile([{ page: "askdoc.swaraj/sleep", at: 1 }, { page: "gamezone.swaraj/starfall", at: 2 }, { page: "gamezone.swaraj/deals", at: 3 }]);
    expect(p.pain.map((i) => i.label)).toEqual(["Trouble sleeping"]);
    expect(p.interest.find((i) => i.label === "Gaming")!.from).toHaveLength(2);
    expect(p.preference.map((i) => i.label)).toContain("Plays on PlayStation");
  });

  it("prices from the profile, and plain without one", () => {
    expect(personalPrice(3000, null)).toMatchObject({ price: 2999, base: 2999, factors: [] });
    const p = inferProfile([{ page: "askdoc.swaraj/sleep", at: 1 }, { page: "bazaar.swaraj/starfall", at: 2 }]);
    const q = personalPrice(3000, p);
    expect(q.factors.map((f) => f.label)).toEqual(["Gaming", "Trouble sleeping", "Ready to buy"]);
    expect(q.price).toBe(3899);
  });

  it("blocking stops tracking; clearing cookies keeps the old profile on AdNet's side", () => {
    const u = "tester";
    const first = track(u, "askdoc.swaraj/money");
    expect(first.tracked).toBe(true);
    clearCookies(u);
    expect(userState(useAdnet.getState(), u).cookie).toBeUndefined();
    expect(userState(useAdnet.getState(), u).profiles[first.cookie!]).toHaveLength(1);
    setBlocking(u, true);
    expect(track(u, "askdoc.swaraj/sleep").tracked).toBe(false);
    expect(userState(useAdnet.getState(), u).cookie).toBeUndefined();
    setBlocking(u, false);
    const second = track(u, "askdoc.swaraj/sleep");
    expect(second.cookie).not.toBe(first.cookie);
  });
});
