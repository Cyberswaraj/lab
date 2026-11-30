import { useEffect, useRef, useState } from "react";
import { os, useProfile } from "../../os/api";
import { clearCookies, setBlocking, useAdnet, userState } from "../../privacy/adnet";

/** Toolbar shield: block trackers (like uBlock Origin or Brave Shields) and clear cookies. Changes apply on the next page load. */
export function Shield({ onChanged }: { onChanged(): void }) {
  const profile = useProfile();
  const { blocking, cookie } = useAdnet((s) => userState(s, profile.id));
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => {
      document.removeEventListener("mousedown", close);
    };
  }, [open]);

  const toggle = () => {
    setBlocking(profile.id, !blocking);
    os.emit({ type: "custom", name: "privacy:blocking", data: { on: !blocking } });
    onChanged();
  };
  const clear = () => {
    const had = !!cookie;
    clearCookies(profile.id);
    os.emit({ type: "custom", name: "privacy:cookies-cleared", data: { had } });
    os.notify(had ? "Cookies cleared. Sites see a new, unknown browser." : "There were no tracker cookies to clear.", { kind: "success" });
    onChanged();
  };

  return (
    <div className="browser-shield-wrap" ref={ref}>
      <button
        type="button"
        className={`browser-btn browser-shield${blocking ? " is-on" : ""}${open ? " is-active" : ""}`}
        title={blocking ? "Tracker blocking: on" : "Tracker blocking: off"}
        aria-label="Privacy shield"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" />
          {blocking && <path d="M8.5 12l2.5 2.5 4.5-5" strokeLinecap="round" />}
        </svg>
      </button>
      {open && (
        <div className="browser-shield-panel" role="dialog" aria-label="Privacy shield">
          <label className="browser-shield-row">
            <input type="checkbox" checked={blocking} onChange={toggle} />
            <span>
              <strong>Block trackers</strong>
              <small>Stops pages from loading adnet.swaraj, the lab’s ad tracker.</small>
            </span>
          </label>
          <button type="button" className="browser-shield-clear" onClick={clear}>Clear cookies and site data</button>
          <p>Tracker cookie: {cookie ? <code>{cookie}</code> : "none"}</p>
        </div>
      )}
    </div>
  );
}
