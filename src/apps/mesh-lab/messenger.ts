import { announce, createMesh, routeTo, setLink, type Endpoint, type LinkId } from "./engine";

export type Evidence = "discovered" | "uplink-delivery" | "off-grid" | "partition-queued" | "partition-recovered";
type Envelope = { id: number; from: Endpoint; to: Endpoint; text: string };
export type Message = Envelope & (
  | { status: "queued"; reason: "partition" | "undiscovered" }
  | { status: "delivered"; deferred: boolean; path: LinkId[] }
);

type Messenger = {
  network: ReturnType<typeof createMesh>;
  outbox: readonly Message[];
  evidence: readonly Evidence[];
};
type Action =
  | { type: "announce"; origin: Endpoint }
  | { type: "link"; link: LinkId; up: boolean }
  | ({ type: "send" } & Omit<Envelope, "id">)
  | { type: "reset" };

export const messageLimit = 240;
export const createMessenger = (): Messenger => ({ network: createMesh(), outbox: [], evidence: [] });

export function dispatch(app: Messenger, action: Action): Messenger {
  if (action.type === "reset") return createMessenger();
  const evidence = new Set(app.evidence);
  if (action.type === "send") {
    const { from, to } = action;
    const text = action.text.trim();
    if (from === to || !text || text.length > messageLimit) return app;
    const envelope = { from, to, text, id: app.outbox.length + 1 };
    const path = routeTo(app.network, from, to);
    let message: Message;
    if (path) {
      message = { ...envelope, status: "delivered", deferred: false, path };
      if (path.includes("uplink")) evidence.add("uplink-delivery");
      if (app.network.down.includes("uplink") && path.includes("ridge-radio") && path.includes("town-radio")) evidence.add("off-grid");
    } else {
      const reason = app.network.announced.includes(to) ? "partition" : "undiscovered";
      if (reason === "partition" && app.network.down.includes("uplink") && app.network.down.includes("ridge-radio")) evidence.add("partition-queued");
      message = { ...envelope, status: "queued", reason };
    }
    return { ...app, outbox: [...app.outbox, message], evidence: [...evidence] };
  }

  const network = action.type === "announce" ? announce(app.network, action.origin) : setLink(app.network, action.link, action.up);
  if (network === app.network) return app;
  if (action.type === "announce" && routeTo(network, action.origin === "desk" ? "field" : "desk", action.origin)) evidence.add("discovered");

  // Only the sending app retains payloads. On network changes it retries undelivered envelopes in order.
  const outbox = app.outbox.map((message): Message => {
    if (message.status === "delivered") return message;
    const { reason, from, to, text, id } = message;
    const path = routeTo(network, from, to);
    if (!path) return message;
    if (reason === "partition" && network.down.includes("uplink") && path.includes("ridge-radio") && path.includes("town-radio")) evidence.add("partition-recovered");
    return { id, from, to, text, status: "delivered", deferred: true, path };
  });
  return { network, outbox, evidence: [...evidence] };
}
