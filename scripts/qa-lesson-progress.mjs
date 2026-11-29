// Run against a private Vite instance: vite --host 127.0.0.1 --port 3012 --strictPort
// CHROMIUM_PATH and PLAYWRIGHT_CORE can point at an existing installation.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const origin = process.env.QA_ORIGIN ?? "http://127.0.0.1:3012";
const cases = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

async function run(name, check) {
  if (cases.length && !cases.includes(name)) return;
  const context = await browser.newContext({ viewport: { width: 1536, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.routeWebSocket(() => true, (socket) => socket.close());
  await page.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const b = (name, scope = page) => scope.getByRole("button", { name, exact: typeof name === "string" });
  const lesson = page.locator(".lessons");
  const step = (n) => b(new RegExp(`^Step ${n}:`), lesson).click();
  const app = (name) => page.locator(`[data-app="${name}"]`);
  const dock = (name) => b(name, page.getByRole("navigation", { name: "Dock" })).click();
  const ticked = lesson.locator(".lessons-tasks .is-done");
  const ticks = async (n) => {
    if (n) await ticked.nth(n - 1).waitFor({ timeout: 15_000 });
    assert.equal(await ticked.count(), n, "completed task count");
  };
  const picker = lesson.locator(".lessons-picker");
  const item = (name) => page.locator(".kit-menu-item").filter({ hasText: name });
  const pick = async (name) => { await picker.click(); await item(name).click(); };
  const quiz = (option) => lesson.locator(".quiz-option").nth(option).click();
  const close = (name) => app(name).locator('button[title="Close"]').click();
  const createBeta = async () => {
    await b("User menu").click();
    await page.getByText("Log out", { exact: true }).click();
    await b("Create another user").click();
    await page.getByPlaceholder("e.g. Bob").fill("QA Beta");
    await b("Create and log in").click();
    await b("Cryptography 101", lesson).click();
  };
  const switchTo = async (name) => {
    await b("User menu").click();
    await page.getByText(name, { exact: true }).click();
  };
  const torrents = app("torrents");
  const prepareBook = async () => {
    await pick("Torrents");
    const widget = lesson.locator(".torrentlesson-widget input");
    await widget.fill("X" + (await widget.inputValue()).slice(1));
    await ticks(1);
    await step(2);
    await b("Open SeedHaven", lesson).click();
    await b("Download .torrent", app("browser")).click();
    await ticks(2);
    await step(3);
    await b("Open Downloads", lesson).click();
    return app("files").locator(".files-item").filter({ hasText: /\.torrent/ });
  };
  const openMagnet = async () => {
    await b("Open Swaraj Linux on SeedHaven", lesson).click();
    await b("Open magnet link", app("browser").filter({ hasText: "Swaraj Linux 1.0 amd64 live ISO" })).click();
  };
  try {
    await page.goto(origin);
    await page.getByPlaceholder("e.g. Priya").fill("QA Alpha");
    await page.locator('.login-form button[type="submit"]').click();
    await b("Cryptography 101", lesson).click();
    await check({ page, b, step, app, lesson, dock, ticks, pick, quiz, picker, item, close, torrents, prepareBook, openMagnet, createBeta, switchTo });
    assert.deepEqual(errors, [], "uncaught browser errors");
    console.log(`PASS ${name}`);
  } finally {
    await context.close();
  }
}

try {
  await run("completion", async ({ page, b, step, lesson, ticks, quiz, picker, item, close, torrents, prepareBook, openMagnet }) => {
    const file = await prepareBook();
    await file.click({ button: "right" });
    await page.locator(".kit-menu-label").getByText("Open with", { exact: true }).hover();
    await page.locator(".kit-menu-label").getByText("File Opener", { exact: true }).click();
    await ticks(1);
    await quiz(0);
    await step(4);
    await b("Open in Torrents").click();
    await b("Fast", torrents).click();
    await ticks(3);
    await lesson.getByText("Tasks done. Try the quick check.", { exact: true }).waitFor({ timeout: 1500 });
    await quiz(2);
    await lesson.getByText("Done! Press Next to continue.", { exact: true }).waitFor();
    await step(5);
    await openMagnet();
    await ticks(4);
    await quiz(1);
    await step(6);
    const hint = item(/04 Torrents/).locator(".kit-menu-hint");
    const expectHint = async (hasHint) => {
      await picker.click();
      await item(/04 Torrents/).waitFor();
      assert.equal(await hint.count(), hasHint ? 1 : 0, "lesson completion checkmark");
      if (hasHint) assert.equal(await hint.innerText(), "✓");
      await page.keyboard.press("Escape");
    };
    await expectHint(false);
    await quiz(0);
    await expectHint(false);
    await quiz(2);
    await expectHint(true);
    assert.ok(await b("Next lesson", lesson).isEnabled());
    await close("torrents");
  });

  await run("early", async ({ page, b, step, lesson, dock, ticks, torrents, prepareBook, openMagnet }) => {
    const file = await prepareBook();
    await file.dblclick();
    await b("Fast", torrents).click();
    await torrents.locator(".torrents-row-sub").filter({ hasText: /^Done/ }).waitFor();
    await ticks(0); // The file is not evidence that the learner inspected it in File Opener.
    await b("Next", lesson).click();
    await ticks(3);
    assert.ok(await b("Next", lesson).isEnabled()); // The current quiz is still unanswered.
    await b("Next", lesson).click();
    await ticks(0); // A file job provides no evidence for the magnet exercise.
    await openMagnet();
    await step(4); // Leave before verification attempts or the ISO's completion.
    await torrents.locator(".torrents-row-sub").filter({ hasText: /^Done/ }).nth(1).waitFor();
    await page.reload();
    await b(/QA Alpha/).click();
    await step(5);
    await ticks(4); // Only this profile's persisted evidence is available after reload.
    await dock("Torrents");
    assert.equal(await torrents.locator(".torrents-row-sub").filter({ hasText: /^Done/ }).count(), 2);
  });

  await run("profiles", async ({ page, b, step, app, dock, ticks, pick, quiz, lesson, createBeta, switchTo }) => {
    await pick("Your Nostr identity");
    await quiz(0);
    await step(2);
    await b("Create a new key pair", lesson).click();
    await ticks(1);
    await createBeta();
    await pick("Your Nostr identity");
    assert.equal(await lesson.locator(".quiz-option.is-right").count(), 0);
    await step(2);
    await b("Free Play", page.locator('.topbar')).click();
    await dock("Chirp");
    await b("Create a new key pair", app("chirp")).waitFor();
    await ticks(0);
    await switchTo("QA Alpha");
    await ticks(1);
    await step(1);
    await lesson.locator(".quiz-option.is-right").waitFor();
  });

  await run("background", async ({ page, b, step, dock, pick, ticks, torrents, createBeta, switchTo, openMagnet }) => {
    await createBeta();
    await pick("Symmetric encryption");
    await step(2); // This task watches for a .txt write.
    await switchTo("QA Alpha");
    await pick("Torrents");
    await step(5);
    await openMagnet();
    await b("Fast", torrents).click();
    await switchTo("QA Beta");
    await page.getByText("Swaraj Linux 1.0 downloaded and verified", { exact: true }).waitFor({ timeout: 15_000 });
    await ticks(0); // Alpha's downloaded README.txt must not credit Beta.
    await pick("Torrents");
    await step(5);
    await ticks(0);
    await dock("Torrents");
    await torrents.getByText("Nothing here yet.", { exact: true }).waitFor();
    await switchTo("QA Alpha");
    await ticks(4);
  });
} finally {
  await browser.close();
}
