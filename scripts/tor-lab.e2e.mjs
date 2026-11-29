// Run against Vite on loopback port 3052. Use TOR_ISOLATED=1 only before course registration is integrated.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const origin = process.env.LAB_ORIGIN ?? 'http://127.0.0.1:3052';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright-core');

test('compare routes, inspect observer evidence, and finish the Tor & Web Privacy lesson without outside requests', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    const external = [];
    const errors = [];
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (new URL(url).origin === origin) return route.continue();
      external.push(url);
      return route.abort();
    });
    await context.routeWebSocket('**/*', (route) => {
      if (new URL(route.url()).host !== new URL(origin).host) external.push(route.url());
      return route.close();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5500);
    page.on('pageerror', (error) => errors.push(error.message));
    if (process.env.TOR_ISOLATED === '1') {
      await page.route('**/src/os/courses.ts', async (route) => {
        const response = await route.fetch();
        const script = await response.text();
        if (script.includes('tor-101')) return route.fulfill({ response });
        const body = script.replace(/(const courses\s*=\s*\[[\s\S]*?)(\];)/, '$1,{id: "tor-101", title: "Tor & Web Privacy"}$2');
        assert.notEqual(body, script);
        await route.fulfill({ response, body });
      });
    }
    const lesson = page.locator('.window[data-app=lessons]');
    const lab = page.locator('.window[data-app=privacy-lab]');
    const dock = page.getByRole('navigation', { name: 'Dock' });
    const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
    const pick = (name) => button(name, lab).click();
    const taskDone = (text) => lesson.locator('.lessons-tasks li.is-done').filter({ hasText: text });
    const dockLab = () => button('Privacy Lab', dock).click();
    const next = async () => {
      const launcher = button('Lessons', dock);
      if (!(await launcher.getAttribute('class')).includes('is-active')) await launcher.click();
      await button('Next', lesson).click();
    };
    const view = lab.getByRole('region', { name: 'Observer view' });
    const fact = async (label, value) => {
      const row = view.locator('dl > div').filter({ has: page.getByText(label, { exact: true }) });
      assert.equal(await row.locator('dd').innerText(), value);
    };

    await page.goto(origin);
    await page.getByPlaceholder('e.g. Priya').fill('Local Reader');
    await button('Create user and start').click();
    await lesson.getByRole('button', { name: /Tor.*(?:Privacy|101)/ }).click();
    assert.equal(await button('Privacy Lab', dock).count(), 1);
    await next();
    await button('Open Privacy Lab', lesson).click();
    await lab.getByText('newsroom.swaraj', { exact: true }).waitFor();
    assert.equal(await lab.locator('a, iframe, form, input').count(), 0);
    await pick('Newsroom');
    assert.equal(await taskDone('Inspect the local network on Direct HTTP').count(), 0);
    await pick('Local network / ISP');
    await fact('Request and response', 'Readable by this observer');
    assert.equal(await taskDone('Inspect the local network on Direct HTTP').count(), 1);
    await pick('Direct HTTPS');
    await pick('Local network / ISP');
    await fact('Request and response', 'Encrypted to this observer');
    assert.equal(await taskDone('Inspect the local network on Direct HTTPS').count(), 1);

    await next();
    await dockLab();
    await pick('Tor + HTTP');
    await pick('Exit relay');
    await fact('Request and response', 'Readable by this observer');
    assert.equal(await taskDone('Inspect the exit relay on Tor + HTTP').count(), 1);
    await pick('Tor + HTTPS');
    await pick('Exit relay');
    await fact('Request and response', 'Encrypted to this observer');
    assert.equal(await taskDone('Inspect the exit relay on Tor + HTTPS').count(), 1);
    await pick('Entry guard');
    await fact('Reader IP', 'Reader’s IP is visible');
    assert.equal(await taskDone('Inspect the entry guard on Tor + HTTPS').count(), 1);

    await next();
    await dockLab();
    await pick('Onion service');
    assert.equal(await button('Exit relay', lab).count(), 0);
    const address = lab.getByLabel('Simulated address');
    assert.equal(await address.innerText(), 'Newsroom onion service — mock label only');
    await pick('Rendezvous relay');
    await fact('Reader IP', 'Reader’s IP is not visible');
    assert.equal(await taskDone('Inspect the rendezvous relay').count(), 1);
    await pick('Newsroom');
    await fact('Personal account', 'No account identifier sent');
    assert.equal(await taskDone('Inspect the onion newsroom before signing in').count(), 1);
    assert.equal(await taskDone('Inspect the onion newsroom after signing in').count(), 0);
    await pick('Use mock personal account');
    await fact('Personal account', 'Mira Rao · personal reader account');
    await fact('Reader IP', 'Reader’s IP is not visible');
    assert.equal(await taskDone('Inspect the onion newsroom after signing in').count(), 1);
    if (process.env.TOR_SCREENSHOT) await page.screenshot({ path: process.env.TOR_SCREENSHOT, animations: 'disabled' });
    await pick('Sign out of mock account');
    await fact('Personal account', 'No account identifier sent');
    const edge = await lab.locator('.window-edge-e').boundingBox();
    const edgeX = edge.x + edge.width / 2;
    const edgeY = edge.y + edge.height / 2;
    await page.mouse.move(edgeX, edgeY);
    await page.mouse.down();
    await page.mouse.move(edgeX - 315, edgeY);
    await page.mouse.up();
    const narrow = lab.locator('.privacy-lab');
    assert.ok(await narrow.evaluate((element) => element.clientWidth < 450 && element.clientWidth >= element.scrollWidth));
    assert.equal(await lab.locator('.privacy-workspace').evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length), 1);
    await pick('Use mock personal account');
    await fact('Personal account', 'Mira Rao · personal reader account');
    if (process.env.TOR_NARROW_SCREENSHOT) await page.screenshot({ path: process.env.TOR_NARROW_SCREENSHOT, animations: 'disabled' });

    await next();
    await button('Nothing about the visitor because the visit never used a public exit.', lesson).click();
    await lesson.locator('.quiz-explain').filter({ hasText: 'Not quite.' }).waitFor();
    await button('The newsroom can link the visit to that account.', lesson).click();
    await lesson.locator('.quiz-explain').filter({ hasText: 'Right.' }).waitFor();
    await button('Finish course', lesson).click();
    await lesson.getByRole('heading', { name: 'Choose a course' }).waitFor();
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  } finally {
    await browser.close();
  }
});
