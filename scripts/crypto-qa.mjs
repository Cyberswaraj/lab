// Start node_modules/.bin/vite --host 127.0.0.1 --port 3013 --strictPort, then run
// node --test scripts/crypto-qa.mjs. Resolve playwright-core locally or via NODE_PATH;
// set CHROMIUM_EXECUTABLE if using a nondefault Chromium executable.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test, after } from 'node:test';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const origin = process.env.QA_ORIGIN ?? 'http://127.0.0.1:3013';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
after(() => browser.close());

async function fixture(t) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    errors.push(`Unexpected external request: ${route.request().url()}`);
    return route.abort();
  });
  await context.routeWebSocket('**/*', route => route.onMessage(() => {}));
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' });
  const text = name => page.getByText(name, { exact: true });
  const create = async (name, second = false) => {
    if (second) {
      await button('User menu').click();
      await text('Create another user…').click();
    }
    const field = page.getByPlaceholder(second ? 'e.g. Bob' : 'e.g. Priya');
    await field.fill(name);
    await field.locator('xpath=ancestor::form').locator('button[type=submit]').click();
    await field.waitFor({ state: 'hidden' });
  };
  const open = name => page.locator(`.desktop-icon[title^="${name} ("]`).dblclick();
  const app = name => page.locator(`section[data-app=${name}]`);
  const prepareWorkspace = async () => {
    const picker = app('lessons').locator('.lessons-picker');
    const start = app('lessons').getByRole('button', { name: 'Cryptography 101', exact: true });
    if (!(await app('lessons').isVisible()))
      await page.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'Lessons', exact: true }).click();
    await picker.or(start).waitFor();
    if (await start.isVisible()) await start.click();
    const free = page.locator('.topbar').getByRole('button', { name: 'Free Play', exact: true });
    if (await free.isVisible()) await free.click();
  };
  const close = name => app(name).getByRole('button', { name: 'Close', exact: true }).click();
  const lesson = async name => {
    await page.locator('.lessons-picker').click();
    await page.getByText(new RegExp(`^\\s*\\d+\\s*${name}$`)).last().click();
  };
  const next = () => button(/^Next/).last().click();
  const taskDone = async name => {
    const item = page.locator('.lessons-task-text').filter({ hasText: name }).locator('xpath=ancestor::li');
    return (await item.getAttribute('class')).split(/\s+/).includes('is-done');
  };
  await page.goto(origin);
  await create('Alice');
  await prepareWorkspace();
  return { page, button, text, create, open, app, close, lesson, next, taskDone, prepareWorkspace };
}

for (const field of ['Message', 'Address', 'Signature']) {
  test(`G-1: editing the verifier ${field} clears the verdict until Verify`, async t => {
    const { page, button, text, open } = await fixture(t);
    await open('Wallet');
    await text('Create a new wallet').click();
    const words = await page.locator('.wallet-words-w').allInnerTexts();
    assert.equal(words.length, 12);
    await button('I wrote them down').click();
    for (const row of await page.locator('.wallet-quiz-row').all()) {
      const index = Number((await row.locator('.wallet-quiz-n').innerText()).replace(/\D/g, '')) - 1;
      await row.getByRole('button', { name: words[index], exact: true }).click();
    }
    await button('Open my wallet').click();
    await text('Sign a message').click();
    const [signing, verifier] = await page.locator('.wallet-panel').all();
    const message = 'Demo wallet proof 916';
    await signing.getByLabel('With the key of address').selectOption('2');
    await signing.locator('textarea').fill(message);
    await button('Sign with private key #2').click();
    const input = verifier.locator('label').filter({ has: text(field) }).locator('input, textarea');
    const original = await input.inputValue();
    const valid = verifier.getByText('Valid: signed by the owner of this address', { exact: true });
    const invalid = verifier.getByText('Not valid', { exact: true });
    await button('Verify').click();
    await valid.waitFor();
    const edited = { Message: 'Demo wallet proof 917', Address: 'bc1q-not-the-address', Signature: 'not a signature' };
    await input.fill(edited[field]);
    assert.equal(await valid.count(), 0, 'old valid verdict must disappear on edit');
    await button('Verify').click();
    await invalid.waitFor();
    await input.fill(original);
    assert.equal(await invalid.count(), 0, 'old invalid verdict must also disappear on edit');
    await button('Verify').click();
    await valid.waitFor();
  });
}

test('G-2: Encrypt and Sign are named, independent keyboard-operable switches', async t => {
  const { button, open, app } = await fixture(t);
  await open('Mail');
  await button('New mail').click();
  const mail = app('mail');
  for (const name of ['Encrypt', 'Sign']) {
    const toggle = mail.getByRole('switch', { name, exact: true });
    const other = mail.getByRole('switch', { name: name === 'Encrypt' ? 'Sign' : 'Encrypt', exact: true });
    assert.equal(await toggle.count(), 1, `${name} must be exposed as a named switch`);
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    await toggle.press('Space');
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    assert.equal(await other.getAttribute('aria-checked'), 'false');
    await toggle.press('Space');
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  }
});

test('G-3: only Pigeon’s BAD signature on the designated mirror pair earns credit', async t => {
  const { page, button, text, open, close, lesson, next, taskDone } = await fixture(t);
  await lesson('Signatures');
  for (let step = 0; step < 3; step++) await next();
  await open('Terminal');
  await button('Open pigeon.swaraj').click();
  for (const name of ['SHA256SUMS', 'SHA256SUMS.asc', 'pigeon-release-key.asc']) {
    await page.locator('.pigeon-small').filter({ has: text(name) }).getByRole('button', { name: 'Download' }).click();
  }
  await close('browser');
  const command = page.getByRole('textbox', { name: 'Command', exact: true });
  const output = page.locator('.terminal-out');
  async function run(line, expected) {
    const old = (await output.innerText()).length;
    await command.fill(line);
    await command.press('Enter');
    await command.waitFor();
    if (expected) assert.match((await output.innerText()).slice(old), expected);
  }
  await run('cd ~/Downloads');
  await next();
  await run('gpg --verify SHA256SUMS.asc SHA256SUMS', /No public key/);
  assert.equal(await taskDone(/^Verify SHA256SUMS\.asc: Good signature from Pigeon$/), false);
  await run('gpg --import pigeon-release-key.asc', /Pigeon Release Signing Key/);
  await run('gpg --verify SHA256SUMS.asc SHA256SUMS', /Good signature from "Pigeon Release Signing Key/);
  assert.equal(await taskDone(/^Verify SHA256SUMS\.asc: Good signature from Pigeon$/), true);
  await next();
  const task = "See the mirror's checksums fail verification";
  const bad = /BAD signature from "Pigeon Release Signing Key/;
  await run('gpg --verify SHA256SUMS.asc SHA256SUMS', /Good signature from "Pigeon Release Signing Key/);
  assert.equal(await taskDone(task), false, 'official good verification is not the mirror check');
  await run('echo "edited local bytes" > unrelated.txt');
  await run('gpg --verify SHA256SUMS.asc unrelated.txt', bad);
  assert.equal(await taskDone(task), false, 'unrelated BAD signature');

  await button('Open fastmirror.swaraj').click();
  for (const name of ['SHA256SUMS.txt', 'SHA256SUMS.txt.asc']) {
    await text(name).locator('..').getByRole('button', { name: 'download' }).click();
  }
  await close('browser');
  await run('gpg --verify SHA256SUMS.asc SHA256SUMS.txt', bad);
  assert.equal(await taskDone(task), false, 'official signature path with mirror checksum');
  await run('echo "suffix near miss" > other-SHA256SUMS.txt');
  await run('gpg --verify SHA256SUMS.txt.asc other-SHA256SUMS.txt', bad);
  assert.equal(await taskDone(task), false, 'mirror signature with a checksum name that merely ends in the intended name');
  await run('echo "same name, wrong contents" > ~/SHA256SUMS.txt');
  await run('gpg --verify SHA256SUMS.txt.asc ~/SHA256SUMS.txt', bad);
  assert.equal(await taskDone(task), false, 'mirror signature with unrelated bytes under the intended name');
  await run('gpg --verify ./SHA256SUMS.txt.asc ./SHA256SUMS.txt', bad);
  assert.equal(await taskDone(task), true);
});

async function mailFixture(t, step) {
  const lab = await fixture(t);
  const { page, button, text, create, open, app, lesson, next, prepareWorkspace } = lab;
  await create('Bob', true);
  await lesson('Encrypted mail');
  for (let i = 0; i < step; i++) await next();
  await open('Mail');
  const send = async (to, subject, body, { sign, encrypt } = {}) => {
    await button('New mail').click();
    await app('mail').locator('.mail-compose input[list]').fill(to);
    await page.getByPlaceholder('Say hi').fill(subject);
    await page.getByPlaceholder(/Write your message/).fill(body);
    if (sign) await app('mail').getByRole('switch', { name: 'Sign', exact: true }).click();
    if (encrypt) {
      await app('mail').getByRole('switch', { name: 'Encrypt', exact: true }).click();
      if (encrypt === 'fetch') await button('Get it from keys.swaraj').click();
    }
    await button('Send').click();
    await app('mail').getByRole('heading', { name: subject, exact: true }).waitFor();
  };
  const switchUser = async name => {
    await button('User menu').click();
    await page.locator('.kit-menu-item').getByText(name, { exact: true }).click();
    await button('User menu').getByText(name, { exact: true }).waitFor();
    await prepareWorkspace();
    await open('Mail');
  };
  const readAsBob = async (subject, body, decrypt = false) => {
    await switchUser('Bob');
    await app('mail').locator('.mail-item-subject').getByText(subject, { exact: true }).click();
    if (decrypt) await button('Decrypt').click();
    await app('mail').locator('.mail-reader').getByText(body, { exact: true }).waitFor();
  };
  const makeKey = async () => {
    await button('Create my key pair').click();
    await page.locator('.mail-keycard-fp').waitFor();
  };
  return { ...lab, send, readAsBob, makeKey, switchUser };
}

test('G-4: plain-mail credit requires unsigned plain delivery to another local user', async t => {
  const { text, send, readAsBob, taskDone, makeKey } = await mailFixture(t, 1);
  const task = 'Send a plain mail to your second user';
  await send('absent@mail.swaraj', 'QA bounce', 'This must bounce.');
  await text('absent@mail.swaraj does not exist here: the server bounced it').waitFor();
  assert.equal(await taskDone(task), false, 'bounce is not delivery');
  await send('alice@mail.swaraj', 'QA self', 'This only goes to Alice.');
  assert.equal(await taskDone(task), false, 'delivery to self is not delivery to the second user');
  await makeKey();
  await send('bob@mail.swaraj', 'QA signed near miss', 'Signed is not the requested plain mail.', { sign: true });
  assert.equal(await taskDone(task), false, 'signed-only mail is not the requested plain mail');
  await send('BOB@swaraj.lab', 'QA delivered', 'This should arrive in Bob’s inbox.');
  assert.equal(await taskDone(task), true);
  await readAsBob('QA delivered', 'This should arrive in Bob’s inbox.');
});

test('G-4: signed-mail credit requires delivery to another local user', async t => {
  const { text, send, readAsBob, taskDone, makeKey } = await mailFixture(t, 5);
  const task = 'Send a signed mail';
  await makeKey();
  await send('absent@mail.swaraj', 'QA signed bounce', 'This must bounce.', { sign: true });
  await text('absent@mail.swaraj does not exist here: the server bounced it').waitFor();
  assert.equal(await taskDone(task), false, 'a signed bounce is not delivery');
  await send('alice@mail.swaraj', 'QA signed self', 'This only goes to Alice.', { sign: true });
  assert.equal(await taskDone(task), false, 'the signed reply is meant for another user');
  await send('bob@mail.swaraj', 'QA signed delivery', 'This signed mail should reach Bob.', { sign: true });
  assert.equal(await taskDone(task), true);
  await readAsBob('QA signed delivery', 'This signed mail should reach Bob.');
});

test('G-4: encrypted-mail credit requires encrypted delivery to another local user', async t => {
  const { send, readAsBob, taskDone, makeKey, switchUser } = await mailFixture(t, 3);
  const task = 'Send an encrypted mail';
  await switchUser('Bob');
  await makeKey();
  await switchUser('Alice');
  await makeKey();
  await send('bob@mail.swaraj', 'QA unencrypted', 'Plain is not encrypted.');
  assert.equal(await taskDone(task), false);
  await send('alice@mail.swaraj', 'QA encrypted self', 'This only goes to Alice.', { encrypt: true });
  assert.equal(await taskDone(task), false);
  await send('bob@mail.swaraj', 'QA encrypted delivery', 'This should decrypt for Bob.', { encrypt: 'fetch' });
  assert.equal(await taskDone(task), true);
  await readAsBob('QA encrypted delivery', 'This should decrypt for Bob.', true);
});

test('cooperative Mail credits Alice only for Bob reading the designated messages', async t => {
  const { page, app, button, text, create, lesson, send, makeKey, switchUser, taskDone } = await mailFixture(t, 0);
  const step = n => button(new RegExp(`^Step ${n}:`)).click();
  const quiz = i => page.locator('.lessons .quiz-option').nth(i).click();
  const selectMail = subject => app('mail').locator('.mail-item-subject').getByText(subject, { exact: true }).click();
  const server = () => page.getByRole('tab', { name: 'What the server sees' }).click();
  const decryptTask = 'Decrypt the mail';
  const sigTask = 'Open it as the receiver and see a good signature';

  assert.equal(await taskDone('Have at least two users in the lab'), true);
  await step(2);
  await send('bob@mail.swaraj', 'Plain exercise', 'The server can read this.');
  await server();
  await app('mail').locator('.mail-reader').getByText('The server can read this.', { exact: true }).waitFor();
  assert.equal(await taskDone('Look at what the server sees'), true);
  await quiz(0);
  await step(3);
  await makeKey();
  await switchUser('Bob');
  await lesson('Your Nostr identity');
  await step(2);
  await selectMail('Plain exercise');
  await app('mail').locator('.mail-reader').getByText('The server can read this.', { exact: true }).waitFor();
  await makeKey();
  await switchUser('Alice');
  assert.equal(await taskDone('Both users have a key pair'), true);

  await step(4);
  await send('bob@mail.swaraj', 'Older signed mail', 'Not the signed exercise payload.', { sign: true });
  await send('bob@mail.swaraj', 'Older encrypted mail', 'Not the exercise payload.', { encrypt: 'fetch' });
  await send('bob@mail.swaraj', 'Encrypted exercise', 'The server cannot read this.', { encrypt: true });
  await server();
  await app('mail').locator('.mail-reader').getByText(/BEGIN PGP MESSAGE/).waitFor();
  assert.equal(await taskDone('See the encrypted mail on the server'), true);
  await quiz(1);
  await step(5);
  await create('Charlie', true);
  await switchUser('Charlie');
  await button('mail.swaraj').click();
  await selectMail('Encrypted exercise');
  assert.equal(await button('Decrypt').count(), 0, 'a third user only sees server ciphertext');
  await switchUser('Alice');
  assert.equal(await taskDone(decryptTask), false);
  await switchUser('Bob');
  await selectMail('Encrypted exercise');
  await button('Decrypt').waitFor();
  await page.evaluate(async () => {
    const { os } = await import('/src/os/api.ts');
    const { useMail } = await import('/src/apps/mail/store.ts');
    const m = useMail.getState().messages.find(m => m.subject === 'Encrypted exercise');
    os.emit({ type: 'mail:opened', id: m.id, encrypted: true, decrypted: true });
  });
  await selectMail('Older encrypted mail');
  await button('Decrypt').click();
  await text('Not the exercise payload.').waitFor();
  await switchUser('Alice');
  assert.equal(await taskDone(decryptTask), false, 'selection, spoofed event and unrelated decryption are not evidence');
  await switchUser('Bob');
  await selectMail('Encrypted exercise');
  await button('Decrypt').click();
  await text('The server cannot read this.').waitFor();
  assert.equal(await taskDone('Create or import your Nostr identity'), false);
  await switchUser('Alice');
  assert.equal(await taskDone(decryptTask), true);

  await step(6);
  await send('charlie@mail.swaraj', 'Wrong signed recipient', 'This does not go to Bob.', { sign: true });
  assert.equal(await taskDone('Send a signed mail'), false);
  await send('bob@mail.swaraj', 'Signed exercise', 'This is from Alice.', { sign: true });
  assert.equal(await taskDone(sigTask), false, 'the sender cannot verify on the receiver’s behalf');
  await switchUser('Bob');
  await selectMail('Signed exercise');
  await button('Get key & check').waitFor();
  await page.evaluate(async () => {
    const { os } = await import('/src/os/api.ts');
    os.emit({ type: 'custom', name: 'mail:verified', data: { ok: true, state: 'good' } });
  });
  await selectMail('Older signed mail');
  await button('Get key & check').click();
  await app('mail').getByText(/Good signature from/).waitFor();
  await switchUser('Alice');
  assert.equal(await taskDone(sigTask), false, 'a spoofed event and a good signature on an unrelated message are not evidence');
  await switchUser('Bob');
  await selectMail('Signed exercise');
  await app('mail').getByText(/Good signature from/).waitFor();
  await switchUser('Alice');
  assert.equal(await taskDone(sigTask), true);
  await quiz(0);
  await text('Done! Press Next to continue.').waitFor();
  const hint = page.locator('.kit-menu-item').filter({ hasText: 'Encrypted mail' }).locator('.kit-menu-hint');
  await page.locator('.lessons-picker').click();
  await hint.waitFor();
  await page.keyboard.press('Escape');
  await switchUser('Bob');
  assert.equal(await taskDone('Create or import your Nostr identity'), false);
  await page.locator('.lessons-picker').click();
  assert.equal(await hint.count(), 0);
});

test('cooperative Mail also accepts an encrypted signature after Bob decrypts and checks it', async t => {
  const { app, button, send, makeKey, switchUser, readAsBob, taskDone } = await mailFixture(t, 5);
  const task = 'Open it as the receiver and see a good signature';
  await makeKey();
  await switchUser('Bob');
  await makeKey();
  await switchUser('Alice');
  await send('bob@mail.swaraj', 'Encrypted signature', 'Private and signed.', { sign: true, encrypt: 'fetch' });
  await readAsBob('Encrypted signature', 'Private and signed.', true);
  await button('Get key & check').waitFor();
  await switchUser('Alice');
  assert.equal(await taskDone(task), false, 'decryption does not verify an unknown signature');
  await readAsBob('Encrypted signature', 'Private and signed.');
  await button('Get key & check').click();
  await app('mail').getByText(/Good signature from/).waitFor();
  await switchUser('Alice');
  assert.equal(await taskDone(task), true);
});

test('cooperative Wallet requires a fresh restore of Alice’s words by the selected Bob profile', async t => {
  const { page, button, text, app, open, create, lesson, taskDone, prepareWorkspace } = await fixture(t);
  const step = n => button(new RegExp(`^Step ${n}:`)).click();
  const quiz = i => page.locator('.lessons .quiz-option').nth(i).click();
  const task = 'Restore the wallet on another user';
  const switchTo = async name => {
    await button('User menu').click();
    await page.locator('.kit-menu-item').getByText(name, { exact: true }).click();
    await button('User menu').getByText(name, { exact: true }).waitFor();
    await prepareWorkspace();
  };
  const restore = async words => {
    await app('wallet').getByText('I already have 12 words', { exact: true }).click();
    assert.ok(await button('Restore wallet').isDisabled());
    await app('wallet').getByLabel('Word 1', { exact: true }).fill(words.join(' '));
    await button('Restore wallet').click();
    await text('restored from words').waitFor();
    return app('wallet').locator('[title="Master key fingerprint"]').innerText();
  };

  await create('Bob', true);
  await create('Charlie', true);
  await lesson('Seed words');
  await step(2);
  await open('Wallet');
  await button(/^Create a new wallet Get 12/).click();
  const words = await page.locator('.wallet-words-w').allInnerTexts();
  assert.equal(words.length, 12);
  await button('I wrote them down').click();
  for (const row of await page.locator('.wallet-quiz-row').all()) {
    const index = Number((await row.locator('.wallet-quiz-n').innerText()).replace(/\D/g, '')) - 1;
    await row.getByRole('button', { name: words[index], exact: true }).click();
  }
  await button('Open my wallet').click();
  const fingerprint = await app('wallet').locator('[title="Master key fingerprint"]').innerText();
  assert.equal(await taskDone('Create a wallet and pass the word check'), true);
  await step(3);
  await quiz(2);
  await step(4);
  await page.evaluate(async fingerprint => {
    const { os } = await import('/src/os/api.ts');
    os.emit({ type: 'wallet:restored', fingerprint, profile: 'bob' });
  }, fingerprint.trim());
  assert.equal(await taskDone(task), false, 'a forged restore event is not evidence');
  await page.getByLabel('Recovery user').selectOption('bob');
  await button('Check restore').click();
  assert.equal(await taskDone(task), false, 'selecting a recovery user does not perform a restore');

  await switchTo('Charlie');
  await open('Wallet');
  assert.equal(await restore(words), fingerprint);
  await switchTo('Alice');
  await button('Check restore').click();
  assert.equal(await taskDone(task), false, 'a third user with the right words is not the recovery partner');

  await switchTo('Bob');
  await open('Wallet');
  const unrelated = [...Array(11).fill('abandon'), 'about']; // public BIP39 test vector, no funds
  assert.notEqual(await restore(unrelated), fingerprint);
  await switchTo('Alice');
  await button('Check restore').click();
  assert.equal(await taskDone(task), false, 'Bob’s unrelated wallet is not Alice’s wallet');

  await switchTo('Bob');
  await open('Wallet');
  await app('wallet').getByText('Seed words', { exact: true }).click();
  await button('Forget this wallet').click();
  await button('Forget wallet').click();
  assert.equal(await restore(words), fingerprint);
  await text(/Same words, same wallet/).waitFor();
  await lesson('Seed words');
  await step(4);
  assert.equal(await taskDone(task), false);
  await switchTo('Alice');
  assert.equal(await page.getByLabel('Recovery user').inputValue(), 'bob');
  await button('Check restore').click();
  assert.equal(await taskDone(task), true);
  await step(5);
  await open('Wallet');
  await app('wallet').getByText('Sign a message', { exact: true }).click();
  await button('Sign with private key #0').click();
  await button('Verify').click();
  await text('Valid: signed by the owner of this address').waitFor();
  await quiz(0);
  await page.locator('.lessons-picker').click();
  await page.locator('.kit-menu-item').filter({ hasText: 'Seed words' }).locator('.kit-menu-hint').waitFor();
});
