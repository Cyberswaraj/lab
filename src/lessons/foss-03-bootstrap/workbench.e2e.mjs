// Run against private Vite dev on loopback. Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE if needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const origin = process.env.LAB_ORIGIN ?? 'http://127.0.0.1:3023';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright-core');

test('bootstrap workbench: real artifacts, editable behavior, broken seed and recovery', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const external = [];
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith(`${origin}/`)) return route.continue();
      external.push(url);
      return route.abort();
    });
    await context.routeWebSocket('**/*', (route) => route.close());
    const page = await context.newPage();
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Isolated worktree only: the FOSS course is registered in a separate branch.
    if (process.env.BOOTSTRAP_ISOLATED === '1') {
      await page.route('**/src/os/courses.ts', async (route) => {
        const response = await route.fetch();
        const script = await response.text();
        if (script.includes('foss-101')) return route.fulfill({ response });
        const body = script.replace(/(const courses\s*=\s*\[)/, '$1{id: "foss-101", title: "FOSS 101"},');
        assert.notEqual(body, script, 'isolated course registration inserted');
        await route.fulfill({ response, body });
      });
    }
    const button = (name) => page.getByRole('button', { name, exact: true });
    const textbox = (name) => page.getByRole('textbox', { name, exact: true });
    const done = (text) => page.locator('.lessons-tasks li.is-done').filter({ hasText: text });
    const fault = () => page.getByRole('alert').innerText();

    await page.goto(origin);
    await page.getByPlaceholder('e.g. Priya').fill('Local Builder');
    await button('Create user and start').click();
    await button('FOSS 101').click();
    await page.getByTitle('Choose a lesson').click();
    await page.locator('.kit-menu-item').filter({ hasText: 'Bootstrappable Builds' }).click();
    await button('Step 2: Build and run').click();
    assert.equal(await button('Compile note program').isDisabled(), true);
    assert.equal(await button('Run note program').isDisabled(), true);
    await button('Assemble compiler').click();
    assert.match(await page.getByLabel('Compiler bytes').innerText(), /^01 03 48 04 0a 00/);
    await page.locator('summary').filter({ hasText: 'Trace ·' }).click();
    await page.getByText('First 8 writes, shown as instruction offset → output byte.', { exact: true }).waitFor();
    assert.match(await page.locator('.bootstrap-details pre').filter({ hasText: '40 → 01' }).innerText(), /40 → 03/);
    await page.locator('summary').filter({ hasText: 'Trace ·' }).click();
    await button('Compile note program').click();
    const targetBytes = page.getByLabel('Note program bytes');
    assert.equal(await targetBytes.innerText(), '0d 00 0b 0a 02 0d 01 00');
    await button('Compile note program').click();
    assert.equal(await targetBytes.innerText(), '0d 00 0b 0a 02 0d 01 00');

    const note = textbox('Note buffer');
    const paste = textbox('Import text');
    const source = textbox('Note source');
    await note.fill('Café');
    await button('Run note program').click();
    assert.equal(await done('Import text into the note buffer').count(), 0);
    await note.fill('Café');
    await paste.fill('Second line 🗒️');
    await button('Run note program').click();
    assert.equal(await note.inputValue(), 'Café\nSecond line 🗒️');
    assert.equal(await done('Import text into the note buffer').count(), 1);
    if (process.env.BOOTSTRAP_SCREENSHOT) await page.screenshot({ path: process.env.BOOTSTRAP_SCREENSHOT, animations: 'disabled' });

    await source.fill('pas');
    assert.equal(await button('Run note program').isDisabled(), true);
    await button('Compile note program').click();
    assert.match(await fault(), /got EOF/);
    assert.equal(await targetBytes.count(), 0);
    await source.fill('paste');
    await button('Compile note program').click();
    assert.equal(await targetBytes.innerText(), '0d 01 00');
    await paste.fill('Replacement');
    await button('Run note program').click();
    assert.equal(await note.inputValue(), 'Replacement');

    await page.getByText('Inspect seed bytes and compiler hex', { exact: true }).click();
    const compilerHex = textbox('Compiler hex source');
    const originalHex = await compilerHex.inputValue();
    await compilerHex.fill(originalHex + 'a');
    await button('Assemble compiler').click();
    assert.match(await fault(), /code 02/);
    assert.equal(await done('Break the seed and observe the fault').count(), 0);
    await compilerHex.fill(originalHex);
    await button('Assemble compiler').click();
    await button('Compile note program').click();
    await button('Break seed byte').click();
    assert.equal(await page.getByLabel('Compiler bytes').count(), 0);
    assert.equal(await button('Run note program').isDisabled(), true);
    await button('Assemble compiler').click();
    assert.match(await fault(), /VM offset 00: Unknown opcode ff/);
    assert.equal(await button('Compile note program').isDisabled(), true);
    assert.equal(await done('Break the seed and observe the fault').count(), 1);
    await button('Restore seed byte').click();
    await button('Assemble compiler').click();
    await button('Compile note program').click();
    assert.equal(await targetBytes.innerText(), '0d 01 00');
    assert.equal(await button('Run note program').isEnabled(), true);
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  } finally {
    await browser.close();
  }
});
