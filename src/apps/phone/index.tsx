import { useEffect, useState } from "react";
import { PROTEST_PHOTO_BASE64, PROTEST_PHOTO_NAME } from "../../content/privacy/photo";
import { os, useProfile } from "../../os/api";
import type { AppManifest, AppProps } from "../../os/types";
import { PHONE_APPS, PRIVATE_DNS, phoneOf, updatePhone, usePhone, type PhoneAppId, type PhoneState, type PrivateDns } from "./store";
import "./phone.css";

/*
 * Phone: a simulated Android-style phone for Privacy 101. Settings, an app store with private alternatives,
 * WhatsApp's backup setting, web-app shortcuts, and a Gallery whose photo (with real EXIF metadata) can be sent to
 * the lab computer. Every change emits `phone:state` with the full state so lessons check the result, not a click.
 */

type Screen = { name: "home" } | { name: "settings" } | { name: "store" } | { name: "app"; app: PhoneAppId } | { name: "web"; site: string };

const emitState = (state: PhoneState) => os.emit({ type: "custom", name: "phone:state", data: state });

function Toggle({ label, hint, on, onChange, disabled }: { label: string; hint?: string; on: boolean; onChange(v: boolean): void; disabled?: boolean }) {
  return (
    <label className={`phone-row${disabled ? " is-disabled" : ""}`}>
      <span className="phone-row-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" className="phone-switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function PhoneApp({ setTitle }: AppProps) {
  const profile = useProfile();
  const state = usePhone((s) => phoneOf(s, profile.id));
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const set = (patch: (p: PhoneState) => Partial<PhoneState>) => emitState(updatePhone(profile.id, patch));

  useEffect(() => {
    setTitle("Phone (simulated)");
    emitState(phoneOf(usePhone.getState(), profile.id));
  }, [profile.id, setTitle]);

  const home = () => setScreen({ name: "home" });
  const back = <button type="button" className="phone-back" onClick={home}>‹ Home</button>;

  let body;
  if (screen.name === "home") {
    body = (
      <div className="phone-home">
        <div className="phone-grid">
          {state.installed.map((id) => (
            <button type="button" key={id} className="phone-icon" onClick={() => setScreen({ name: "app", app: id })}>
              <span className="phone-tile" aria-hidden="true" style={{ background: PHONE_APPS[id].colour }}>{PHONE_APPS[id].name[0]}</span>
              <span>{PHONE_APPS[id].name}</span>
            </button>
          ))}
          {state.webApps.map((site) => (
            <button type="button" key={site} className="phone-icon" onClick={() => setScreen({ name: "web", site })}>
              <span className="phone-tile is-web" aria-hidden="true">www</span>
              <span>{site}</span>
            </button>
          ))}
          <button type="button" className="phone-icon" onClick={() => setScreen({ name: "store" })}>
            <span className="phone-tile is-system" aria-hidden="true">↓</span>
            <span>App Store</span>
          </button>
          <button type="button" className="phone-icon" onClick={() => setScreen({ name: "settings" })}>
            <span className="phone-tile is-system" aria-hidden="true">⚙</span>
            <span>Settings</span>
          </button>
        </div>
      </div>
    );
  } else if (screen.name === "settings") {
    const futo = state.installed.includes("futo");
    body = (
      <div className="phone-page">
        {back}
        <h2>Settings</h2>
        <h3>Network</h3>
        <Toggle label="Airplane mode" hint="Turns off mobile, Wi-Fi and Bluetooth radios." on={state.airplane} onChange={(v) => set(() => ({ airplane: v }))} />
        <Toggle label="Allow 2G" hint="2G has weak or no encryption. Fake cell towers (IMSI catchers) push phones down to it." on={state.allow2g} onChange={(v) => set(() => ({ allow2g: v }))} />
        <label className="phone-row">
          <span className="phone-row-text">
            <span>Private DNS</span>
            <small>Who sees every site name your phone looks up. A filtering resolver also blocks trackers.</small>
          </span>
          <select value={state.privateDns} onChange={(e) => set(() => ({ privateDns: e.target.value as PrivateDns }))}>
            {(Object.keys(PRIVATE_DNS) as PrivateDns[]).map((k) => <option key={k} value={k}>{PRIVATE_DNS[k]}</option>)}
          </select>
        </label>
        <h3>Security</h3>
        <Toggle label="Fingerprint & face unlock" hint="Convenient, but someone can hold the phone to your face or finger." on={state.biometricUnlock} onChange={(v) => set(() => ({ biometricUnlock: v }))} />
        <Toggle label="Lockdown mode" hint="Cuts features attackers often use: link previews, some attachments, unknown connections." on={state.lockdown} onChange={(v) => set(() => ({ lockdown: v }))} />
        <Toggle label="Device encryption" hint="On by default on modern phones: storage is unreadable without your PIN." on disabled onChange={() => {}} />
        <h3>Location</h3>
        <Toggle label="Use location" hint="GPS for maps, and a location tag on every photo you take." on={state.location} onChange={(v) => set(() => ({ location: v }))} />
        <h3>Keyboard</h3>
        <label className="phone-row">
          <span className="phone-row-text">
            <span>Default keyboard</span>
            <small>{futo ? "Pick the keyboard that sees everything you type." : "Install another keyboard from the App Store to switch."}</small>
          </span>
          <select value={state.keyboard} disabled={!futo} onChange={(e) => set(() => ({ keyboard: e.target.value as PhoneState["keyboard"] }))}>
            <option value="gboard" disabled={!state.installed.includes("gboard")}>Gboard</option>
            {futo && <option value="futo">FUTO Keyboard</option>}
          </select>
        </label>
      </div>
    );
  } else if (screen.name === "store") {
    body = (
      <div className="phone-page">
        {back}
        <h2>App Store</h2>
        <p className="phone-muted">Private alternatives to the apps you already use.</p>
        {(Object.keys(PHONE_APPS) as PhoneAppId[]).filter((id) => PHONE_APPS[id].store).map((id) => {
          const a = PHONE_APPS[id];
          const have = state.installed.includes(id);
          return (
            <div key={id} className="phone-store-item">
              <span className="phone-tile" style={{ background: a.colour }}>{a.name[0]}</span>
              <div>
                <strong>{a.name}</strong>
                <small>Instead of {PHONE_APPS[a.replaces!].name}. {a.about}</small>
              </div>
              <button type="button" disabled={have} onClick={() => set((p) => ({ installed: [...p.installed, id] }))}>{have ? "Installed" : "Install"}</button>
            </div>
          );
        })}
      </div>
    );
  } else if (screen.name === "web") {
    body = (
      <div className="phone-page">
        {back}
        <div className="phone-webbar">https://{screen.site}</div>
        <p>The website version, in your browser. It works for scrolling and posting, and the browser keeps it boxed in: no access to your contacts, background location or other apps.</p>
        <button type="button" className="phone-danger" onClick={() => { set((p) => ({ webApps: p.webApps.filter((w) => w !== screen.site) })); home(); }}>Remove shortcut</button>
      </div>
    );
  } else {
    const id = screen.app;
    const a = PHONE_APPS[id];
    const uninstall = () => {
      set((p) => ({ installed: p.installed.filter((x) => x !== id), keyboard: id === "futo" ? "gboard" : p.keyboard }));
      home();
    };
    body = (
      <div className="phone-page">
        {back}
        <div className="phone-app-head">
          <span className="phone-tile" style={{ background: a.colour }}>{a.name[0]}</span>
          <h2>{a.name}</h2>
        </div>
        <p>{a.about}</p>
        {id === "whatsapp" && (
          <>
            <h3>Settings › Chats › Chat backup</h3>
            <Toggle label="End-to-end encrypted backup" hint="Protects the backup with a password or 64-digit key that only you have." on={state.whatsappBackupEncrypted} onChange={(v) => set(() => ({ whatsappBackupEncrypted: v }))} />
          </>
        )}
        {id === "gallery" && (
          <div className="phone-gallery">
            <img className="phone-photo" src={`data:image/jpeg;base64,${PROTEST_PHOTO_BASE64}`} alt="River march: two placards, Save the river and Clean water is a right" />
            <p className="phone-muted">{PROTEST_PHOTO_NAME} · river march, Sunday afternoon</p>
            <button type="button" onClick={() => {
              const path = os.fs.uniqueName(`${os.fs.home()}/Pictures`, PROTEST_PHOTO_NAME);
              os.fs.write(path, Uint8Array.from(atob(PROTEST_PHOTO_BASE64), (c) => c.charCodeAt(0)));
              set(() => ({ photoSent: true }));
              os.notify(`Saved to ${path.replace(os.fs.home(), "~")}`, { kind: "success" });
            }}>Send to computer (~/Pictures)</button>
          </div>
        )}
        {id === "instagram" && (
          <button type="button" onClick={() => {
            set((p) => ({ installed: p.installed.filter((x) => x !== "instagram"), webApps: p.webApps.includes("instagram.com") ? p.webApps : [...p.webApps, "instagram.com"] }));
            home();
          }}>Uninstall and add instagram.com to home screen</button>
        )}
        {id !== "gallery" && <button type="button" className="phone-danger" onClick={uninstall}>Uninstall</button>}
        {id === "gboard" && state.keyboard === "gboard" && state.installed.includes("futo") && <p className="phone-muted">Switch the default keyboard in Settings first.</p>}
      </div>
    );
  }

  return (
    <div className="phone">
      <div className="phone-body">
        <div className="phone-status">
          <span>{state.airplane ? "Airplane mode" : state.allow2g ? "5G · 2G allowed" : "5G"}</span>
          <span>{state.location ? "GPS · " : ""}{state.lockdown ? "Lockdown · " : ""}9:41</span>
        </div>
        <div className="phone-screen">{body}</div>
      </div>
      <p className="phone-caption">Simulated phone. Nothing here changes a real device or app.</p>
    </div>
  );
}

const app: AppManifest = {
  id: "phone",
  name: "Phone",
  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" strokeLinecap="round" /></svg>,
  component: PhoneApp,
  defaultSize: { width: 420, height: 760 },
  singleInstance: true,
  order: 88,
};

export default app;
