// Run against a local build with LAB_ORIGIN, PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright-core');
const origin = process.env.LAB_ORIGIN ?? 'http://127.0.0.1:3018';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
after(() => browser.close());

function qa(name, run) {
  test(name, async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.route('**/*', (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await context.routeWebSocket('**/*', () => {});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error));
    page.setDefaultTimeout(3000);
    const button = (name, within = page) => within.getByRole('button', { name, exact: true });
    const dock = (name) => button(name, page.getByRole('navigation', { name: 'Dock' }));
    const window = (id) => page.locator(`.window[data-app=${id}]`);
    const lessons = window('lessons');
    try {
      await page.goto(origin);
      await page.getByPlaceholder('e.g. Priya').fill('Focused Learner');
      await button('Create user and start').click();
      await run({ page, button, dock, window, lessons });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

qa('Lessons is a singleton window; closing it leaves progress and the focused desktop intact', async ({ page, button, dock, lessons }) => {
  await lessons.waitFor();
  assert.deepEqual(await page.locator('.dock-item').evaluateAll((els) => els.map((e) => e.ariaLabel)), ['Lessons']);
  await button('Cryptography 101', lessons).click();
  assert.equal(await dock('Wallet').count(), 0);
  assert.equal(await dock('Text Editor').count(), 1);
  await button('Next', lessons).click();
  await lessons.getByRole('heading', { name: 'Windows and the dock' }).waitFor();
  await button('Minimise', lessons).click();
  await lessons.waitFor({ state: 'hidden' });
  await dock('Lessons').click();
  await button('Maximise', lessons).click();
  assert.equal(await lessons.evaluate((el) => el.classList.contains('is-maximized')), true);
  await button('Restore', lessons).click();
  const title = await lessons.locator('.window-name').boundingBox();
  await page.mouse.move(title.x + 5, title.y + 5);
  await page.mouse.down();
  await page.mouse.move(title.x - 95, title.y + 32, { steps: 5 });
  await page.mouse.up();
  const moved = await lessons.boundingBox();
  assert.ok(moved.x < title.x - 50, 'the Lessons title bar drags the window');
  await page.mouse.move(moved.x + moved.width - 2, moved.y + moved.height / 2);
  await page.mouse.down();
  await page.mouse.move(moved.x + moved.width + 58, moved.y + moved.height / 2, { steps: 5 });
  await page.mouse.up();
  assert.ok((await lessons.boundingBox()).width > moved.width + 50, 'the Lessons window resizes normally');
  await button('Close', lessons).click();
  await lessons.waitFor({ state: 'detached' });
  await dock('Lessons').click();
  await lessons.getByRole('heading', { name: 'Windows and the dock' }).waitFor();
  assert.equal(await lessons.count(), 1);
});

qa('Off-lesson windows are parked without losing drafts and Free Play restores them', async ({ page, button, dock, window, lessons }) => {
  await button('Cryptography 101', lessons).click();
  await dock('Text Editor').click();
  const editor = window('texteditor');
  await editor.locator('textarea').fill('Keep this unsaved draft');
  await dock('Lessons').click();
  await lessons.locator('.lessons-picker').click();
  await page.getByText(/^02\s+Hashing, a toy$/).click();
  assert.equal(await dock('Text Editor').count(), 0);
  await editor.waitFor({ state: 'hidden' });
  assert.equal(await editor.count(), 1);
  assert.equal(await dock('Hash Lab').count(), 1);
  const unloadPrevented = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  assert.ok(await unloadPrevented(), 'a parked draft still protects against leaving the page');
  await button('Free Play', page.locator('.topbar')).click();
  await editor.waitFor();
  assert.equal(await editor.locator('textarea').inputValue(), 'Keep this unsaved draft');
  assert.equal(await dock('Wallet').count(), 1);
  await button('Resume lesson', page.locator('.topbar')).click();
  await editor.waitFor({ state: 'hidden' });
  await lessons.getByRole('heading', { name: 'What is a hash?' }).waitFor();
});

qa('Course boundaries return to the picker, and a returning learner resumes the same step', async ({ page, button, dock, lessons }) => {
  await button('Nostr 101', lessons).click();
  assert.equal(await dock('Files').count(), 0);
  await lessons.locator('.lessons-picker').click();
  await page.getByText(/^09\s+Follows and many relays$/).click();
  const lastStep = lessons.getByRole('tablist').getByRole('button').last();
  const title = (await lastStep.getAttribute('aria-label')).replace(/^Step \d+: /, '');
  await lastStep.click();
  await button('Courses', lessons).click();
  assert.equal(await dock('Chirp').count(), 0);
  await button('Resume lesson', lessons).click();
  await lessons.getByRole('heading', { name: title, exact: true }).waitFor();
  await page.reload();
  await page.getByText('Focused Learner', { exact: true }).click();
  await lessons.getByRole('heading', { name: title, exact: true }).waitFor();
  await button('Finish course', lessons).click();
  await button('Cryptography 101', lessons).waitFor();
});
