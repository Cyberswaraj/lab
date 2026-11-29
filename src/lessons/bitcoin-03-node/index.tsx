import type { Lesson } from "../../os/types";
import { CopyButton, OpenApp } from "../../os/ui/kit";
import { useCredit, useExercise } from "../bitcoin-exercise/useExercise";

const id = "bitcoin-03-node";
function Mine() {
  const { payment, mined } = useExercise();
  useCredit(`${id}/0/mined`, mined);
  return <>
    <p>Open <OpenApp app="bitcoin-node" args={payment ? { txid: payment.id } : undefined}>Bitcoin Node</OpenApp>. Find your merchant payment and compare its input, merchant output, change output and fee.</p>
    {!payment && <p>No matching payment yet. Go back to the previous lesson and send 25,000 lab sats to the workshop merchant.</p>}
    <p>Before mining, the payment shows <strong>0 confirmations</strong>. Click <strong>Mine one block</strong> and watch it move from Mempool to Blocks. The block that includes it counts as one confirmation.</p>
    <p>Mine again to see another confirmation. This simulation adds blocks on demand; it skips proof of work and does not mint rewards.</p>
  </>;
}

function Query() {
  const { payment, queried } = useExercise();
  useCredit(`${id}/1/query`, queried);
  const command = payment && `bitcoin-cli getrawtransaction ${payment.id} 1`;
  return <>
    <p>Open <OpenApp app="terminal">Terminal</OpenApp>. Type <code>bitcoin-cli getblockchaininfo</code> to see the height. Then try <code>bitcoin-cli getrawmempool</code> to list pending IDs.</p>
    <p>Run <code>bitcoin-cli getrawtransaction TXID 1</code> with your confirmed merchant payment's ID and compare the JSON with <OpenApp app="bitcoin-node" args={payment ? { txid: payment.id } : undefined}>Bitcoin Node</OpenApp>.</p>
    {command && <p>Your payment query <CopyButton label="Copy payment query" text={command} /></p>}
    <p><code>help bitcoin-cli</code> lists supported calls. This read-only simulation never connects to a node outside your browser.</p>
  </>;
}

const lesson: Lesson = {
  id, course: "bitcoin-101", order: 3, apps: ["bitcoin-node", "terminal"],
  title: "Mempool, blocks and confirmations", summary: "Mine a block, explore your payment and query the same chain from Terminal.",
  steps: [
    { title: "Mine and inspect", body: Mine, tasks: [{ id: "mined", text: "Confirm your workshop merchant payment in a block" }] },
    { title: "Ask the node from Terminal", body: Query, tasks: [{ id: "query", text: "Look up your confirmed merchant payment with bitcoin-cli" }],
      quiz: { question: "Why do confirmations increase when the node mines an empty block?",
        options: ["The block adds depth above the payment", "The payment is included a second time", "The wallet counts every new mempool entry"], answer: 0,
        explain: "The original block still contains the payment. Each additional block makes it one block deeper." } },
  ],
};
export default lesson;
