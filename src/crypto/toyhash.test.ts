import { describe, expect, it } from "vitest";
import { findToyCollisions, toyHash, toyHashTrace, toyHashValue } from "./toyhash";

describe("toy hash", () => {
  it("computes by hand", () => {
    // 7×31+104 = 321 ; 321×31+105 = 10056 -> 056
    const t = toyHashTrace("hi");
    expect(t.steps.map((s) => s.after)).toEqual([321, 56]);
    expect(t.steps[1]).toMatchObject({ before: 321, multiplied: 9951, added: 10056, after: 56 });
    expect(t.digest).toBe("056");
    expect(toyHash("hi")).toBe("056");
    expect(toyHash("")).toBe("007");
  });

  it("is deterministic and order-sensitive", () => {
    expect(toyHash("hello")).toBe(toyHash("hello"));
    expect(toyHash("ab")).not.toBe(toyHash("ba"));
  });

  it("works on UTF-8 bytes", () => {
    const t = toyHashTrace("é");
    expect(t.steps).toHaveLength(2);
    expect(t.steps[0].char).toBe("é");
    expect(toyHashValue("é")).toBe(t.value);
  });

  it("finds collisions easily", () => {
    const { matches, tried } = findToyCollisions("cat", { limit: 5 });
    expect(matches).toHaveLength(5);
    expect(tried).toBeGreaterThan(0);
    for (const m of matches) {
      expect(m).not.toBe("cat");
      expect(toyHash(m)).toBe(toyHash("cat"));
    }
  });
});
