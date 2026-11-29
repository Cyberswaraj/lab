// Run against an isolated Vite server on 127.0.0.1:3011.
// Install playwright-core separately or point PLAYWRIGHT_MODULE to its absolute entry point.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright-core');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
const origin = process.env.QA_ORIGIN ?? 'http://127.0.0.1:3011';
after(() => browser.close());

function qa(name, run) {
  test(name, async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    await context.route('**/*', (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await context.routeWebSocket('**/*', () => {});
    const page = await context.newPage();
    page.setDefaultTimeout(5500);
    page.on('pageerror', (error) => errors.push(error));
    const button = (name, within = page) => within.getByRole('button', { name, exact: true });
    const dock = (name) => button(name, page.getByRole('navigation', { name: 'Dock' }));
    const app = (id) => page.locator(`.window[data-app=${id}]`);
    const menu = (name) => button('User menu').click().then(() => page.locator('.kit-menu-item').filter({ hasText: name }).click());
    const create = async () => {
      await page.getByPlaceholder('e.g. Priya').fill('Local Alpha');
      await button('Create user and start').click();
      await button('Free Play', app('lessons')).click();
    };
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await run({ page, button, dock, app, menu, create });
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

qa('OS-1: title-bar and editor Close preserve a saved file on discard', async ({ page, button, dock, app, create }) => {
  await create();
  await dock('Files').click();
  await button('Documents', page.locator('.files-places')).click();
  await button('New text file', app('files')).click();
  const modal = page.locator('.kit-dialog');
  await modal.locator('input').fill('meeting.txt');
  await button('Create', modal).click();
  const editor = app('texteditor');
  const area = editor.getByRole('textbox', {name: 'File contents'});
  const saved = 'Meet at the library at 5.\nCafé 📚';
  await area.fill(saved);
  await area.press('Control+s');
  await page.getByText('Saved meeting.txt', { exact: true }).waitFor();
  await area.fill('Unsaved edition');
  const windowClose = button('Close', editor.locator('.window-controls'));
  await windowClose.click();
  await modal.getByText('Discard unsaved changes?', { exact: true }).waitFor();
  assert.equal(await modal.count(), 1);
  await button('Cancel', modal).click();
  assert.equal(await area.inputValue(), 'Unsaved edition');
  await button('Close', editor.locator('.kit-statusbar')).click();
  await modal.getByText('Discard unsaved changes?', { exact: true }).waitFor();
  assert.equal(await modal.count(), 1);
  await button('Discard', modal).click();
  await editor.waitFor({ state: 'detached' });
  assert.equal(await modal.count(), 0);
  await app('files').getByText('meeting.txt', { exact: true }).dblclick();
  assert.equal(await area.inputValue(), saved);
  await windowClose.click();
  await editor.waitFor({ state: 'detached' });
  assert.equal(await modal.count(), 0);
});

qa('OS-1: dock Close all and session changes each confirm once', async ({ page, button, dock, app, menu, create }) => {
  await create();
  const modal = page.locator('.kit-dialog');
  await menu('Create another user');
  await modal.locator('input').first().fill('Local Beta');
  await button('Create user', modal).click();
  await dock('Text Editor').click();
  const editors = app('texteditor');
  const area = (i) => editors.nth(i).locator('textarea');
  await area(0).fill('first draft');
  await dock('Text Editor').click({ button: 'right' });
  await page.locator('.kit-menu-item').filter({ hasText: 'New window' }).click();
  await area(1).fill('second draft');
  await button('Minimise', editors.nth(1)).click();
  const confirm = async (answer) => {
    await modal.getByText('Discard unsaved changes?', { exact: true }).waitFor();
    assert.equal(await modal.count(), 1);
    await button(answer, modal).click();
    await modal.waitFor({ state: 'hidden' });
  };
  await dock('Text Editor').click({ button: 'right' });
  await page.locator('.kit-menu-item').filter({ hasText: 'Close all' }).click();
  await confirm('Cancel');
  assert.equal(await area(0).inputValue(), 'first draft');
  assert.equal(await area(1).inputValue(), 'second draft');
  await menu('Local Beta');
  await confirm('Cancel');
  await button('User menu').getByText('Local Alpha').waitFor();
  assert.equal(await editors.count(), 2);
  await menu('Log out');
  await confirm('Cancel');
  await button('User menu').getByText('Local Alpha').waitFor();
  assert.equal(await editors.count(), 2);
  await menu('Local Beta');
  await confirm('Discard');
  await button('User menu').getByText('Local Beta').waitFor();
  await app('lessons').waitFor();
  assert.equal(await editors.count(), 0);
});

qa('OS-1: beforeunload is cancelled only while a draft is dirty', async ({ page, dock, app, button, create }) => {
  await create();
  await dock('Text Editor').click();
  const editor = app('texteditor');
  const area = editor.locator('textarea');
  await area.click();
  await area.fill('reload draft');
  const unloadPrevented = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
  assert.equal(await unloadPrevented(), true);
  await button('New', editor).click();
  await button('Discard', page.locator('.kit-dialog')).click();
  assert.equal(await unloadPrevented(), false);
});

qa('OS-1: lab reset warns about unsaved edits without a second prompt', async ({ page, dock, app, button, menu, create }) => {
  await create();
  await dock('Text Editor').click();
  const area = app('texteditor').locator('textarea');
  await area.fill('reset draft');
  const modal = page.locator('.kit-dialog');
  await menu('Reset lab');
  await modal.getByText('Reset the whole lab?').waitFor();
  assert.match(await modal.innerText(), /unsaved edits/);
  await button('Cancel', modal).click();
  assert.equal(await area.inputValue(), 'reset draft');
  const nativeDialogs = [];
  page.on('dialog', (dialog) => {
    nativeDialogs.push(dialog.type());
    void dialog.dismiss();
  });
  await menu('Reset lab');
  await button('Reset everything', modal).click();
  await page.getByRole('heading', { name: 'Create your user' }).waitFor();
  assert.deepEqual(nativeDialogs, []);
});

qa('OS-2: Lessons and viewport resizing keep window controls reachable', async ({ page, button, dock, app, create }) => {
  await create();
  await page.addStyleTag({ content: '.window { animation: none !important }' });
  const lessons = dock('Lessons');
  const desktop = page.locator('.desktop');
  await lessons.click();
  await dock('Browser').click();
  const win = app('browser');
  const controls = win.locator('.window-controls');
  const checkFit = async () => {
    const desk = await desktop.boundingBox();
    const outer = await win.boundingBox();
    assert(outer.x >= desk.x && outer.x + outer.width <= desk.x + desk.width, 'window must fit desktop width');
    assert(outer.y >= desk.y && outer.y + outer.height <= desk.y + desk.height, 'window must fit desktop height');
    for (const control of await controls.getByRole('button').all()) {
      assert(await control.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), `control ${await control.getAttribute('aria-label')} must receive pointer events`);
    }
  };
  await button('Close', controls).click({ trial: true });
  const initial = await win.boundingBox();
  await checkFit();
  await lessons.click();
  await button('Minimise', app('lessons')).click();
  await checkFit();
  await button('Maximise', controls).click();
  await page.setViewportSize({ width: 900, height: 600 });
  assert.deepEqual(await win.boundingBox(), await desktop.boundingBox());
  await button('Restore', controls).click();
  await checkFit();
  await button('Minimise', controls).click();
  await dock('Browser').click();
  await checkFit();
  await page.setViewportSize({ width: 1280, height: 720 });
  await lessons.click();
  await dock('Browser').click();
  await button('Close', controls).click({ trial: true });
  assert.deepEqual(await win.boundingBox(), initial);
  await button('Close', controls).click();
  await win.waitFor({ state: 'detached' });
});

qa('OS-3: Ctrl+L and Cmd+L select the mock address only inside Browser', async ({ page, dock, app, create }) => {
  await create();
  await dock('Browser').click();
  const browserWindow = app('browser');
  const addressView = browserWindow.locator('.browser-address-view');
  const input = browserWindow.locator('.browser-address').getByRole('textbox', { name: 'Address', exact: true });
  const assertSelected = async () => {
    await input.waitFor();
    assert(await input.evaluate((el) => document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length));
  };
  await addressView.focus();
  await page.keyboard.press('Control+l');
  await assertSelected();
  assert.match(await input.inputValue(), /start\.swaraj/);
  await input.fill('pigeon.swaraj');
  await input.press('Meta+l');
  await assertSelected();
  assert.equal(await input.inputValue(), 'pigeon.swaraj');
  await input.fill('pigeon.lab/download?os=android#verify');
  await input.press('Enter');
  await addressView.getByText('pigeon.swaraj', { exact: true }).waitFor();
  assert.equal(await addressView.locator('.browser-address-path').textContent(), '/download?os=android#verify');
  await addressView.focus();
  await page.keyboard.press('Meta+l');
  await assertSelected();
  await input.press('Escape');
  await addressView.waitFor();
  await dock('Text Editor').click();
  const area = app('texteditor').locator('textarea');
  await area.focus();
  const wasPrevented = await area.evaluate((el) => !el.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'l', ctrlKey: true, bubbles: true, cancelable: true,
  })));
  assert.equal(wasPrevented, false);
  assert.equal(await input.count(), 0);
});

qa('N-8: first-run setup distinguishes local exercises from real relay traffic', async ({ page }) => {
  await page.getByRole('heading', { name: 'Create your user' }).waitFor();
  const copy = await page.locator('.login-points').innerText();
  assert.match(copy, /Cryptography 101[^.]*stay[^.]*in this browser/i);
  assert.match(copy, /Nostr 101[^.]*lab-hosted relays/i);
  assert.match(copy, /If you add a real relay[^.]*store your signed actions/i);
  assert.doesNotMatch(copy, /nothing is sent anywhere/i);
});
