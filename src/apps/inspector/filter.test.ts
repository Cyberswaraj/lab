import { describe, expect, it } from "vitest";
import { npubEncode, noteEncode } from "../../nostr/nip19";
import { filterToForm, formToFilter, fromLocalInput, parseEventId, parseFilterJson, parsePubkey, toLocalInput, EMPTY_FORM } from "./filter";

const PK = "3bf0c63fcb93463407af97a5e5ee64fa883d107ef9e558472c4eb9aaaefa459d";
const ID = "a".repeat(64);

describe("inspector filters", () => {
  it("builds a NIP-01 filter from the form", () => {
    const since = toLocalInput(1_700_000_000);
    const f = formToFilter({ ...EMPTY_FORM, kinds: [1, 7], authors: [PK], t: ["nostr"], since, limit: "5" });
    expect(f).toEqual({ kinds: [1, 7], authors: [PK], "#t": ["nostr"], since: fromLocalInput(since), limit: 5 });
    expect(Math.abs(f.since! - 1_700_000_000)).toBeLessThan(60);
  });

  it("round-trips back into the form", () => {
    const f = formToFilter({ ...EMPTY_FORM, kinds: [0], authors: [PK], limit: "" });
    expect(formToFilter(filterToForm(f)!)).toEqual(f);
    expect(filterToForm({ search: "x" })).toBeUndefined();
  });

  it("accepts npub/note and hex", () => {
    expect(parsePubkey(npubEncode(PK))).toBe(PK);
    expect(parsePubkey(PK.toUpperCase())).toBe(PK);
    expect(parseEventId(noteEncode(ID))).toBe(ID);
    expect(parseEventId("nope")).toBeUndefined();
  });

  it("validates JSON filters with friendly errors", () => {
    expect(parseFilterJson(`{"kinds":[1],"limit":3}`)).toEqual({ filters: [{ kinds: [1], limit: 3 }], errors: [] });
    expect(parseFilterJson(`[{"kinds":[1]},{"#t":["a"]}]`).filters).toHaveLength(2);
    expect(parseFilterJson(`{"kinds":[1]`).errors[0]).toMatch(/Not valid JSON/);
    expect(parseFilterJson(`{"authors":["npub1xyz"]}`).errors[0]).toMatch(/hex/);
    expect(parseFilterJson(`{"kind":[1]}`).errors[0]).toMatch(/unknown field "kind"/);
    expect(parseFilterJson(`{"limit":-1}`).errors[0]).toMatch(/whole number/);
    expect(parseFilterJson(`[]`).errors).toHaveLength(1);
  });
});
