import { useEffect, useState } from "react";
import { os } from "../../os/api";
import type { SiteManifest, SiteProps } from "../../os/types";
import { personalPrice, rupees } from "../../privacy/adnet";
import { useCurrentAdProfile, useTrackerTag } from "../../privacy/ui";
import "./bazaar.css";

/*
 * bazaar.swaraj: an online shop that buys AdNet segments and sets prices per visitor.
 * The "lab x-ray" panel shows what a real shop would never show: which segments moved the price.
 */

const BASE = 3000;

function Product() {
  const { tracked, done } = useTrackerTag("bazaar.swaraj/starfall");
  const ad = useCurrentAdProfile();
  const quote = personalPrice(BASE, tracked ? ad.profile : null);
  const [xray, setXray] = useState(false);
  const personalised = quote.factors.length > 0;

  useEffect(() => {
    if (!done) return;
    os.emit({ type: "custom", name: "privacy:price", data: { price: quote.price, base: quote.base, personalised, tracked } });
  }, [done]); // once per page load, after the tracker ran

  return (
    <main className="bazaar-product">
      <div className="bazaar-cover" aria-hidden="true"><span>STARFALL</span><small>ODYSSEY</small></div>
      <div className="bazaar-info">
        <h1>Starfall Odyssey</h1>
        <p className="bazaar-sub">PlayStation · Digital code</p>
        <p className="bazaar-price" aria-label="Price">{rupees(quote.price)}</p>
        <p className="bazaar-note">Inclusive of all taxes. Price valid for this visit only.</p>
        <button type="button" className="bazaar-buy" onClick={() => os.notify("This is a pretend shop: nothing was bought.")}>Buy now</button>
        <section className="bazaar-xray">
          <button type="button" onClick={() => setXray((x) => !x)} aria-expanded={xray}>
            <span className="bazaar-xray-tag">LAB X-RAY</span> {xray ? "Hide" : "Show"} how this price was set
          </button>
          {xray && (
            <div>
              <p>A real shop doesn’t show this. In the lab you can see it:</p>
              <ul>
                <li>Starting price: <b>{rupees(quote.base)}</b></li>
                {!tracked && <li>The AdNet tracker was blocked, so the shop knew nothing about you.</li>}
                {tracked && !personalised && <li>AdNet had no useful segments for this browser yet.</li>}
                {quote.factors.map((f) => (
                  <li key={f.label}>
                    +{f.pct}% for AdNet segment <b>{f.label}</b>: {f.why}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function Bazaar({ path }: SiteProps) {
  const p = path.split(/[?#]/)[0];
  return (
    <div className="bazaar">
      <header className="bazaar-head">
        <a href="/" className="bazaar-brand">bazaar<span>.</span></a>
        <span>Free delivery on everything*</span>
      </header>
      {p === "/starfall" ? <Product /> : (
        <main className="bazaar-home">
          <h1>Trending now</h1>
          <a href="/starfall" className="bazaar-tile">
            <span className="bazaar-cover bazaar-cover-small" aria-hidden="true"><span>STARFALL</span></span>
            <span><strong>Starfall Odyssey</strong><br /><small>See today’s price</small></span>
          </a>
        </main>
      )}
      <footer className="bazaar-foot">*Fictional shop inside the lab. Nothing is sold.</footer>
    </div>
  );
}

const site: SiteManifest = {
  host: "bazaar.swaraj",
  title: "Bazaar",
  favicon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M4 8h16l-1.5 11h-13zM9 8a3 3 0 0 1 6 0" /></svg>,
  component: Bazaar,
};

export default site;
