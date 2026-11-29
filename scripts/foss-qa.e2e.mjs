// Run against a private Vite preview. Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE if needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright-core');
const origin = process.env.FOSS_QA_ORIGIN ?? 'http://127.0.0.1:3037';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('FOSS course: permission gates, patch and run, diagnose mismatch, reproduce and run publisher bytes', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    await context.route('**/*', (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await context.routeWebSocket('**/*', () => {});
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error));
    await page.goto(origin);
    page.setDefaultTimeout(5000);
    const button = (name) => page.getByRole('button', { name, exact: true });
    const click = (name) => button(name).click();
    const download = async (name) => {
      const [file] = await Promise.all([page.waitForEvent('download'), click(name)]);
      return readFile(await file.path());
    };
    const done = () => page.locator('.lessons-tasks li.is-done').count();
    await page.getByPlaceholder('e.g. Priya').fill('FOSS QA');
    await click('Create user and start');
    await page.locator('.desktop').waitFor();
    if (await button('FOSS 101').isVisible()) {
      await click('FOSS 101');
    } else {
      // The old, non-scrolling sidebar picker needs more height for every course item.
      await page.setViewportSize({ width: 1280, height: 1024 });
      await page.getByTitle('Choose a lesson').click();
      await page.getByRole('menuitem').filter({ hasText: 'Who gets to change the code?' }).click();
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await click('Step 2: Inspect, patch, rebuild');
    const edition = page.getByLabel('Edition');
    const source = page.getByRole('textbox', { name: 'Toy source' });
    assert.equal(await source.count(), 0);
    assert.equal(await button('Build your copy').count(), 0);
    await click('Run published copy');
    await page.getByText('Hello from Closed!', { exact: true }).waitFor();
    await edition.selectOption('view');
    assert.equal(await source.getAttribute('readonly'), '');
    assert.equal(await button('Build your copy').count(), 0);
    await edition.selectOption('open');
    assert.equal(await source.isEditable(), true);
    await click('Build your copy');
    await click('Run your build');
    assert.equal(await done(), 0);
    await source.fill('print "Namaste, Lab!"\nalert(1)');
    await click('Build your copy');
    await page.getByRole('alert').waitFor();
    assert.equal(await button('Run your build').isDisabled(), true);
    await source.fill('print "Namaste, Lab!"');
    await click('Build your copy');
    const patched = await download('Download your build');
    assert.ok(patched.includes(Buffer.from('Namaste, Lab!')));
    await click('Run your build');
    await page.getByRole('status').getByText('Namaste, Lab!', { exact: true }).waitFor();
    assert.equal(await done(), 1);

    await click('Next lesson');
    await click('Step 2: Rebuild and compare');
    const downloadA = () => download('Download Builder A');
    const downloadB = () => download('Download Builder B');
    const buildBoth = async () => { await click('Build on Builder A'); await click('Build on Builder B'); };
    const freezeTime = page.getByRole('checkbox', { name: /Freeze timestamp/ });
    const normalizePath = page.getByRole('checkbox', { name: /Normalize build path/ });
    const verify = () => click('Compare artifacts');
    await buildBoth();
    await verify();
    const rawA = await downloadA();
    const rawB = await downloadB();
    assert.notEqual(hash(rawA), hash(rawB));
    assert.ok(rawA.includes(Buffer.from('/home/ana/hello-lab')));
    assert.ok(rawB.includes(Buffer.from('/build/bo/hello-lab')));
    assert.equal(await done(), 1);
    assert.equal(await button('Run verified build').isDisabled(), true);
    await freezeTime.check();
    assert.equal(await button('Compare artifacts').isDisabled(), true);
    await buildBoth();
    await verify();
    const frozenA = await downloadA();
    const frozenB = await downloadB();
    const metadataStart = 7;
    const epochOf = (bytes) => bytes.subarray(metadataStart, metadataStart + bytes[5]).toString().split('\n')[0];
    assert.notEqual(epochOf(rawA), epochOf(rawB));
    assert.equal(epochOf(frozenA), epochOf(frozenB));
    assert.notEqual(hash(frozenA), hash(frozenB));
    assert.equal(await done(), 1);
    assert.equal(await button('Run verified build').isDisabled(), true);
    await normalizePath.check();
    await buildBoth();
    await verify();
    await page.getByText('Both builds match the publisher byte for byte.', { exact: true }).waitFor();
    const publisher = await download('Download publisher release');
    assert.deepEqual(await downloadA(), publisher);
    assert.deepEqual(await downloadB(), publisher);
    assert.equal(await page.getByText(hash(publisher), { exact: true }).count(), 3);
    assert.equal(await done(), 2);
    await click('Run verified build');
    await page.getByText('Hello, Lab!', { exact: true }).waitFor();
    assert.equal(await done(), 3);
    await freezeTime.uncheck();
    assert.equal(await button('Run verified build').isDisabled(), true);
    assert.equal(await button('Compare artifacts').isDisabled(), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
