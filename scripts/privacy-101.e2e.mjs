// Privacy 101 end to end. Run against Vite on loopback: LAB_ORIGIN=http://127.0.0.1:3061 node --test scripts/privacy-101.e2e.mjs
// Optional: PRIVACY_SHOTS=<dir> saves a screenshot after each lesson.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const origin = process.env.LAB_ORIGIN ?? 'http://127.0.0.1:3061';
const shots = process.env.PRIVACY_SHOTS;
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright-core');

test('Privacy 101: tracking, pricing, phone hardening, photo metadata and threat model, offline', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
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
    await context.routeWebSocket('**/*', (route) => route.close()); // includes Vite HMR: no reloads mid-run
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (m) => m.type() === 'error' && !/WebSocket|Vite server/.test(m.text()) && errors.push(`${m.text()} ${m.location().url}`));

    const lesson = page.locator('.window[data-app=lessons]');
    const web = page.locator('.window[data-app=browser]');
    const phone = page.locator('.window[data-app=phone]');
    const dock = page.getByRole('navigation', { name: 'Dock' });
    const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
    const done = (text) => lesson.locator('.lessons-tasks li.is-done').filter({ hasText: text });
    const expectDone = async (text) => { await done(text).waitFor(); };
    const expectNotDone = async (text) => assert.equal(await done(text).count(), 0, `${text} should not be done yet`);
    const focusLessons = async () => {
      const launcher = button('Lessons', dock);
      if (!(await launcher.getAttribute('class')).includes('is-active')) await launcher.click();
    };
    const next = async () => { await focusLessons(); await lesson.getByRole('button', { name: /^Next( lesson)?$/ }).click(); };
    const quiz = async (wrong, right) => {
      await focusLessons();
      await button(wrong, lesson).click();
      await lesson.locator('.quiz-explain').filter({ hasText: 'Not quite.' }).waitFor();
      await button(right, lesson).click();
      await lesson.locator('.quiz-explain').filter({ hasText: 'Right.' }).waitFor();
    };
    const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' }); };
    const go = async (url) => {
      await web.locator('.browser-address-view').click();
      await web.getByLabel('Address').fill(url);
      await web.getByLabel('Address').press('Enter');
    };
    const tap = (name) => button(name, phone).click();
    const toggle = (label) => phone.locator('.phone-row').filter({ hasText: label }).locator('input').click();

    await page.goto(origin);
    await page.getByPlaceholder('e.g. Priya').fill('Asha');
    await button('Create user and start').click();
    await lesson.getByRole('button', { name: /Privacy 101/ }).click();

    // 1. Why privacy matters: reading + quiz, no apps.
    await lesson.getByRole('heading', { name: 'Not about hiding' }).waitFor();
    await next();
    await next();
    await quiz('Only criminals need privacy, so they should be fine', 'Data about you can change your prices and what you see');
    await shot('1-why');
    await next();

    // 2. What a tracker learns.
    assert.equal(await button('Browser', dock).count(), 1);
    assert.equal(await button('Phone', dock).count(), 0);
    await next();
    await button('Open askdoc.swaraj', lesson).click();
    await web.getByRole('link', { name: 'Can’t sleep? What actually helps' }).click();
    await expectDone('Read the sleep article on askdoc.swaraj');
    await web.getByText('DreamWell gummies').waitFor();
    await go('askdoc.swaraj/money');
    await expectDone('Read the money article on askdoc.swaraj');
    await go('gamezone.swaraj/starfall');
    await expectDone('Read the Starfall Odyssey review on gamezone.swaraj');
    await next();
    await go('adnet.swaraj');
    await web.getByRole('heading', { name: 'Your ad profile' }).waitFor();
    for (const label of ['Trouble sleeping', 'Money worries', 'Gaming', 'Plays on PlayStation']) await web.getByText(label, { exact: true }).waitFor();
    await expectDone('See an AdNet profile with at least two pain points');
    await quiz('askdoc.swaraj asked you about your salary in a hidden form', 'Its tag on the page reported the visit under your cookie ID');
    await shot('2-trackers');
    await next();

    // 3. Same game, different price.
    await next();
    await go('bazaar.swaraj/starfall');
    const price = web.getByLabel('Price');
    assert.equal(await price.innerText(), '₹3,899');
    await expectDone('See a price raised by your ad profile');
    await button('LAB X-RAY Show how this price was set', web).click();
    await web.getByText('Keen gamers pay more', { exact: false }).waitFor();
    await next();
    // Near-miss: clearing cookies without blocking gives a plain price but the tracker still runs, so no credit.
    await web.getByRole('button', { name: 'Privacy shield' }).click();
    await web.getByRole('button', { name: 'Clear cookies and site data' }).click();
    await expectDone('Clear the AdNet cookie');
    await web.getByRole('button', { name: 'Privacy shield' }).click();
    await go('bazaar.swaraj/starfall');
    await page.waitForTimeout(300);
    await expectNotDone('See the plain price with the tracker blocked');
    await web.getByRole('button', { name: 'Privacy shield' }).click();
    await web.getByRole('checkbox', { name: /Block trackers/ }).check();
    await expectDone('Turn on tracker blocking');
    await web.getByRole('button', { name: 'Clear cookies and site data' }).click();
    await web.getByRole('button', { name: 'Privacy shield' }).click();
    await go('bazaar.swaraj/starfall');
    assert.equal(await price.innerText(), '₹2,999');
    await expectDone('See the plain price with the tracker blocked');
    await next();
    await go('adnet.swaraj');
    await web.getByText(/We also keep 2 older profiles/).waitFor();
    await expectDone('See that AdNet no longer recognises your browser');
    await quiz('AdNet deleted it, because the cookie it belonged to is gone', 'AdNet keeps it; it just can’t link your new visits to it');
    await shot('3-pricing');
    await next();

    // 4. Harden and switch.
    assert.equal(await button('Phone', dock).count(), 1);
    assert.equal(await button('Browser', dock).count(), 0);
    await button('Open Phone', lesson).click();
    await tap('WhatsApp');
    await toggle('End-to-end encrypted backup');
    await expectDone('Turn on WhatsApp’s end-to-end encrypted backup');
    await tap('‹ Home');
    await tap('Settings');
    await toggle('Lockdown mode');
    await expectDone('Turn on Lockdown mode');
    await tap('‹ Home');
    await next();
    await phone.click({ position: { x: 20, y: 60 } });
    await tap('Instagram');
    await tap('Uninstall and add instagram.com to home screen');
    await expectDone('Replace the Instagram app with instagram.com');
    await next();
    await tap('App Store');
    for (const n of ['Signal', 'Proton Mail', 'Brave', 'FUTO Keyboard']) {
      await phone.locator('.phone-store-item').filter({ hasText: n }).getByRole('button', { name: 'Install' }).click();
    }
    await expectDone('Install Signal');
    await expectDone('Install Proton Mail');
    await expectDone('Install Brave');
    await expectNotDone('Make FUTO Keyboard the default keyboard');
    await tap('‹ Home');
    await tap('Settings');
    await phone.locator('.phone-row').filter({ hasText: 'Default keyboard' }).locator('select').selectOption('futo');
    await phone.locator('.phone-row').filter({ hasText: 'Private DNS' }).locator('select').selectOption('nextdns');
    await expectDone('Make FUTO Keyboard the default keyboard');
    await expectDone('Set Private DNS to NextDNS');
    await shot('4-apps');
    await next();
    await quiz('The website shows fewer posts, so there is less to track', 'The browser limits what the page can reach on your phone');
    await next();

    // 5. Protest-ready phone and photos.
    await button('Open Phone', lesson).click();
    await toggle('Fingerprint & face unlock');
    await toggle('Allow 2G');
    await toggle('Airplane mode');
    await expectDone('Turn off fingerprint and face unlock');
    await expectDone('Turn off 2G');
    await expectDone('Turn on Airplane mode');
    await next();
    await phone.click({ position: { x: 20, y: 60 } });
    await tap('‹ Home');
    await tap('Gallery');
    await tap('Send to computer (~/Pictures)');
    await expectDone('Send the protest photo to ~/Pictures');
    await button('Open Files', lesson).click();
    const files = page.locator('.window[data-app=files]');
    await files.getByText('Pictures', { exact: true }).first().dblclick();
    await files.getByText('IMG_20261115_164210.jpg', { exact: true }).dblclick();
    const viewer = page.locator('.window[data-app=fileopener]');
    await viewer.getByText('12.97717° N, 77.57783° E').waitFor();
    await viewer.getByText('Meera Nair').waitFor();
    await expectDone('Find the GPS location hidden in the photo');
    await shot('5-photo-meta');
    await next();
    await expectNotDone('Open the clean copy and confirm nothing is left');
    await button('Save a copy without metadata', viewer).click();
    await expectDone('Save a copy without metadata');
    await files.click({ position: { x: 200, y: 15 } });
    await files.getByText('IMG_20261115_164210-clean.jpg', { exact: true }).dblclick();
    await page.locator('.window[data-app=fileopener]').getByText('No metadata').first().waitFor();
    await expectDone('Open the clean copy and confirm nothing is left');
    await shot('5-photo-clean');
    await quiz('Only what is visible in the picture itself', 'Where and when it was taken, and on which phone');
    await next();

    // 6. Threat model.
    await next();
    await lesson.getByLabel('Where I am').check();
    await lesson.getByLabel('Advertisers and data brokers').check();
    await lesson.getByLabel('Police or government').check();
    await button('Save to ~/Documents/threat-model.txt', lesson).click();
    await expectDone('Save a threat model to ~/Documents/threat-model.txt');
    await button('Files', dock).click();
    await files.getByText('Documents', { exact: true }).first().dblclick();
    await files.getByText('threat-model.txt', { exact: true }).dblclick();
    const editor = page.locator('.window[data-app=texteditor]');
    await editor.getByText(/Strip photo metadata/).waitFor();
    await expectDone('Open threat-model.txt in the Text Editor');
    await shot('6-threat-model');
    await next();
    await quiz('Install GrapheneOS and Linux this weekend, before anything else', 'Decide what they want to protect and from whom, then do one step');
    await button('Finish course', lesson).click();
    await lesson.getByRole('heading', { name: 'Choose a course' }).waitFor();

    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
  } finally {
    await browser.close();
  }
});
