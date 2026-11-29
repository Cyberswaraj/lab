// Local browser regression suite; run against a strict preview on 127.0.0.1:3014.
// Optional PLAYWRIGHT_MODULE (absolute path to playwright-core) and CHROMIUM_PATH.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE) : 'playwright-core');
const app = process.env.QA_ORIGIN ?? 'http://127.0.0.1:3014';
const bobSecret = hexToBytes('00'.repeat(31) + '03');
const bob = bytesToHex(schnorr.getPublicKey(bobSecret));
const ravi = 'c'.repeat(64);
const servers = [];
const approved = new Set();
const id = (e) => sha256(utf8ToBytes(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])));

async function relay({ refuse = false } = {}) {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  servers.push(server);
  await once(server, 'listening');
  const url = `ws://127.0.0.1:${server.address().port}`;
  approved.add(url + '/');
  const wire = [];
  const note = { pubkey: bob, created_at: Math.floor(Date.now() / 1000) - 60, kind: 1, tags: [], content: 'Bob’s loopback note' };
  note.id = bytesToHex(id(note));
  note.sig = bytesToHex(schnorr.sign(id(note), bobSecret));
  const stored = new Map([[note.id, note]]);
  server.on('connection', (ws) => ws.on('message', (raw) => {
    const [type, value, ...filters] = JSON.parse(raw);
    const send = (data) => { wire.push(['in', data]); ws.send(JSON.stringify(data)); };
    wire.push(['out', [type, value, ...filters]]);
    if (type === 'REQ') {
      for (const ev of stored.values()) {
        if (filters.some((f) => (!f.kinds || f.kinds.includes(ev.kind)) && (!f.authors || f.authors.includes(ev.pubkey)))) send(['EVENT', value, ev]);
      }
      send(['EOSE', value]);
    }
    if (type === 'EVENT') {
      const e = value;
      const valid = bytesToHex(id(e)) === e.id && schnorr.verify(hexToBytes(e.sig), id(e), hexToBytes(e.pubkey));
      if (!refuse && valid) stored.set(e.kind === 0 || e.kind === 3 ? `${e.pubkey}/${e.kind}` : e.id, e);
      send(['OK', e.id, valid && !refuse, !valid ? 'invalid: bad id or signature' : refuse ? 'blocked: fixture refusal' : '']);
    }
  }));
  return { url, wire, events: (kind) => wire.filter(([d, f]) => d === 'out' && f[0] === 'EVENT' && f[1].kind === kind).map(([, f]) => f[1]), latest: (kind) => [...stored.values()].filter((e) => e.kind === kind).at(-1) };
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--disable-background-networking'] });
async function check(name, scenario) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => new URL(r.request().url()).origin === app && ['GET', 'HEAD'].includes(r.request().method()) ? r.continue() : r.abort());
  await ctx.routeWebSocket('**/*', (r) => approved.has(new URL(r.url()).href) ? r.connectToServer() : r.close({ code: 1008, reason: 'Nonfixture WebSocket blocked' }).catch(() => {}));
  const p = await ctx.newPage();
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  const q = (s) => p.locator(s), lesson = q('.lessons'), win = (app) => q(`.window[data-app="${app}"]`);
  const button = (name, root = p) => root.getByRole('button', { name, exact: typeof name === 'string' });
  const dock = (name) => q(`.dock [aria-label="${name}"]`).click();
  const close = (app) => button('Close', win(app)).first().click();
  const next = () => button('Next', lesson).click();
  const pick = async (name) => { await q('.lessons-picker').click(); await p.getByText(new RegExp(`^\\d\\d\\s+${name}$`)).last().click(); };
  const run = async (command) => {
    const input = q('.terminal-input');
    await input.fill(command);
    await input.press('Enter');
    await q('.terminal-busy').waitFor({ state: 'detached', timeout: 11000 });
    return win('terminal').innerText();
  };
  const add = async (url) => { await lesson.getByPlaceholder('wss://relay.example.com').fill(url); await button('Add relay', lesson).click(); };
  const ticks = async () => (await lesson.locator('.lessons-tasks li .lessons-task-text').evaluateAll((els) => els.map((e) => e.closest('li').classList.contains('is-done'))));
  const waitTicks = async (n) => { await lesson.locator('.lessons-tasks li.is-done .lessons-task-text').nth(n - 1).waitFor(); };
  const removeDefaults = () => run('nostr relays remove wss://abc.relay.cyberswaraj.org wss://xyz.relay.cyberswaraj.org');
  const setRelay = async (r) => { await removeDefaults(); await run(`nostr relays add ${r.url}`); };
  const openFlock = async (path = '') => {
    await dock('Browser'); await q('.browser-address-view').click();
    const address = q('.browser-address input'); await address.fill('flock.lab' + path); await address.press('Enter');
  };
  try {
    await p.goto(app);
    await p.getByPlaceholder(/e\.g\. Priya/).fill('Loopback QA');
    await button(/create user and start/i).click();
    await button('Nostr 101', lesson).click();
    await button('Free Play', q('.topbar')).click();
    await dock('Terminal');
    await run('nostr key new');
    await scenario({ p, q, win, button, dock, close, next, pick, run, add, ticks, waitTicks, removeDefaults, setRelay, openFlock });
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}`);
  } catch (e) {
    process.exitCode = 1;
    console.error(`FAIL ${name}: ${e.stack}`);
  } finally { await ctx.close(); }
}

try {
  await check('N-1 first follow, write-only refusal, preserved readback, second follow', async ({ q, close, dock, next, pick, run, setRelay }) => {
    const a = await relay(); await setRelay(a);
    await run(`nostr follow ${bob}`);
    assert.deepEqual(a.latest(3)?.tags, [['p', bob]]);
    await close('terminal'); await pick('Relays'); await next();
    const read = q('.lessons .nostrui-relays tbody tr').filter({ hasText: a.url }).getByRole('checkbox').first();
    await read.uncheck(); await dock('Terminal');
    assert.match(await run(`nostr follow ${ravi}`), /Enable Read on every write relay/i);
    assert.equal(a.events(3).length, 1);
    await close('terminal'); await read.check(); await dock('Terminal');
    await run(`nostr follow ${ravi}`);
    assert.deepEqual(a.latest(3)?.tags, [['p', bob], ['p', ravi]]);
    assert.match(await run('nostr follows --json'), new RegExp(ravi));
  });
  await check('N-2 no write relay or OK true means no success text or credit', async ({ pick, run, ticks, removeDefaults }) => {
    await pick('Follows and many relays'); await removeDefaults();
    assert.doesNotMatch(await run(`nostr follow ${bob}`), /\nfollowing npub/);
    assert.deepEqual(await ticks(), [false]);
    const bad = await relay({ refuse: true }); await run(`nostr relays add ${bad.url}`);
    const text = await run(`nostr follow ${bob}`);
    assert.match(text, /blocked: fixture refusal/);
    assert.doesNotMatch(text, /\nfollowing npub/);
    assert.deepEqual(await ticks(), [false]);
    assert.equal(bad.events(3).length, 1);
  });
  await check('N-3 empty and same-client reads fail; Chirp Home passes with relay data', async ({ win, close, dock, next, pick, run, ticks, waitTicks, setRelay }) => {
    const a = await relay(); await setRelay(a); await pick('Follows and many relays');
    await next(); assert.match(await run('nostr follows'), /follows nobody yet/); assert.deepEqual(await ticks(), [false]);
    await pick('Follows and many relays'); await run(`nostr follow ${bob}`); await waitTicks(1);
    await next(); assert.match(await run('nostr follows --json'), new RegExp(bob)); assert.deepEqual(await ticks(), [false]);
    await close('terminal'); await dock('Chirp');
    await win('chirp').getByText('Bob’s loopback note').waitFor(); await waitTicks(1);
  });
  await check('N-3 own flock.lab profile passes with relay data', async ({ q, close, openFlock, next, pick, run, ticks, waitTicks, setRelay }) => {
    const a = await relay(); await setRelay(a); await pick('Follows and many relays');
    await run(`nostr follow ${bob}`); await close('terminal'); await next();
    await openFlock('/latest'); await q('.flock-page .flock-stream').waitFor();
    assert.deepEqual(await ticks(), [false]);
    await q('.flock-me').click();
    await q('.flock-profile .flock-counts').getByText('1', { exact: true }).waitFor(); await waitTicks(1);
  });
  await check('N-3 flock.lab People credits only a nonempty relay read', async ({ q, close, dock, openFlock, next, pick, run, ticks, waitTicks, setRelay }) => {
    const a = await relay(); await setRelay(a); await pick('Follows and many relays');
    await close('terminal'); await next(); await openFlock();
    await q('.flock-page').getByText(/You don't follow anyone yet/).waitFor();
    assert.deepEqual(await ticks(), [false]);
    await close('browser'); await pick('Follows and many relays'); await dock('Terminal');
    await run(`nostr follow ${bob}`); await waitTicks(1); await close('terminal'); await next();
    await openFlock(); await waitTicks(1);
  });
  await check('N-3 Terminal reads back a follow published by Chirp', async ({ win, button, close, dock, next, pick, run, waitTicks, setRelay }) => {
    const a = await relay(); await setRelay(a); await pick('Follows and many relays'); await close('terminal');
    await dock('Chirp');
    const chirp = win('chirp');
    const search = chirp.getByPlaceholder(/Open a profile/);
    await search.fill(bob); await search.press('Enter');
    await button('Follow', chirp).click(); await waitTicks(1);
    await close('chirp'); await next(); await dock('Terminal');
    assert.match(await run('nostr follows --json'), new RegExp(bob)); await waitTicks(1);
  });
  await check('N-4 requires kind 0/3 OK true from the actual added relay', async ({ q, close, dock, next, pick, run, add, ticks, waitTicks, setRelay }) => {
    const a = await relay(), b = await relay(), refused = await relay({ refuse: true }); await setRelay(a); await close('terminal');
    await pick('Follows and many relays'); await next(); await next();
    await dock('Terminal'); await run('nostr profile --set about="only old relay"'); await close('terminal');
    assert.deepEqual(await ticks(), [false, false]);
    await add(b.url); await add(refused.url);
    const write = q('.lessons .nostrui-relays tbody tr').filter({ hasText: b.url }).getByRole('checkbox').nth(1);
    await write.uncheck();
    await dock('Terminal'); await run('nostr profile --set about="B cannot write and C refuses"'); await close('terminal');
    assert.deepEqual(await ticks(), [true, false]);
    assert.equal(b.events(0).length, 0);
    assert.equal(refused.events(0).length, 1);
    await write.check(); await dock('Terminal'); await run('nostr profile --set about="new relay accepts"');
    await waitTicks(2);
    assert.equal(b.events(0).length, 1);
    assert.ok(b.wire.some(([d, f]) => d === 'in' && f[0] === 'OK' && f[1] === b.events(0)[0].id && f[2] === true));
  });
  await check('N-5 send-valid and no-ACK do not count; actual tamper OK false does', async ({ win, button, close, dock, next, pick, run, ticks, waitTicks, removeDefaults }) => {
    await removeDefaults(); await run('nostr relays add ws://127.0.0.1:1'); await close('terminal');
    await pick('Filters'); for (let i = 0; i < 3; i++) await next();
    await dock('Relay Inspector'); let ins = win('inspector');
    const begin = async () => { await ins.getByRole('tab', { name: 'Publish' }).click(); await button('Sign with my key', ins).click(); };
    const sendBad = async () => { await button('Tamper', ins).click(); await button('Send the tampered event anyway', ins).click(); };
    await begin(); await sendBad();
    await ins.getByText(/No acknowledgement/i).first().waitFor();
    assert.doesNotMatch(await ins.locator('.inspector-step.is-bad').innerText(), /\["OK"|: rejected/);
    assert.deepEqual(await ticks(), [false]);
    const a = await relay(); await close('inspector'); await dock('Terminal');
    await run('nostr relays remove ws://127.0.0.1:1'); await run(`nostr relays add ${a.url}`); await close('terminal');
    await dock('Relay Inspector'); ins = win('inspector'); await begin();
    await button('Send to 1 relay', ins).click(); await ins.getByText(/: accepted/).waitFor();
    assert.deepEqual(await ticks(), [false]);
    await sendBad(); await ins.getByText(/: rejected/).waitFor(); await waitTicks(1);
    assert.ok(a.wire.some(([d, f]) => d === 'in' && f[0] === 'OK' && f[2] === false && f[3].startsWith('invalid:')));
  });
  await check('N-7 malformed relay rejected, local ws accepted', async ({ q, close, next, pick, add, ticks, waitTicks }) => {
    const a = await relay(); await close('terminal'); await pick('Relays'); await next();
    const rows = q('.lessons .nostrui-relays tbody tr'); const n = await rows.count();
    await add('not a relay');
    assert.equal(await rows.count(), n);
    await q('.lessons .nostrui-relays [role="alert"]').waitFor();
    assert.deepEqual(await ticks(), [false]);
    await add(a.url); await rows.filter({ hasText: a.url }).waitFor(); await waitTicks(1);
  });
} finally {
  await browser.close();
  await Promise.all(servers.map((s) => { for (const ws of s.clients) ws.terminate(); return new Promise((done) => s.close(done)); }));
}
