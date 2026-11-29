import { useState } from "react";
import { balance, confirmations, FAUCET, FEE, fundingFor, labAddress, parseSats, UTXOs } from "../../bitcoin/chain";
import { useBitcoin, useBitcoinReady } from "../../bitcoin/store";
import { os } from "../../os/api";
import { Button, Callout, CopyButton, Input } from "../../os/ui/kit";

const fmt = (sats: number) => sats.toLocaleString("en-US");
export function LabPayments({ publicKey, profile }: { publicKey: string; profile: string }) {
  const address = labAddress(publicKey);
  const chain = useBitcoin((s) => s.chain);
  const ready = useBitcoinReady();
  const funds = balance(chain, address);
  const funded = fundingFor(chain, address);
  const coins = UTXOs(chain).filter((out) => out.address === address);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [latest, setLatest] = useState("");
  const submit = (op: () => { id: string }) => {
    setError("");
    try { setLatest(op().id); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return <div className="wallet-payments">
    <Callout title="Offline simulation">Lab sats have no value. The lab accepts only <code>lab1-</code> addresses, never real Bitcoin addresses.</Callout>
    {!ready ? <p role="status">Loading lab chain…</p> : <>
      <div className="wallet-payment-balances" aria-label="Lab balances">
        <strong>{fmt(funds.confirmed)} lab sats spendable</strong>
        <span>{fmt(funds.pending)} lab sats pending</span>
      </div>
      <section className="wallet-panel">
        <h3>Receive</h3>
        <div className="wallet-addr-copy"><code>{address}</code><CopyButton text={address} label="Copy lab address" /></div>
        <p className="wallet-muted">Give this simulation-only address to another lab wallet. Mine pending payments in Bitcoin Node before spending them.</p>
        <Button disabled={!!funded} onClick={() => submit(() => useBitcoin.getState().claim(address))}>Claim test coins</Button>
        <span className="wallet-muted"> {funded ? "Already claimed for this wallet." : `One grant of ${fmt(FAUCET)} lab sats per wallet.`}</span>
        <details>
          <summary>Spendable outputs ({coins.length})</summary>
          {coins.length === 0 ? <p>No confirmed, unspent outputs.</p> : <ul>{coins.map((out) => <li key={`${out.txid}:${out.vout}`}>
            {fmt(out.sats)} lab sats · <code>{out.txid}:{out.vout}</code>
          </li>)}</ul>}
        </details>
      </section>
      <section className="wallet-panel">
        <h3>Send</h3>
        <form onSubmit={(event) => {
          event.preventDefault();
          submit(() => useBitcoin.getState().send(profile, address, recipient.trim(), parseSats(amount)));
        }}>
          <label className="kit-field">
            <span className="kit-field-label">Recipient lab address</span>
            <Input mono value={recipient} onChange={(e) => { setRecipient(e.target.value); setError(""); }} spellCheck={false} />
          </label>
          <label className="kit-field">
            <span className="kit-field-label">Amount (lab sats)</span>
            <Input inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); }} />
          </label>
          <p className="wallet-muted">Fixed fee: {fmt(FEE)} lab sats. Change returns to your lab address.</p>
          <Button type="submit" variant="primary">Send test payment</Button>
        </form>
        {error && <p role="alert" className="wallet-payment-error">{error}</p>}
        {latest && !error && <p role="status">{confirmations(chain, latest) ? "Confirmed" : "Queued in mempool"}.{" "}
          <Button onClick={() => os.openApp("bitcoin-node", { txid: latest })}>Inspect in Bitcoin Node</Button>
        </p>}
      </section>
    </>}
  </div>;
}
