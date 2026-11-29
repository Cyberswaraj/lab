import { useEffect, useId, useReducer, useState } from "react";
import { os } from "../../os/api";
import { Badge, Button, Field, Input, Select } from "../../os/ui/kit";
import { endpoints, links, nodeIds, nodes, routeTo, type Endpoint, type LinkId, type NodeId } from "./engine";
import { createMessenger, dispatch, messageLimit, type Message } from "./messenger";

const positions: Record<NodeId, readonly [number, number]> = {
  field: [72, 72], ridge: [215, 72], town: [485, 72], desk: [628, 72], repeater: [350, 160],
};
const linkIds = Object.keys(links) as LinkId[];
const trace = (from: NodeId, path: readonly LinkId[]) => {
  const via = path.reduce<NodeId[]>((result, link) => {
    const [a, b] = links[link].ends;
    return [...result, result.at(-1) === a ? b : a];
  }, [from]);
  return via.map((id) => nodes[id].name).join(" → ");
};

function Topology({ down, path, from }: { down: readonly LinkId[]; path?: LinkId[]; from: Endpoint }) {
  const title = useId();
  const description = useId();
  return <svg viewBox="0 0 700 216" className="mesh-map" role="img" aria-labelledby={title} aria-describedby={description}>
    <title id={title}>Mesh topology</title>
    <desc id={description}>Field Team and Shelter Desk are endpoints. Ridge, Repeater and Town forward packets. {path ? `Current route: ${trace(from, path)}.` : "No current forwarding path."}</desc>
    {linkIds.map((link) => {
      const [a, b] = links[link].ends;
      const [[x1, y1], [x2, y2]] = [positions[a], positions[b]];
      const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
      const broken = down.includes(link);
      return <g className={broken ? "mesh-link is-down" : path?.includes(link) ? "mesh-link is-route" : "mesh-link"} key={link}>
        <line x1={x1} y1={y1} x2={x2} y2={y2} />
        {broken && <text className="mesh-break" x={mx} y={my + 7}>×</text>}
        <text x={mx + (link === "ridge-radio" ? -14 : link === "town-radio" ? 14 : 0)} y={my + (link.endsWith("radio") ? 26 : -14)}>
          {links[link].medium.replace("Local ", "")}
        </text>
      </g>;
    })}
    {nodeIds.map((id) => {
      const node = nodes[id];
      const [x, y] = positions[id];
      return <g key={id} transform={`translate(${x} ${y})`} className={`mesh-node is-${node.role}`}>
        {node.role === "transport" ? <path d="M0 -10 10 0 0 10 -10 0 Z" /> : <circle r="9" />}
        <text y="29">{node.name}</text>
      </g>;
    })}
  </svg>;
}

function OutboxRow({ message, announced }: { message: Message; announced: readonly Endpoint[] }) {
  return <li>
    <div className="mesh-message-head">
      <span><code>#{message.id}</code> {nodes[message.from].name} → {nodes[message.to].name}</span>
      <Badge tone={message.status === "queued" ? "highlight" : "ok"}>
        {message.status === "queued" ? "Queued at sender" : message.deferred ? "Delivered after retry" : "Delivered"}
      </Badge>
    </div>
    <p>{message.text}</p>
    {message.status === "delivered" ? <small>
      <strong>{message.path.includes("uplink") ? "Internet uplink" : "LoRa route"}</strong>{" · "}{trace(message.from, message.path)}
    </small> : <small>{announced.includes(message.to) ? "Waiting for a path across the partition." : "Waiting for a destination announcement."}</small>}
  </li>;
}

export function MeshApp() {
  const [app, act] = useReducer(dispatch, undefined, createMessenger);
  const [from, setFrom] = useState<Endpoint>("field");
  const [text, setText] = useState("");
  const to = from === "field" ? "desk" : "field";
  const { network, outbox, evidence } = app;
  const path = routeTo(network, from, to);
  const next = network.routes[from][to];
  const uplinkDown = network.down.includes("uplink");
  const radioDown = network.down.includes("ridge-radio");
  const routeStatus = path ? `${path.length} hops · Forwarding path` : network.announced.includes(to) ? "No path across the partition" : "Destination not announced yet";

  // Keep progress evidence available if an action was completed before the drill step was open.
  useEffect(() => {
    for (const name of evidence) os.emit({ type: "custom", name: `mesh:${name}` });
  }, [evidence]);

  return <div className="mesh-lab">
    <header className="mesh-header">
      <div><p className="mesh-kicker">Browser simulation</p><h2>Mesh Lab</h2></div>
      <Button size="sm" variant="ghost" onClick={() => { act({ type: "reset" }); setText(""); setFrom("field"); }}>Reset simulation</Button>
    </header>
    <figure className="mesh-topology">
      <Topology down={network.down} path={path} from={from} />
      <figcaption><span>○ Endpoint · originates or receives</span><span>◇ Transport · forwards</span><span className="mesh-legend-route">━ Learned path</span></figcaption>
    </figure>
    <div className="mesh-controls" role="group" aria-label="Simulated link controls">
      <Button size="sm" onClick={() => act({ type: "link", link: "uplink", up: uplinkDown })}>{uplinkDown ? "Restore internet uplink" : "Cut internet uplink"}</Button>
      <Button size="sm" onClick={() => act({ type: "link", link: "ridge-radio", up: radioDown })}>{radioDown ? "Restore ridge radio" : "Cut ridge radio"}</Button>
      <Badge tone={uplinkDown && radioDown ? "bad" : uplinkDown ? "highlight" : "neutral"}>{uplinkDown && radioDown ? "Partitioned" : uplinkDown ? "Internet down" : radioDown ? "Radio crossing down" : "Both crossings up"}</Badge>
    </div>
    <div className="mesh-panels">
      <section aria-label="Routing">
        <h3>Routing</h3>
        <Field label="Sender"><Select value={from} onChange={(e) => setFrom(e.target.value as Endpoint)}>
          {endpoints.map((id) => <option key={id} value={id}>{nodes[id].name}</option>)}
        </Select></Field>
        <p className="mesh-destination">Destination: <strong>{nodes[to].name}</strong></p>
        <Button size="sm" onClick={() => act({ type: "announce", origin: to })}>Announce {nodes[to].name}</Button>
        <div className="mesh-route-state" role="status">
          <strong>{routeStatus}</strong>
          {path && next && <small>Next hop: {nodes[next.next].name} · {trace(from, path)}</small>}
        </div>
      </section>
      <section aria-label="Message outbox">
        <h3>Message outbox</h3>
        <form onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; act({ type: "send", from, to, text }); setText(""); }}>
          <Field label="Message text"><Input value={text} maxLength={messageLimit} placeholder="e.g. Water arrived safely" onChange={(e) => setText(e.target.value)} /></Field>
          <Button type="submit" size="sm" variant="primary" disabled={!text.trim()}>Send message</Button>
        </form>
        <div aria-live="polite" aria-relevant="additions text">
          {outbox.length ? <ol className="mesh-outbox" aria-label="Messages">
            {outbox.map((message) => <OutboxRow key={message.id} message={message} announced={network.announced} />)}
          </ol> : <p className="mesh-empty">No messages yet. Queued messages stay with the sending app until it can retry.</p>}
        </div>
      </section>
    </div>
    <p className="mesh-limits">No real network or radio traffic. This session’s outbox is cleared when the app closes.</p>
  </div>;
}
