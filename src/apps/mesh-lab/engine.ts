/** In-memory teaching model: symmetric links, instant announces, lowest hop count. Not a wire protocol. */
export const nodes = {
  field: { name: "Field Team", role: "endpoint" },
  ridge: { name: "Ridge", role: "transport" },
  repeater: { name: "Repeater", role: "transport" },
  town: { name: "Town", role: "transport" },
  desk: { name: "Shelter Desk", role: "endpoint" },
} as const;
export type NodeId = keyof typeof nodes;
export const endpoints = ["field", "desk"] as const;
export type Endpoint = typeof endpoints[number];

export const links = {
  "field-lan": { ends: ["field", "ridge"], medium: "Local Wi-Fi" },
  uplink: { ends: ["ridge", "town"], medium: "Internet uplink" },
  "ridge-radio": { ends: ["ridge", "repeater"], medium: "LoRa radio" },
  "town-radio": { ends: ["repeater", "town"], medium: "LoRa radio" },
  "desk-lan": { ends: ["town", "desk"], medium: "Local Wi-Fi" },
} as const satisfies Record<string, { ends: readonly [NodeId, NodeId]; medium: string }>;
export type LinkId = keyof typeof links;
const linkIds = Object.keys(links) as LinkId[];
export const nodeIds = Object.keys(nodes) as NodeId[];

type Route = { next: NodeId; link: LinkId; hops: number };
type Routes = Record<NodeId, Partial<Record<Endpoint, Route>>>;
type Network = { down: readonly LinkId[]; announced: readonly Endpoint[]; routes: Routes };

const otherEnd = (link: LinkId, node: NodeId) => {
  const [a, b] = links[link].ends;
  return a === node ? b : b === node ? a : undefined;
};

function learn(down: Network["down"], announced: Network["announced"]): Routes {
  const routes: Routes = { field: {}, ridge: {}, repeater: {}, town: {}, desk: {} };
  for (const origin of announced) {
    // Flood outwards from the destination. Each listener learns to send back via the neighbor it heard.
    const pending: NodeId[] = [origin];
    for (const current of pending) {
      for (const link of linkIds) {
        const neighbor = otherEnd(link, current);
        if (!neighbor || neighbor === origin || down.includes(link) || routes[neighbor][origin]) continue;
        routes[neighbor][origin] = { next: current, link, hops: (routes[current][origin]?.hops ?? 0) + 1 };
        if (nodes[neighbor].role === "transport") pending.push(neighbor);
      }
    }
  }
  return routes;
}

export function routeTo({ routes, down }: Network, from: Endpoint, to: Endpoint): LinkId[] | undefined {
  if (from === to) return undefined;
  const path: LinkId[] = [];
  let current: NodeId = from;
  const seen = new Set<NodeId>();
  while (current !== to) {
    const route: Route | undefined = routes[current][to];
    if (seen.has(current) || !route || down.includes(route.link) ||
        otherEnd(route.link, current) !== route.next || (current !== from && nodes[current].role !== "transport")) return undefined;
    seen.add(current);
    path.push(route.link);
    current = route.next;
  }
  return path;
}

export const createMesh = (): Network => ({ down: [], announced: [], routes: learn([], []) });

export function announce(mesh: Network, origin: Endpoint): Network {
  const announced = mesh.announced.includes(origin) ? mesh.announced : [...mesh.announced, origin];
  return { ...mesh, announced, routes: learn(mesh.down, announced) };
}

export function setLink(mesh: Network, link: LinkId, up: boolean): Network {
  if (up === !mesh.down.includes(link)) return mesh;
  const down = up ? mesh.down.filter((id) => id !== link) : [...mesh.down, link];
  // Refresh previous announcements instantly on topology changes, discarding stale routes.
  return { ...mesh, down, routes: learn(down, mesh.announced) };
}
