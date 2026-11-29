import { describe, expect, it } from "vitest";
import { inspect, routeFor } from "./model";

describe("mock newsroom route model", () => {
  it("contrasts direct HTTP and HTTPS for the local network, not the endpoint", () => {
    expect(routeFor("direct-http").nodes).toEqual(["reader", "local", "newsroom"]);
    expect(inspect("direct-http", "local", false)?.contents).toBe("visible");
    expect(inspect("direct-https", "local", false)?.contents).toBe("hidden");
    expect(inspect("direct-https", "local", false)?.destination).toBe("inferable");
    expect(inspect("direct-https", "newsroom", false)).toMatchObject({ source: "reader", contents: "visible" });
  });

  it("splits source and destination across Tor relays for public sites", () => {
    expect(routeFor("tor-http").nodes).toEqual(["reader", "local", "guard", "middle", "exit", "newsroom"]);
    expect(inspect("tor-http", "local", false)).toMatchObject({ source: "reader", destination: "hidden", contents: "hidden" });
    expect(inspect("tor-http", "guard", false)).toMatchObject({ source: "reader", destination: "hidden", contents: "hidden" });
    expect(inspect("tor-http", "middle", false)).toMatchObject({ source: "hidden", destination: "hidden", contents: "hidden" });
    expect(inspect("tor-http", "exit", false)).toMatchObject({ source: "hidden", destination: "visible", contents: "visible" });
    expect(inspect("tor-https", "exit", false)).toMatchObject({ source: "hidden", destination: "visible", contents: "hidden" });
    expect(inspect("tor-https", "newsroom", false)).toMatchObject({ source: "exit", contents: "visible" });
  });

  it("joins two circuits at a rendezvous with no public exit or resolvable address", () => {
    const route = routeFor("onion");
    expect(route.nodes).toEqual(["reader", "local", "guard", "middle", "rendezvous", "service-middle", "service-guard", "newsroom"]);
    expect(route.address).not.toMatch(/[:/.]/);
    expect(inspect("onion", "exit", false)).toBeUndefined();
    expect(inspect("onion", "rendezvous", false)).toMatchObject({ source: "hidden", destination: "hidden", contents: "hidden" });
    expect(inspect("onion", "service-guard", false)).toMatchObject({ source: "hidden", destination: "service-ip", contents: "hidden" });
    expect(inspect("onion", "newsroom", false)).toMatchObject({ source: "hidden", destination: "visible", contents: "visible" });
  });

  it("reveals the fixed personal account independently of IP visibility", () => {
    expect(inspect("tor-https", "newsroom", false)?.account).toBe("not-sent");
    expect(inspect("tor-https", "newsroom", true)).toMatchObject({ source: "exit", account: "visible" });
    expect(inspect("tor-https", "exit", true)?.account).toBe("hidden");
    expect(inspect("tor-http", "exit", true)?.account).toBe("visible");
    expect(inspect("onion", "newsroom", true)).toMatchObject({ source: "hidden", account: "visible" });
  });
});
