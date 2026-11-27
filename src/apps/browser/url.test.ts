import { describe, expect, it } from "vitest";
import { displayUrl, parseUrl } from "./url";

describe("parseUrl", () => {
  it("accepts bare hosts, paths and schemes", () => {
    expect(parseUrl("pigeon.lab")).toEqual({ kind: "lab", host: "pigeon.lab", path: "/", href: "http://pigeon.lab/" });
    expect(parseUrl("  Pigeon.LAB/download?os=android ")).toMatchObject({ host: "pigeon.lab", path: "/download?os=android" });
    expect(parseUrl("https://keys.lab/search?q=x")).toMatchObject({ host: "keys.lab", path: "/search?q=x" });
    expect(parseUrl("http://start.lab")).toMatchObject({ host: "start.lab", path: "/" });
    expect(parseUrl("keys.lab?q=a")).toMatchObject({ host: "keys.lab", path: "/?q=a" });
  });

  it("resolves relative links against the current page", () => {
    const base = { host: "pigeon.lab", path: "/download" };
    expect(parseUrl("/verify", base)).toMatchObject({ host: "pigeon.lab", path: "/verify" });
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
    expect(displayUrl("http://pigeon.lab/")).toBe("pigeon.lab");
    expect(displayUrl("http://pigeon.lab/download")).toBe("pigeon.lab/download");
  });
});
