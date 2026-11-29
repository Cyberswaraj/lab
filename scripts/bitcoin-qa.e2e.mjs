// Run against Vite on port 3051. BITCOIN_ISOLATED=1 adds only the missing course mapping in this worktree.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const origin = process.env.BITCOIN_QA_ORIGIN ?? "http://127.0.0.1:3051";
const words = `${"abandon ".repeat(11)}about`; // Public BIP39 test vector, never funded on a live network.

test("Bitcoin 101: wallet, funded UTXOs, exact payment, explorer, RPC and reload", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ["clipboard-read", "clipboard-write"] });
    const outside = [];
    await context.route("**/*", async (route) => {
      if (new URL(route.request().url()).origin !== origin) { outside.push(route.request().url()); return route.abort(); }
      return route.continue();
    });
    await context.routeWebSocket("**/*", (ws) => ws.close());
    if (process.env.BITCOIN_ISOLATED === "1") await context.route(`${origin}/src/os/courses.ts*`, async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      assert.match(source, /export const courses = \[/);
      // Append, preserving the existing default course at courses[0]. Vite removes the last trailing comma.
      const body = source.includes('id: "bitcoin-101"') ? source : source.replace(/(export const courses = \[[\s\S]*?\}),?\s*\];/, '$1,\n  { id: "bitcoin-101", title: "Bitcoin 101" },\n];');
      await route.fulfill({ response, body });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin);
    const b = (name, scope = page) => scope.getByRole("button", { name, exact: true });
    const app = (id) => page.locator(`[data-app="${id}"]`);
    const lesson = app("lessons");
    const wallet = app("wallet");
    const node = app("bitcoin-node");
    const terminal = app("terminal");
    const step = (name) => b(name, lesson).click();
    const ticks = async (n) => {
      const items = lesson.locator(".lessons-tasks .is-done");
      if (n) await items.nth(n - 1).waitFor();
      assert.equal(await items.count(), n);
    };
    const run = async (command) => {
      const input = terminal.getByRole("textbox", { name: "Command" });
      await input.fill(command);
      await input.press("Enter");
      await input.waitFor();
    };
    const close = (scope) => scope.locator('button[title="Close"]').click();
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const restore = async () => {
      await wallet.getByRole("button", { name: /I already have 12 words/ }).click();
      await wallet.getByLabel("Word 1", { exact: true }).fill(words);
      await b("Restore wallet", wallet).click();
    };
    const switchUser = async (name) => {
      await b("User menu").click();
      await page.getByRole("menuitem").filter({ hasText: name }).click();
    };
    await page.getByPlaceholder("e.g. Priya").fill("Bitcoin QA");
    await b("Create user and start").click();
    await b("Bitcoin 101", lesson).click();
    await lesson.getByRole("heading", { name: "Words instead of numbers" }).waitFor();
    await step("Step 2: Create a wallet");
    await b("Wallet", lesson).click();
    await restore();
    await ticks(1);
    await close(wallet);
    await step("Step 4: Restore on your second user");
    await b("User menu").click();
    await page.getByRole("menuitem").filter({ hasText: "Create another user" }).click();
    await page.getByPlaceholder("e.g. Bob").fill("Recovery QA");
    await page.getByPlaceholder("priya", { exact: true }).fill("recovery-qa");
    await b("Create user").click();
    await lesson.getByLabel("Recovery user").selectOption("recovery-qa");
    await b("Check restore", lesson).click();
    await lesson.getByRole("status").filter({ hasText: "No matching restore yet" }).waitFor();
    await ticks(0);
    await switchUser("Recovery QA");
    await b("Bitcoin 101", lesson).click();
    await step("Step 2: Create a wallet");
    await b("Wallet", lesson).click();
    await restore();
    await wallet.getByText("Same words, same wallet:", { exact: false }).waitFor();
    await switchUser("Bitcoin QA");
    await b("Check restore", lesson).click();
    await ticks(1);
    await step("Step 5: Sign a message");
    await b("Next lesson", lesson).click();
    await b("Wallet", lesson).click();
    await wallet.getByRole("tab", { name: "Lab payments" }).click();
    await b("Copy lab address", wallet).click();
    const address = await clipboard();
    assert.match(address, /^lab1-[0-9a-f]{40}$/);
    await b("Claim test coins", wallet).click();
    await ticks(0);
    await wallet.getByText("100,000 lab sats pending", { exact: true }).waitFor();
    await b("Bitcoin Node", lesson).click();
    await b("Inspect pending transaction", node).click();
    await b("Copy transaction ID", node).click();
    const fundingId = await clipboard();
    await b("Mine one block", node).click();
    await ticks(1);
    await wallet.getByText("100,000 lab sats spendable", { exact: true }).waitFor();
    await close(node);
    await step("Step 2: Send a payment");
    await b("Copy merchant address", lesson).click();
    const merchant = await clipboard();
    const send = async (recipient, sats) => {
      await wallet.getByLabel("Recipient lab address").fill(recipient);
      await wallet.getByLabel("Amount (lab sats)").fill(sats);
      await b("Send test payment", wallet).click();
    };
    await send("bc1q-not-for-the-lab", "25000");
    await wallet.getByRole("alert").filter({ hasText: "Real addresses are not accepted" }).waitFor();
    await send(merchant, "99999");
    await wallet.getByRole("alert").filter({ hasText: "Not enough confirmed" }).waitFor();
    await ticks(0);
    await send(merchant, "25000");
    await ticks(1);
    await b("Next lesson", lesson).click();
    await b("Bitcoin Node", lesson).click();
    await node.getByText("1 pending transaction", { exact: true }).waitFor();
    await b("Inspect pending transaction", node).click();
    await node.getByText("0 confirmations", { exact: true }).waitFor();
    await ticks(0);
    await b("Mine one block", node).click();
    await node.getByText("1 confirmation", { exact: true }).waitFor();
    await ticks(1);
    await b("Copy transaction ID", node).click();
    const txid = await clipboard();
    assert.match(txid, /^[0-9a-f]{64}$/);
    await close(node);
    await step("Step 2: Ask the node from Terminal");
    await b("Terminal", lesson).click();
    await run("bitcoin-cli -rpcconnect=example.org getblockchaininfo");
    await terminal.getByText(/Unsupported lab RPC/).waitFor();
    await run(`bitcoin-cli getrawtransaction ${"0".repeat(64)} 1`);
    await terminal.getByText(/Transaction ID not found/).waitFor();
    await run(`bitcoin-cli getrawtransaction ${fundingId} 1`);
    await terminal.getByText(/"confirmations": 2/).waitFor();
    await ticks(0);
    await run(`bitcoin-cli getrawtransaction ${txid} 1`);
    await terminal.getByText(/"confirmations": 1/).waitFor();
    await ticks(1);
    await page.reload();
    await page.locator(".login-user-btn").filter({ hasText: "Bitcoin QA" }).click();
    await ticks(1);
    await b("Bitcoin Node", lesson).click();
    await node.getByText("0 pending transactions", { exact: true }).waitFor();
    await node.getByLabel("Transaction ID", { exact: true }).fill(txid);
    await b("Find transaction", node).click();
    await node.getByText("1 confirmation", { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, []);
  } finally {
    await browser.close();
  }
});
