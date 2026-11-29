// Run against a local Lab with LAB_ORIGIN, PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright-core');
const origin = process.env.LAB_ORIGIN ?? 'http://127.0.0.1:3053';

for (const width of [1340, 900]) test(`Mesh Lab learns, reroutes, queues and delivers at ${width}px without external access`, async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const external = [], sockets = [], errors = [];
    await page.route('**/*', (route) => {
      if (route.request().url().startsWith(`${origin}/`)) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    await page.routeWebSocket('**/*', (socket) => { sockets.push(socket.url()); socket.close(); });
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(4000);
    await page.goto(origin);
    await page.getByPlaceholder('e.g. Priya').fill('Mesh Learner');
    const button = (name, within = page) => within.getByRole('button', { name, exact: true });
    await button('Create user and start').click();
    const lessons = page.locator('.window[data-app="lessons"]');
    await lessons.getByRole('button', { name: /^Mesh/ }).click();
    const dock = page.getByRole('navigation', { name: 'Dock' });
    assert.deepEqual(await dock.locator('.dock-item').evaluateAll((items) => items.map((item) => item.ariaLabel)), ['Lessons', 'Mesh Lab']);
    await button('Next', lessons).click();
    await button('Open Mesh Lab', lessons).click();
    const app = page.locator('.window[data-app="mesh-lab"]');
    const map = app.getByRole('img', { name: 'Mesh topology' });
    const routes = app.getByRole('region', { name: 'Routing' });
    const outbox = app.getByRole('region', { name: 'Message outbox' });
    await map.waitFor();
    await routes.getByText('Destination not announced yet').waitFor();
    assert.ok(await button('Send message', app).isDisabled());
    const send = async (text) => {
      await app.getByLabel('Message text').fill(text);
      await button('Send message', app).click();
      return outbox.getByRole('listitem').filter({ hasText: text });
    };
    await button('Announce Shelter Desk', app).click();
    await routes.getByText('3 hops · Forwarding path').waitFor();
    const first = await send('Internet path check');
    await first.getByText('Delivered', { exact: true }).waitFor();
    await first.getByText('Internet uplink', { exact: true }).waitFor();
    await button('Cut internet uplink', app).click();
    await routes.getByText('4 hops · Forwarding path').waitFor();
    const radio = await send('Radio path check');
    await radio.getByText('Delivered', { exact: true }).waitFor();
    await radio.getByText('LoRa route', { exact: true }).waitFor();
    await button('Cut ridge radio', app).click();
    await routes.getByText('No path across the partition').waitFor();
    const waiting = await send('Hold this at Field Team');
    await waiting.getByText('Queued at sender', { exact: true }).waitFor();
    assert.equal(await waiting.getByText(/delivered/i).count(), 0);
    await button('Announce Shelter Desk', app).click();
    await waiting.getByText('Queued at sender', { exact: true }).waitFor();
    await button('Restore ridge radio', app).click();
    await waiting.getByText('Delivered after retry', { exact: true }).waitFor();
    await waiting.getByText('LoRa route', { exact: true }).waitFor();
    assert.equal(await waiting.count(), 1);
    assert.equal(await outbox.getByRole('listitem').count(), 3);
    await button('Restore internet uplink', app).waitFor();
    await app.getByLabel('Sender').selectOption('desk');
    await routes.getByText('Destination not announced yet').waitFor();
    await button('Announce Field Team', app).click();
    await routes.getByText(/Next hop: Town · Shelter Desk → Town/).waitFor();
    const bounds = await app.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1, 'window fits the viewport');
    if (width >= 1300) {
      const lessonBounds = await lessons.boundingBox();
      assert.ok(bounds.x + bounds.width <= lessonBounds.x, 'the tool opens next to the lesson');
    }
    if (process.env.MESH_QA_SCREENSHOT) {
      await app.locator('.mesh-lab').evaluate((el) => el.scrollTop = 0);
      await page.screenshot({ path: `${process.env.MESH_QA_SCREENSHOT}-${width}.png` });
    }
    await button('Lessons', dock).click();
    await lessons.getByText('Done! Press Next to continue.').waitFor();
    assert.equal(await lessons.locator('.lessons-tasks .is-done').count(), 5);
    await button('Next', lessons).click();
    await button('A radio path returned and the sender retried', lessons).click();
    await lessons.getByText('Right.', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    assert.deepEqual(sockets, []);
  } finally {
    await browser.close();
  }
});