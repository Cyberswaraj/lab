// Run against a private Vite dev server; external HTTP and WebSockets are intercepted.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const origin = process.env.QA_ORIGIN ?? 'http://127.0.0.1:3017';
const relay = 'wss://relay.qa-alpha.swaraj';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const context = await browser.newContext({ viewport: { width: 1536, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [], external = [], sockets = [], realFrames = [];
  page.on('pageerror', e => errors.push(e.message));
  await context.route('**/*', r => {
    if (new URL(r.request().url()).origin === origin) return r.continue();
    external.push(r.request().url());
    return r.abort();
  });
  await context.routeWebSocket(() => true, socket => {
    sockets.push(socket.url());
    if (new URL(socket.url()).hostname === 'example.net') {
      socket.onMessage(raw => {
        const frame = JSON.parse(raw.toString());
        realFrames.push(frame[0]);
        if (frame[0] === 'REQ') socket.send(JSON.stringify(['EOSE', frame[1]]));
        if (frame[0] === 'EVENT') socket.send(JSON.stringify(['OK', frame[1].id, true, '']));
      });
    } else socket.close();
  });
  const app = id => page.locator(`.window[data-app="${id}"]`).last();
  const button = (s, name) => s.getByRole('button', { name, exact: true });
  const lesson = page.locator('.lessons');
  const step = n => lesson.getByRole('button', { name: new RegExp(`^Step ${n}:`) }).click();
  const tick = name => lesson.locator('.lessons-tasks li').filter({ hasText: name });
  const done = name => tick(name).locator('.check svg').waitFor();
  const notDone = async name => assert.equal(await tick(name).locator('.check svg').count(), 0, name);

  const terminal = app('terminal');
  const run = async (line, expected) => {
    const input = terminal.locator('input:visible');
    await input.fill(line);
    await input.press('Enter');
    if (expected) await terminal.getByText(expected, { exact: false }).first().waitFor();
    else await input.waitFor();
  };
  const openCloud = async () => button(lesson, 'Open cloud.swaraj').click();
  const cloud = app('browser');
  // Reuse Vite's exact module URL (including a possible timestamp) rather than loading a second singleton.
  const moduleUrl = path => page.evaluate(path => performance.getEntriesByType('resource')
    .find(r => new URL(r.name).pathname === path)?.name ?? path, path);
  const pool = () => moduleUrl('/src/nostr/pool.ts');
  const frames = async () => page.evaluate(async source => (await import(source)).useRelayLog.getState().frames, await pool());
  const read = async (url, filters) => page.evaluate(async ({ url, filters, source }) => {
    const { fetchSnapshot } = await import(source);
    return fetchSnapshot({ client: 'qa', relays: [url], filters, timeoutMs: 2500 });
  }, { url, filters, source: await pool() });
  const reload = async () => {
    await page.reload();
    await page.locator('.login-user-btn').filter({ hasText: 'QA Alpha' }).click();
    await lesson.waitFor();
  };

  await page.goto(origin);
  await page.getByPlaceholder('e.g. Priya').fill('QA Alpha');
  await button(page, 'Create user and start').click();
  await button(page, 'Nostr 101').click();
  await lesson.getByRole('tablist').getByRole('button').last().click();
  await button(lesson, 'Next lesson').click();
  await lesson.getByRole('tablist').getByRole('button').last().click();
  await button(lesson, 'Next lesson').click();
  await lesson.getByRole('heading', { name: 'Get a VM', exact: true }).waitFor();
  await openCloud();
  await cloud.getByLabel('Fictitious account name').fill('Practice Operator');
  await button(cloud, 'Create simulated account').click();
  await done('Create a simulated account');
  await button(cloud, 'Provision VM').click();
  await done('Provision a VM');
  const ip = (await cloud.getByTestId('vm-ip').textContent()).trim();
  assert.match(ip, /^192\.0\.2\.\d+$/);
  assert.equal((await read(relay, [{}])).complete, false, 'missing DNS');

  await step(2);
  await button(lesson, 'Open Terminal').click();
  await run('ssh lab@192.0.2.254', 'No simulated VM at that address');
  await notDone('Connect to your VM');
  await run(`ssh lab@${ip}`, 'Connected to simulated VM');
  await done('Connect to your VM');
  await run('relay start', 'Install the relay first');
  await notDone('Start the relay service');
  await run('relay install', 'Installed');
  await run('relay start', 'Relay service is running');
  await done('Start the relay service');
  await run('relay route relay.other.swaraj', 'Use your assigned relay hostname');
  await notDone('Configure the TLS route');
  await run('relay route relay.qa-alpha.swaraj', 'TLS route configured');
  await done('Configure the TLS route');
  await run('exit', 'Disconnected from simulated VM');

  await step(3);
  await openCloud();
  await button(cloud, 'DNS').click();
  await cloud.getByLabel('IPv4 address').fill('192.0.2.254');
  await button(cloud, 'Save A record').click();
  await cloud.getByText('A record saved', { exact: false }).waitFor();
  await notDone('Point the A record at your VM');
  assert.equal((await read(relay, [{}])).complete, false);
  await cloud.getByLabel('IPv4 address').fill(ip);
  await button(cloud, 'Save A record').click();
  await done('Point the A record at your VM');
  assert.deepEqual(await read(relay, [{}]), { events: [], complete: true });
  for (const wrong of ['ws://relay.qa-alpha.swaraj', `${relay}:444`, `${relay}/wrong`, `${relay}.`, 'wss://absent.swaraj']) {
    assert.equal((await read(wrong, [{}])).complete, false, wrong);
  }

  await step(4);
  await button(lesson, 'Open Terminal').click();
  await run('nostr key new');
  await run(`nostr event -k 1 -c "Hello from my relay" --no-send ${relay}`, "but didn't send it");
  await notDone('Get an OK for your signed note');
  await run(`nostr event -k 1 -c "Hello from my relay" ${relay}`, `${relay}: OK`);
  await done('Get an OK for your signed note');
  const local = (await read(relay, [{ kinds: [1] }])).events[0];
  assert.equal(local.content, 'Hello from my relay');
  assert.ok((await frames()).some(f => f.relay === relay && f.data[0] === 'OK' && f.data[1] === local.id && f.data[2] === true));
  await notDone('Read the same event in Relay Inspector');
  await reload();
  await done('Get an OK for your signed note');
  await button(lesson, 'Open Relay Inspector').click();
  const inspector = app('inspector');
  const relayInput = inspector.getByPlaceholder('ws://localhost:7777');
  await relayInput.fill(relay);
  await relayInput.press('Enter');
  for (const entry of await inspector.locator('.inspector-relays li').all()) {
    if (!(await entry.textContent()).includes('relay.qa-alpha.swaraj')) await entry.getByRole('checkbox').uncheck();
  }
  await button(inspector, 'Edit as JSON').click();
  await inspector.locator('.inspector-json-edit').fill(JSON.stringify([{ ids: ['f'.repeat(64)] }]));
  await inspector.getByRole('button', { name: /Send REQ/ }).click();
  await inspector.getByText('No matching events').waitFor();
  await notDone('Read the same event in Relay Inspector');
  await inspector.locator('.inspector-json-edit').fill(JSON.stringify([{ ids: [local.id] }]));
  await inspector.getByRole('button', { name: /Send REQ/ }).click();
  await inspector.getByText('Hello from my relay', { exact: true }).first().waitFor();
  await done('Read the same event in Relay Inspector');
  await inspector.locator('.window-close').click();
  await button(lesson, 'Enable practice relay').click();
  await done('Enable the practice relay for the next lessons');
  await button(lesson, 'Next lesson').click();
  await lesson.getByRole('heading', { name: 'Open Chirp', exact: true }).waitFor();
  const log = await frames();
  assert.ok(log.some(f => f.relay === relay && f.data[0] === 'EOSE' && f.client === 'inspector'));

  // Check frames shared by all clients without contacting any external relay.
  const checks = await page.evaluate(async ({ relay, local, source, identity }) => {
    const { compareNewest, fetchSnapshot, publish, subscribe, useRelayLog } = await import(source);
    const { signAsMe } = await import(identity);
    const send = (event, dest = relay) => publish({ client: 'qa', event, relays: [dest], timeoutMs: 1500 });
    const snapshot = (filters) => fetchSnapshot({ client: 'qa', relays: [relay], filters });
    const [tampered] = await send({ ...local, content: 'tampered' });
    const [duplicate] = await send(local);
    const data = signAsMe(1, 'live transport test', [['t', 'practice']]);
    const profile = signAsMe(0, '{"name":"Disposable profile"}');
    const older = signAsMe(0, '{"name":"Older profile"}');
    const [first, second] = [profile, older].sort(compareNewest);
    const live = [];
    const sub = await new Promise(resolve => {
      const s = subscribe({ client: 'qa', relays: [relay], filters: [{ '#t': ['practice'], limit: 0 }],
        onEvent: e => live.push(e.id), onEose: () => resolve(s) });
    });
    await send(data);
    await send(first);
    const [stale] = await send(second);
    sub.close();
    const newer = signAsMe(1, 'after CLOSE', [['t', 'practice']]);
    await send(newer);
    const result = await snapshot([{ kinds: [0], limit: 1 }, { '#t': ['practice'], limit: 1 }]);
    const [native] = await send(local, 'wss://example.net');
    const frameTypes = useRelayLog.getState().frames.filter(f => f.data[1] === sub.id).map(f => f.data[0]);
    return { tampered, duplicate, live, liveId: data.id, stale, native, frameTypes, expected: [first.id, [data, newer].sort(compareNewest)[0].id].sort(),
      stored: result.events.map(e => e.id).sort(), complete: result.complete };
  }, { relay, local, source: await pool(), identity: await moduleUrl('/src/nostr/identity.ts') });
  assert.equal(checks.tampered.delivery, 'rejected');
  assert.match(checks.duplicate.message, /^duplicate:/);
  assert.equal(checks.stale.delivery, 'rejected');
  assert.deepEqual(checks.live, [checks.liveId]);
  assert.deepEqual(checks.frameTypes, ['REQ', 'EOSE', 'EVENT', 'CLOSE']);
  assert.equal(checks.complete, true);
  assert.deepEqual(checks.stored, checks.expected);
  assert.equal(checks.native.delivery, 'accepted');
  assert.equal((await read('wss://example.net', [{}])).complete, true);
  assert.deepEqual(realFrames.slice(0, 2), ['EVENT', 'REQ']);
  await reload();
  await lesson.getByRole('heading', { name: 'Open Chirp', exact: true }).waitFor();
  assert.deepEqual(await read(relay, [{ ids: [local.id] }]), { complete: true, events: [local] });
  await lesson.locator('.lessons-picker').click();
  await page.getByRole('menuitem').filter({ hasText: 'Host a Nostr relay' }).click();
  await step(4);
  await done('Read the same event in Relay Inspector');
  await done('Enable the practice relay for the next lessons');
  assert.deepEqual(errors, []);
  assert.deepEqual([...external, ...sockets].filter(url => new URL(url).hostname.replace(/\.$/, '').endsWith('.swaraj')), []);
  console.log('PASS signup, VM, simulated SSH/TLS/DNS, signed CLI write + Inspector read, reload, near misses, zero native .swaraj requests');
} finally {
  await browser.close();
}
