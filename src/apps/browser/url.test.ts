import { describe, expect, it } from "vitest";
import { displayUrl, parseUrl } from "./url";

describe("parseUrl", () => {
  it("canonicalizes old workshop links without changing the path, query or fragment", () => {
    expect(parseUrl("https://PIGEON.lab/download?os=android#verify")).toEqual({
      kind: "lab", host: "pigeon.swaraj", path: "/download?os=android#verify", href: "http://pigeon.swaraj/download?os=android#verify",
    });
    expect(parseUrl("http://elsewhere.lab/").kind).toBe("outside");
    expect(parseUrl("https://lab.cyberswaraj.org/").kind).toBe("outside");
  });
  it("accepts bare hosts, paths and schemes", () => {
    expect(parseUrl("pigeon.swaraj")).toEqual({ kind: "lab", host: "pigeon.swaraj", path: "/", href: "http://pigeon.swaraj/" });
    expect(parseUrl("  Pigeon.SWARAJ/download?os=android ")).toMatchObject({ host: "pigeon.swaraj", path: "/download?os=android" });
    expect(parseUrl("https://keys.swaraj/search?q=x")).toMatchObject({ host: "keys.swaraj", path: "/search?q=x" });
    expect(parseUrl("http://start.swaraj")).toMatchObject({ host: "start.swaraj", path: "/" });
    expect(parseUrl("keys.swaraj?q=a")).toMatchObject({ host: "keys.swaraj", path: "/?q=a" });
  });

  it("resolves relative links against the current page", () => {
    const base = { host: "pigeon.swaraj", path: "/download" };
    expect(parseUrl("/verify", base)).toMatchObject({ host: "pigeon.swaraj", path: "/verify" });
    expect(parseUrl("?x=1", base)).toMatchObject({ path: "/download?x=1" });
  });

  it("knows magnet links and outside sites", () => {
    expect(parseUrl("magnet:?xt=urn:btih:abc").kind).toBe("magnet");
    expect(parseUrl("google.com")).toMatchObject({ kind: "outside", host: "google.com" });
    expect(parseUrl("https://example.org/x")).toMatchObject({ kind: "outside", host: "example.org" });
    expect(parseUrl("hello world").kind).toBe("outside");
    expect(parseUrl("").kind).toBe("empty");
  });

  it("displays without scheme", () => {
    expect(displayUrl("http://pigeon.swaraj/")).toBe("pigeon.swaraj");
    expect(displayUrl("http://pigeon.swaraj/download")).toBe("pigeon.swaraj/download");
  });
});
