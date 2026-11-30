import { useState } from "react";
import { os } from "../../os/api";
import { Button, Callout } from "../../os/ui/kit";
import "./threat-model.css";

/* A small threat-model builder embedded in the lesson. Saves a plain-text plan to ~/Documents/threat-model.txt. */

const WHO = {
  ads: { label: "Advertisers and data brokers", steps: ["Block trackers in the browser (Brave, or uBlock Origin)", "Use web versions instead of apps where you can", "Use a filtering DNS such as NextDNS"] },
  scammers: { label: "Scammers and thieves", steps: ["Turn on device encryption and a strong PIN", "Use a password manager and unique passwords", "Encrypt your chat backups"] },
  close: { label: "Someone close to me (partner, family)", steps: ["Turn off fingerprint and face unlock", "Check which apps and people can see your location", "Lock private apps and review linked devices in your messengers"] },
  work: { label: "My employer or school", steps: ["Keep personal accounts off work devices", "Use a personal phone for personal chats"] },
  state: { label: "Police or government", steps: ["Use Signal with disappearing messages", "Before protests: airplane mode, no biometrics, 2G off", "Strip photo metadata and be careful who appears in your photos"] },
} as const;
type Who = keyof typeof WHO;

const WHAT = ["Where I am", "Who I talk to", "My messages", "My money", "My health", "My face and identity", "What I read and search"] as const;

export function ThreatModel() {
  const [who, setWho] = useState<Who[]>([]);
  const [what, setWhat] = useState<string[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = () => {
    const lines = [
      "My threat model",
      "",
      "What I want to protect:",
      ...what.map((w) => `  - ${w}`),
      "",
      "Who I'm protecting it from, and my next steps:",
      ...who.flatMap((w) => [`  ${WHO[w].label}`, ...WHO[w].steps.map((s) => `    [ ] ${s}`)]),
      "",
      "Be as private as this list demands. One step at a time is fine.",
      "",
    ];
    const path = `${os.fs.home()}/Documents/threat-model.txt`;
    os.fs.write(path, lines.join("\n"));
    os.emit({ type: "custom", name: "privacy:threat-model", data: { path, who, what } });
    setSaved(path);
  };

  return (
    <div className="threat">
      <fieldset>
        <legend>What do you want to protect?</legend>
        {WHAT.map((w) => (
          <label key={w}><input type="checkbox" checked={what.includes(w)} onChange={() => setWhat(flip(what, w))} /> {w}</label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Who do you want to protect it from?</legend>
        {(Object.keys(WHO) as Who[]).map((w) => (
          <label key={w}><input type="checkbox" checked={who.includes(w)} onChange={() => setWho(flip(who, w))} /> {WHO[w].label}</label>
        ))}
      </fieldset>
      {who.length > 0 && (
        <div className="threat-plan">
          <strong>Your next steps</strong>
          <ul>{who.flatMap((w) => WHO[w].steps).map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      )}
      <Button variant="primary" disabled={!who.length || !what.length} onClick={save}>Save to ~/Documents/threat-model.txt</Button>
      {saved && <Callout tone="ok" title="Saved">Open it from Files or the Text Editor and change it whenever your life changes.</Callout>}
    </div>
  );
}
