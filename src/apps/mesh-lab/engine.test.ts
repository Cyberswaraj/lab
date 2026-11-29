import { describe, expect, it } from "vitest";
import { announce, createMesh, routeTo, setLink } from "./engine";
import { createMessenger, dispatch } from "./messenger";

describe("mesh announcements", () => {
  it("learns a destination from its announcement, one next hop at a time", () => {
    const fresh = createMesh();
    expect(routeTo(fresh, "field", "desk")).toBeUndefined();
    const mesh = announce(fresh, "desk");
    expect(mesh.routes.field.desk).toEqual({ next: "ridge", link: "field-lan", hops: 3 });
    expect(mesh.routes.ridge.desk).toEqual({ next: "town", link: "uplink", hops: 2 });
    expect(routeTo(mesh, "field", "desk")).toEqual(["field-lan", "uplink", "desk-lan"]);
    expect(routeTo(mesh, "desk", "field")).toBeUndefined();
    expect(fresh.routes.field.desk).toBeUndefined();
  });

  it("relearns the route over radio when the internet uplink is cut", () => {
    const mesh = setLink(announce(createMesh(), "desk"), "uplink", false);
    expect(routeTo(mesh, "field", "desk")).toEqual(["field-lan", "ridge-radio", "town-radio", "desk-lan"]);
  });

  it("cannot learn or retain a cross-partition route with both crossings down", () => {
    const partition = setLink(setLink(announce(createMesh(), "desk"), "uplink", false), "ridge-radio", false);
    expect(partition.routes.field.desk).toBeUndefined();
    expect(partition.routes.ridge.desk).toBeUndefined();
    expect(partition.routes.town.desk?.next).toBe("desk");
    expect(routeTo(announce(partition, "desk"), "field", "desk")).toBeUndefined();
  });
});

describe("messenger outbox", () => {
  const send = (text: string) => ({ type: "send", from: "field", to: "desk", text }) as const;
  const toggle = (link: "uplink" | "ridge-radio", up: boolean) => ({ type: "link", link, up }) as const;

  it("records a real delivery path after a loss of internet, not just a successful send click", () => {
    let app = dispatch(createMessenger(), { type: "announce", origin: "desk" });
    app = dispatch(app, toggle("uplink", false));
    app = dispatch(app, send("Weather clear"));
    expect(app.outbox[0]).toMatchObject({ status: "delivered", deferred: false, path: ["field-lan", "ridge-radio", "town-radio", "desk-lan"] });
    expect(app.evidence).toContain("off-grid");
  });

  it("holds messages at the sender until a path returns, then delivers each original message once", () => {
    let app = dispatch(createMessenger(), { type: "announce", origin: "desk" });
    app = dispatch(dispatch(app, toggle("uplink", false)), toggle("ridge-radio", false));
    app = dispatch(dispatch(app, send("First")), send("Second"));
    expect(app.outbox.map((m) => m.status)).toEqual(["queued", "queued"]);
    expect(app.evidence).toContain("partition-queued");
    const retry = dispatch(app, { type: "announce", origin: "desk" });
    expect(retry.outbox).toEqual(app.outbox);
    const restored = dispatch(retry, toggle("ridge-radio", true));
    expect(restored.outbox).toEqual(app.outbox.map((m) => ({
      id: m.id, from: m.from, to: m.to, text: m.text,
      status: "delivered", deferred: true, path: ["field-lan", "ridge-radio", "town-radio", "desk-lan"],
    })));
    expect(restored.evidence).toContain("partition-recovered");
    expect(dispatch(restored, toggle("uplink", true)).outbox).toEqual(restored.outbox);
  });

  it("does not credit a partition for a destination that simply has not announced", () => {
    const app = dispatch(createMessenger(), send("Not discovered yet"));
    expect(app.outbox[0]?.status).toBe("queued");
    expect(app.evidence).not.toContain("partition-queued");
    expect(dispatch(app, { type: "announce", origin: "desk" }).outbox[0]?.status).toBe("delivered");
    expect(dispatch(app, send("   "))).toBe(app);
    expect(dispatch(app, { ...send("Loopback"), to: "field" })).toBe(app);
  });
});
