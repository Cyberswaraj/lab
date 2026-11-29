import { describe, expect, it } from "vitest";
import {
  build, compare, environments, inspect, publisherArtifact, releaseSource, run,
} from "./build";

const raw = { freezeTime: false, normalizePath: false };
const pinned = { freezeTime: true, normalizePath: true };

it("compiles a patched print instruction into runnable bytes", () => {
  const bytes = build('print "Namaste, Lab!"', environments[0], pinned);
  expect(bytes).toBeInstanceOf(Uint8Array);
  expect(run(bytes)).toBe("Namaste, Lab!");
  expect(compare(bytes, publisherArtifact()).sameBytes).toBe(false);
});

it.each(['print fetch("/data")', 'print "fine"\nalert(1)', 'print ""', `print "${"a".repeat(81)}"`])(
  "rejects unsupported source: %s", (source) => expect(() => build(source, environments[0], pinned)).toThrow(),
);

it("runs HTML-like strings as literal text and refuses a corrupt artifact", () => {
  const bytes = build('print "<script>throw 1</script>"', environments[0], pinned);
  expect(run(bytes)).toBe("<script>throw 1</script>");
  bytes[4] = 255;
  expect(() => run(bytes)).toThrow();
  expect(() => run(publisherArtifact().subarray(0, -1))).toThrow();
});

describe("rebuilding the publisher release", () => {
  it("produces different bytes but the same output on two untouched workstations", () => {
    const [a, b] = environments.map((env) => build(releaseSource, env, raw));
    expect(inspect(a).epoch).not.toBe(inspect(b).epoch);
    expect(inspect(a).path).not.toBe(inspect(b).path);
    expect(run(a)).toBe(run(b));
    expect(compare(a, b)).toMatchObject({ sameBytes: false, sameSha256: false });
  });

  it.each([{ freezeTime: true, normalizePath: false }, { freezeTime: false, normalizePath: true }])(
    "leaves a mismatch when only one input is fixed: %j", (settings) => {
      const [a, b] = environments.map((env) => build(releaseSource, env, settings));
      expect(compare(a, b)).toMatchObject({ sameBytes: false, sameSha256: false });
      const field = settings.freezeTime ? "epoch" : "path";
      expect(inspect(a)[field]).toBe(inspect(b)[field]);
    },
  );

  it("matches the checked-in publisher bytes and real SHA-256 from both workstations", () => {
    const publisher = publisherArtifact();
    // Independent fixture: SHA-256 of the published LAB v1 byte sequence, checked with Python hashlib.
    const independentDigest = "3616ec5d3ba876fe6c0126ff0a300d1a66295454b851dca3edaac165bd5e5075";
    expect(run(publisher)).toBe("Hello, Lab!");
    for (const env of environments) {
      const rebuilt = build(releaseSource, env, pinned);
      expect(rebuilt).not.toBe(publisher);
      expect(rebuilt).toEqual(publisher);
      expect(compare(rebuilt, publisher)).toEqual({
        leftHash: independentDigest, rightHash: independentDigest, sameBytes: true, sameSha256: true,
      });
    }
  });
});
