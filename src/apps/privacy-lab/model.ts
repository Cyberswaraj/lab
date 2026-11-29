export const STORY = {
  host: "newsroom.swaraj",
  path: "/stories/river-report",
  headline: "Who tests the river?",
  excerpt: "A volunteer team compares water samples from three bridges. The newsroom publishes its field notes alongside the story.",
  account: "Mira Rao · personal reader account",
} as const;

export const nodes = {
  reader: "Your browser",
  local: "Local network / ISP",
  guard: "Entry guard",
  middle: "Middle relay",
  exit: "Exit relay",
  rendezvous: "Rendezvous relay",
  "service-middle": "Service middle relay",
  "service-guard": "Service entry guard",
  newsroom: "Newsroom",
} as const;
export type NodeId = keyof typeof nodes;
export type Observer = Exclude<NodeId, "reader">;

export const routeIds = ["direct-http", "direct-https", "tor-http", "tor-https", "onion"] as const;
export type RouteId = (typeof routeIds)[number];

type Route = { name: string; address: string; nodes: readonly NodeId[]; note: string };
const direct = ["reader", "local", "newsroom"] as const;
const viaTor = ["reader", "local", "guard", "middle", "exit", "newsroom"] as const;
const routes: Record<RouteId, Route> = {
  "direct-http": {
    name: "Direct HTTP", address: `http://${STORY.host}${STORY.path}`, nodes: direct,
    note: "Plain HTTP: a network observer on the path can read the request and response.",
  },
  "direct-https": {
    name: "Direct HTTPS", address: `https://${STORY.host}${STORY.path}`, nodes: direct,
    note: "TLS protects the contents between browser and newsroom. It does not hide both ends of the connection from the network.",
  },
  "tor-http": {
    name: "Tor + HTTP", address: `http://${STORY.host}${STORY.path}`, nodes: viaTor,
    note: "Tor protects traffic inside the circuit. From the exit to the public site, HTTP is readable.",
  },
  "tor-https": {
    name: "Tor + HTTPS", address: `https://${STORY.host}${STORY.path}`, nodes: viaTor,
    note: "HTTPS stays encrypted through the Tor exit until the data reaches the newsroom.",
  },
  onion: {
    name: "Onion service", address: "Newsroom onion service — mock label only",
    nodes: ["reader", "local", "guard", "middle", "rendezvous", "service-middle", "service-guard", "newsroom"],
    note: "Two Tor circuits meet at a rendezvous relay. Service traffic stays inside Tor and no public exit is used. Discovery and introduction are not shown.",
  },
};

export const routeFor = (id: RouteId): Route => routes[id];

type Visibility = "visible" | "hidden";
type View = {
  source: "reader" | "exit" | "hidden";
  destination: Visibility | "inferable" | "service-ip";
  contents: Visibility;
  account: Visibility | "not-sent";
  detail: string;
};

/** One observer at a time; no traffic analysis, fingerprinting or real connections. */
export function inspect(id: RouteId, observer: Observer, signedIn: boolean): View | undefined {
  if (!routes[id].nodes.includes(observer)) return;
  const isDirect = id === "direct-http" || id === "direct-https";
  const hidden = { source: "hidden", destination: "hidden", contents: "hidden" } as const;
  let view: Omit<View, "account">;
  switch (observer) {
    case "local":
      view = {
        source: "reader",
        destination: isDirect ? (id === "direct-http" ? "visible" : "inferable") : "hidden",
        contents: id === "direct-http" ? "visible" : "hidden",
        detail: isDirect
          ? "This observer sees both network endpoints. With HTTPS, DNS or connection metadata may also reveal the site name, depending on setup."
          : "The network sees a connection to the Tor entry guard in this model, plus timing and traffic volume. It does not directly see the final site.",
      };
      break;
    case "guard":
      view = { ...hidden, source: "reader", detail: "The entry guard sees your IP and the next relay, not the final destination." };
      break;
    case "middle":
    case "service-middle":
      view = { ...hidden, detail: "This relay sees adjacent relays, not the reader, the newsroom endpoint or the request contents." };
      break;
    case "exit":
      view = { ...hidden, destination: "visible", contents: id === "tor-http" ? "visible" : "hidden", detail: id === "tor-http"
        ? "The exit opens the public connection and can read plain HTTP, including account data if sent."
        : "The exit opens the public connection but cannot read the TLS-protected request or response." };
      break;
    case "rendezvous":
      view = { ...hidden, detail: "This relay joins the two circuits and forwards service-encrypted traffic. It does not directly see either endpoint's IP." };
      break;
    case "service-guard":
      view = { ...hidden, destination: "service-ip", detail: "The service’s guard sees the service-side connection IP, but does not learn the onion service label or the reader’s IP from that alone." };
      break;
    case "newsroom":
      view = { source: isDirect ? "reader" : id === "onion" ? "hidden" : "exit", destination: "visible", contents: "visible", detail: signedIn
        ? "Signing in lets the newsroom link this visit to the personal account, even when the reader’s IP is not visible."
        : "The newsroom is the endpoint. It reads the request and knows what it sends back, even when the path to it is encrypted." };
      break;
  }
  return { ...view, account: signedIn ? view.contents : "not-sent" };
}
