import { useState } from "react";
import { CLOUD_HOST, provision, relayHost, relayUrl, saveARecord, signUp, type CloudAccount } from "../../hosting/state";
import { useCloudAccount } from "../../hosting/use-cloud-account";
import { useProfile } from "../../os/api";
import type { SiteManifest, SiteProps } from "../../os/types";
import { Button, Input } from "../../os/ui/kit";
import "./cloud.css";

function Dns({ owner, vm, act, busy }: { owner: string; vm: NonNullable<CloudAccount["vm"]>; act(fn: () => Promise<void>, message?: string): void; busy: boolean }) {
  const [ip, setIp] = useState(vm.aRecord ?? "");
  return (
    <section className="cloud-panel">
      <h2>DNS records</h2>
      <p>An A record maps the hostname to an IPv4 address. It does not start the service or provide HTTPS/TLS.</p>
      <dl><dt>Type</dt><dd>A</dd><dt>Hostname</dt><dd><code>{relayHost(owner)}</code></dd>
        <dt>Saved IPv4</dt><dd><code>{vm.aRecord ?? "Not set"}</code></dd></dl>
      <form onSubmit={(event) => {
        event.preventDefault();
        act(() => saveARecord(owner, ip.trim()), "A record saved.");
      }}>
        <label>IPv4 address <Input mono value={ip} onChange={(e) => setIp(e.target.value)} required placeholder={vm.ip} /></label>
        <Button type="submit" disabled={busy}>Save A record</Button>
      </form>
      <p>VM IPv4: <code>{vm.ip}</code>{vm.aRecord && vm.aRecord !== vm.ip ? " · The record does not point to this VM." : ""}</p>
    </section>
  );
}

function Cloud({ path, navigate }: SiteProps) {
  const { id: owner } = useProfile();
  const view = useCloudAccount(owner);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const account = view?.account;
  const vm = account?.vm;
  const onDns = path.split(/[?#]/, 1)[0] === "/dns";
  const act = async (fn: () => Promise<void>, message = "") => {
    setBusy(true);
    setStatus("");
    setError("");
    try { await fn(); setStatus(message); }
    catch (err) { setError(err instanceof Error ? err.message : "The simulation could not save that change."); }
    finally { setBusy(false); }
  };
  return (
    <main className="cloud-page">
      <header>
        <p className="cloud-kicker">Cyberswaraj Lab · Simulation</p>
        <h1>{CLOUD_HOST}</h1>
        <p>Practice hosting here. No purchase, account verification, remote machine, DNS request or certificate is created. Data stays in this lab browser.</p>
      </header>
      {account && (
        <nav className="cloud-nav" aria-label="Cloud console">
          <Button variant={onDns ? "ghost" : "secondary"} onClick={() => navigate("/")}>Compute</Button>
          <Button variant={onDns ? "secondary" : "ghost"} onClick={() => navigate("/dns")}>DNS</Button>
        </nav>
      )}
      {!view ? <p>Opening browser storage…</p> : view.error ? <p role="alert">{view.error}</p> : !account ? (
        <section className="cloud-panel">
          <h2>Cloud signup</h2>
          <p>Use made-up information. No password, real email address or payment details are needed.</p>
          <form onSubmit={(event) => { event.preventDefault(); void act(() => signUp(owner, name)); }}>
            <label>Fictitious account name <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Practice Operator" autoComplete="off" maxLength={64} required /></label>
            <Button type="submit" disabled={busy}>Create simulated account</Button>
          </form>
        </section>
      ) : onDns ? vm ? <Dns owner={owner} vm={vm} act={act} busy={busy} /> : <p>Provision a VM in Compute first.</p> : (
        <section className="cloud-panel">
          <h2>Virtual machines</h2>
          <p>Simulated account: <strong>{account.name}</strong></p>
          {!vm ? <Button disabled={busy} onClick={() => void act(() => provision(owner))}>Provision VM</Button> : (
            <>
              <dl>
                <dt>VM</dt><dd>lab-relay · Running · Practice plan</dd>
                <dt>VM IPv4</dt><dd><code data-testid="vm-ip">{vm.ip}</code></dd>
                <dt>SSH command</dt><dd><code>ssh lab@{vm.ip}</code></dd>
                <dt>Relay service</dt><dd>{vm.running ? "Running on internal port 7777" : vm.installed ? "Installed, not started" : "Not installed"}</dd>
                <dt>TLS route</dt><dd>{vm.tlsHost ? "Configured (modeled; no real TLS)" : "Not configured"}</dd>
                <dt>Client URL</dt><dd><code>{relayUrl(owner)}</code></dd>
              </dl>
              <p>{vm.running && vm.tlsHost && vm.aRecord === vm.ip ? "Ready for lab Nostr clients." : "The client URL works once the relay, TLS route and DNS record are ready."}</p>
            </>
          )}
        </section>
      )}
      {status && <p role="status">{status}</p>}
      {error && <p role="alert" className="cloud-error">{error}</p>}
    </main>
  );
}

const site: SiteManifest = {
  host: CLOUD_HOST,
  title: "Swaraj Cloud (simulation)",
  component: Cloud,
  bookmark: { label: "Swaraj Cloud", order: 20 },
};
export default site;
