import { FAUCET, FEE, LESSON_PAYMENT, MERCHANT } from "../../bitcoin/chain";
import type { Lesson } from "../../os/types";
import { CopyButton, OpenApp } from "../../os/ui/kit";
import { useCredit, useExercise } from "../bitcoin-exercise/useExercise";

const id = "bitcoin-02-payments";
const fmt = (sats: number) => sats.toLocaleString("en-US");

function Fund() {
  const exercise = useExercise();
  useCredit(`${id}/0/funded`, exercise.funded);
  return <>
    <p>A wallet tracks <strong>unspent transaction outputs</strong> (UTXOs): chunks of value it can spend. Its spendable balance is the sum of its available outputs.</p>
    <p>This is a browser-only, regtest-inspired chain. It uses lab sats and addresses that start with <code>lab1-</code>, not real Bitcoin addresses. No coins leave the lab.</p>
    <ol>
      <li>Open <OpenApp app="wallet">Wallet</OpenApp>. If needed, create a demo wallet first.</li>
      <li>Select <strong>Lab payments</strong> and <strong>Claim test coins</strong>. The faucet sends {fmt(FAUCET)} lab sats from already-funded outputs. The payment is pending, not spendable.</li>
      <li>Open <OpenApp app="bitcoin-node">Bitcoin Node</OpenApp> and click <strong>Mine one block</strong>. Check your wallet again: the output is now spendable.</li>
    </ol>
  </>;
}

function Pay() {
  useCredit(`${id}/1/payment`, !!useExercise().payment);
  return <>
    <p>Send the workshop merchant <strong>{fmt(LESSON_PAYMENT)} lab sats</strong> in <OpenApp app="wallet">Wallet</OpenApp> → <strong>Lab payments</strong>. Paste the address into the recipient field, enter <code>{LESSON_PAYMENT}</code>, then send.</p>
    <p>Merchant address <CopyButton label="Copy merchant address" text={MERCHANT} /></p>
    <p>The wallet spends entire outputs. It sends the amount to the merchant, pays a {fmt(FEE)}-lab-sat fee and returns the rest as a new <strong>change output</strong>.</p>
    <p>Don't mine yet. The payment is in the node's <strong>mempool</strong>, a waiting area for transactions that aren't in a block.</p>
  </>;
}

const lesson: Lesson = {
  id, course: "bitcoin-101", order: 2, apps: ["wallet", "bitcoin-node"],
  title: "Receive and send test coins", summary: "Fund a wallet, then spend an output and follow the change.",
  steps: [
    { title: "Fund a wallet", body: Fund, tasks: [{ id: "funded", text: "Confirm a faucet payment to your wallet" }] },
    { title: "Send a payment", body: Pay, tasks: [{ id: "payment", text: "Send 25,000 lab sats to the workshop merchant" }],
      quiz: { question: "What happens to the rest of an input after the payment and fee?",
        options: ["It stays behind inside the original output", "It becomes a change output", "The node keeps it in the mempool balance"], answer: 1,
        explain: "An input is spent in full. The wallet creates a new output for your change." } },
  ],
};
export default lesson;
