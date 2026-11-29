import { useEffect, useState } from "react";
import { confirmations, type Chain, type Transaction } from "../../bitcoin/chain";
import { useBitcoin, useBitcoinReady } from "../../bitcoin/store";
import type { AppManifest, AppProps } from "../../os/types";
import { Button, CopyButton, Input } from "../../os/ui/kit";
import "./node.css";

const short = (id: string) => `${id.slice(0, 12)}…${id.slice(-6)}`;

function TxDetails({ chain, tx }: { chain: Chain; tx: Transaction }) {
  const n = confirmations(chain, tx.id);
  const block = chain.blocks.find((b) => b.txids.includes(tx.id));
  return <section className="bitcoin-node-panel">
    <h3>Transaction details</h3>
    <div className="bitcoin-node-id"><code>{tx.id}</code><CopyButton label="Copy transaction ID" text={tx.id} /></div>
    <p><strong>{n} {n === 1 ? "confirmation" : "confirmations"}</strong> · {block ? `Block ${block.height}` : "In the mempool"} · {tx.fee.toLocaleString("en-US")} lab sats fee</p>
    <h4>Inputs (spent outputs)</h4>
    {tx.inputs.length ? <ul>{tx.inputs.map((input) => {
      const prev = chain.transactions[input.txid].outputs[input.vout];
      return <li key={`${input.txid}:${input.vout}`}><code>{input.txid}:{input.vout}</code> · {prev.sats.toLocaleString("en-US")} lab sats</li>;
    })}</ul> : <p>Genesis funding: no previous outputs.</p>}
    <h4>Outputs</h4>
    <ol start={0}>{tx.outputs.map((out, i) => <li key={i}><strong>{out.sats.toLocaleString("en-US")} lab sats</strong> → <code>{out.address}</code></li>)}</ol>
  </section>;
}

function BitcoinNode({ args }: AppProps) {
  const chain = useBitcoin((s) => s.chain);
  const ready = useBitcoinReady();
  const [id, setId] = useState("");
  const [selected, setSelected] = useState("");
  const txid = typeof args.txid === "string" ? args.txid : "";
  useEffect(() => {
    if (txid) { setId(txid); setSelected(txid); }
  }, [args, txid]);
  const inspect = (txid: string) => { setId(txid); setSelected(txid); };
  if (!ready) return <p role="status">Loading lab chain…</p>;
  const tx = /^[0-9a-f]{64}$/.test(selected) ? chain.transactions[selected] : undefined;
  const tip = chain.blocks[chain.blocks.length - 1];
  const count = chain.mempool.length;
  return <div className="bitcoin-node">
    <header className="bitcoin-node-header">
      <div><h2>Bitcoin Node</h2><p>Browser-only lab chain · height {tip.height}</p></div>
      <Button variant="primary" onClick={() => useBitcoin.getState().mine()}>Mine one block</Button>
    </header>
    <p>Mining here adds a block on demand. No proof of work, mining reward, or network traffic.</p>
    <section className="bitcoin-node-panel">
      <h3>Mempool</h3>
      <p>{count} pending {count === 1 ? "transaction" : "transactions"}</p>
      {chain.mempool.map((t) => <div key={t} className="bitcoin-node-id">
        <code title={t}>{short(t)}</code>
        <Button onClick={() => inspect(t)} aria-label={count === 1 ? "Inspect pending transaction" : `Inspect pending transaction ${short(t)}`}>Inspect</Button>
      </div>)}
    </section>
    <form className="bitcoin-node-search" onSubmit={(e) => { e.preventDefault(); inspect(id.trim()); }}>
      <label className="kit-field"><span className="kit-field-label">Transaction ID</span><Input value={id} onChange={(e) => setId(e.target.value)} mono spellCheck={false} /></label>
      <Button type="submit" disabled={!id.trim()}>Find transaction</Button>
    </form>
    {tx ? <TxDetails chain={chain} tx={tx} /> : selected && <p role="alert">Transaction ID not found.</p>}
    <section className="bitcoin-node-panel">
      <h3>Blocks</h3>
      {[...chain.blocks].reverse().map((b) => <details key={b.hash}>
        <summary>Block {b.height} · {b.txids.length} {b.txids.length === 1 ? "transaction" : "transactions"}</summary>
        <p>Hash: <code>{b.hash}</code></p>
        {b.previous && <p>Previous: <code>{b.previous}</code></p>}
        {b.txids.map((t) => <div key={t} className="bitcoin-node-id"><code title={t}>{short(t)}</code>
          <Button onClick={() => inspect(t)} aria-label={`Inspect transaction ${short(t)}`}>Inspect</Button>
        </div>)}
      </details>)}
    </section>
  </div>;
}

const app: AppManifest = {
  id: "bitcoin-node", name: "Bitcoin Node", singleInstance: true, order: 71,
  defaultSize: { width: 720, height: 610 }, component: BitcoinNode,
  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M12 2 22 7v10l-10 5L2 17V7l10-5Z M2 7l10 5 10-5M12 12v10" />
  </svg>,
};
export default app;
