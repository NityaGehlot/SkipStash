// The sign-up web page, and how it hands over to the extension.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { ask, newTab, openBrowser, SITE } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => {
  b = await openBrowser();
  // Stand-ins for the browser's "save password?" prompt and Google's sign-in window.
  await b.context.addInitScript(() => {
    (window as any).saved = [];
    navigator.credentials.store = (async (c: any) => { (window as any).saved.push([c.id, c.password]); }) as any;
    (window as any).testGoogle = { sub: 'g-1', email: 'gina@example.com', email_verified: true };
  });
});
after(() => b.context.close());

const visit = async (query = '') => { const p = await b.context.newPage(); await p.goto(SITE + query); return p; };
const status = async () => { const p = await b.open('popup.html'); const s = await ask(p, { type: 'status' }); await p.close(); return s; };
const signOut = async () => { const p = await b.open('popup.html'); await ask(p, { type: 'signOut' }); await p.close(); };
const google = (p: Page) => p.getByRole('button', { name: 'Continue with Google' }).click();

test('suggests a password, signs up with it, and offers to save it', async () => {
  const page = await visit();
  await page.getByLabel('Email').fill('sam@example.com');
  await page.getByRole('button', { name: 'Suggest a strong password' }).click();
  const field = page.getByLabel('Password', { exact: true });
  const password = await field.inputValue();
  assert.ok(password.length >= 20);
  assert.equal(await field.getAttribute('type'), 'text', 'shown, so people can see what they are getting');
  await page.getByRole('button', { name: 'Hide' }).click();
  assert.equal(await field.getAttribute('type'), 'password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('heading', { name: 'You’re in' }).waitFor();
  assert.deepEqual(await page.evaluate(() => (window as any).saved), [['sam@example.com', password]]);
  assert.equal((await status()).email, 'sam@example.com');
  await page.getByRole('button', { name: 'Choose my interests' }).click();
  await page.getByRole('heading', { name: 'What are you into?' }).waitFor();
});
test('visiting while signed in offers My Ads instead', async () => {
  const page = await visit();
  await page.getByRole('button', { name: 'See my ads' }).click();
  await page.getByRole('heading', { name: 'My Ads' }).waitFor();
  const again = await visit();
  await again.getByRole('button', { name: 'Sign out' }).click();
  await again.getByRole('heading', { name: 'Create your account' }).waitFor();
  assert.equal((await status()).email, null);
});
test('switches between creating an account and signing in', async () => {
  const page = await visit();
  await page.getByRole('heading', { name: 'Create your account' }).waitFor();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Suggest a strong password' }).count(), 0);
  await page.getByRole('link', { name: 'Create account' }).click();
  await page.getByRole('heading', { name: 'Create your account' }).waitFor();
});
test('Google: new people pick interests, returning people see My Ads', async () => {
  let page = await visit();
  await google(page);
  await page.getByRole('heading', { name: 'What are you into?' }).waitFor();
  const first = await status();
  assert.equal(first.email, 'gina@example.com');
  await signOut();
  page = await visit('?signin');
  await google(page);
  await page.getByRole('heading', { name: 'My Ads' }).waitFor();
  assert.equal((await status()).uid, first.uid);
});
test('a Google account is deleted by confirming with the same Google account', async () => {
  const interests = await b.open('interests.html');
  await interests.getByText('Delete your account').click();
  const page = await newTab(b.context, () => interests.getByRole('link', { name: 'Delete account' }).click());
  assert.equal(await interests.getByLabel('Password', { exact: true }).isVisible(), false);
  const kept = (await status()).uid;
  await page.evaluate(() => { (window as any).testGoogle = { sub: 'g-2', email: 'other@example.com', email_verified: true }; });
  await page.getByRole('button', { name: 'Confirm with Google and delete' }).click();
  await page.getByText('a different Google account').waitFor();
  assert.equal((await status()).uid, kept);
  await page.evaluate(() => { (window as any).testGoogle = { sub: 'g-1', email: 'gina@example.com', email_verified: true }; });
  await page.getByRole('button', { name: 'Confirm with Google and delete' }).click();
  await page.getByText('Your account is deleted').waitFor();
  assert.equal((await status()).email, null);
});
test('the web page can only sign in or sign up, not read or delete a stash', async () => {
  const page = await visit();
  await page.getByRole('heading', { name: 'Create your account' }).waitFor();
  for (const type of ['listAds', 'deleteAll', 'getPrefs', 'setSaving']) {
    const reply: any = await page.evaluate(type => new Promise(done => {
      addEventListener('message', e => { if (e.data?.to === 'page' && e.data.id === 'x' + type) done(e.data.reply); });
      postMessage({ skipstash: true, to: 'extension', id: 'x' + type, msg: { type } }, location.origin);
      setTimeout(() => done({ error: 'no answer' }), 1000);
    }), type);
    assert.ok(reply.error, type);
  }
});
test('without the extension, it says how to get it', async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const { readFileSync } = await import('node:fs');
  await context.route(`${SITE}**`, r => r.fulfill({ body: readFileSync('site-test/' + (new URL(r.request().url()).pathname.replace('/SkipStash/', '') || 'index.html')), contentType: r.request().url().endsWith('.js') ? 'text/javascript' : r.request().url().endsWith('.css') ? 'text/css' : 'text/html' }));
  const page = await context.newPage();
  await page.goto(SITE);
  await page.getByRole('link', { name: 'Get SkipStash' }).waitFor();
  assert.equal(await page.getByLabel('Email').isVisible(), false);
  await browser.close();
});
