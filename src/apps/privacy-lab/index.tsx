import { useState } from "react";
import { os } from "../../os/api";
import type { AppManifest } from "../../os/types";
import { inspect, nodes, routeFor, routeIds, STORY, type Observer, type RouteId } from "./model";
import "./privacy-lab.css";

function PrivacyLab() {
  const [routeId, setRouteId] = useState<RouteId>("direct-http");
  const [observer, setObserver] = useState<Observer | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const route = routeFor(routeId);
  const view = observer ? inspect(routeId, observer, signedIn) : undefined;
  const visit = (id: RouteId) => {
    if (id === routeId) return;
    setRouteId(id);
    setObserver(null);
    setSignedIn(false); // A new comparison starts with a fresh mock visit.
  };
  const recordView = (next: Observer, accountUsed: boolean) => {
    os.emit({ type: "custom", name: `privacy:inspect:${routeId}:${next}:${accountUsed ? "signed-in" : "signed-out"}` });
  };
  const observe = (next: Observer) => {
    setObserver(next);
    recordView(next, signedIn);
  };
  const toggleAccount = () => {
    const accountUsed = !signedIn;
    setSignedIn(accountUsed);
    if (observer) recordView(observer, accountUsed);
  };

  return (
    <main className="privacy-lab">
      <header className="privacy-header">
        <span className="privacy-tag">LOCAL SIMULATION</span>
        <h2>Follow the request</h2>
        <p>No real browsing, Tor connection, or anonymity protection. Addresses below are examples, not links.</p>
      </header>
      <section className="privacy-control" aria-labelledby="privacy-route">
        <h3 id="privacy-route">01 / Choose a route</h3>
        <div className="privacy-modes" role="group" aria-label="Route">
          {routeIds.map((id) => (
            <button key={id} type="button" aria-pressed={id === routeId} onClick={() => visit(id)}>{routeFor(id).name}</button>
          ))}
        </div>
        <p className="privacy-address" aria-label="Simulated address">{route.address}</p>
      </section>
      <div className="privacy-workspace">
        <section className="privacy-circuit" aria-labelledby="privacy-circuit">
          <h3 id="privacy-circuit">02 / Inspect the path</h3>
          <p>{route.note}</p>
          <ol className="privacy-path" aria-label="Modeled path from reader to newsroom">
            {route.nodes.map((id) => (
              <li key={id}>
                {id === "reader" ? <span>{nodes[id]}</span> : (
                  <button type="button" aria-pressed={id === observer} onClick={() => observe(id)}>{nodes[id]}</button>
                )}
              </li>
            ))}
          </ol>
        </section>
        <section className="privacy-observer" aria-label="Observer view" aria-live="polite" aria-atomic="true">
          {view && observer ? (
            <>
              <h4>{nodes[observer]} sees</h4>
              <p>{view.detail}</p>
              <dl>
                <div><dt>Reader IP</dt><dd>{view.source === "reader" ? "Reader’s IP is visible" : view.source === "exit" ? "Exit IP instead of reader IP" : "Reader’s IP is not visible"}</dd></div>
                <div><dt>Destination</dt><dd>{({ visible: "Newsroom is known", inferable: "Site IP visible; hostname may be inferred", hidden: "Newsroom is not directly visible", "service-ip": "Service-side IP visible; onion identity unknown" })[view.destination]}</dd></div>
                <div><dt>Request and response</dt><dd>{view.contents === "visible" ? "Readable by this observer" : "Encrypted to this observer"}</dd></div>
                <div><dt>Personal account</dt><dd>{view.account === "visible" ? STORY.account : view.account === "hidden" ? "Account identifier encrypted to this observer" : "No account identifier sent"}</dd></div>
              </dl>
            </>
          ) : <p>Select an observer above to see what it can learn from this visit.</p>}
        </section>
        <article className="privacy-news" aria-labelledby="privacy-story">
          <span className="privacy-tag">FICTIONAL NEWSROOM</span>
          <p className="privacy-masthead">newsroom.swaraj</p>
          <h3 id="privacy-story">{STORY.headline}</h3>
          <p>{STORY.excerpt}</p>
          <div className="privacy-account">
            <p aria-live="polite">{signedIn ? `Signed in as ${STORY.account}.` : "Reading without an account."}</p>
            <button type="button" onClick={toggleAccount}>{signedIn ? "Sign out of mock account" : "Use mock personal account"}</button>
            <p className="privacy-account-note">Fixed fictional identity. No credentials or real login. Switching routes starts a fresh visit.</p>
          </div>
        </article>
      </div>
      <footer className="privacy-limit">The model isolates one observer at a time. It does not model traffic correlation, browser fingerprinting, or device compromise.</footer>
    </main>
  );
}

const app: AppManifest = {
  id: "privacy-lab",
  name: "Privacy Lab",
  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M6 6l12 6-12 6" /><circle cx="5" cy="6" r="2.6" fill="var(--surface)" /><circle cx="5" cy="18" r="2.6" fill="var(--surface)" /><circle cx="19" cy="12" r="2.6" fill="var(--surface)" /></svg>,
  component: PrivacyLab,
  defaultSize: { width: 730, height: 760 },
  singleInstance: true,
  order: 86,
};

export default app;
