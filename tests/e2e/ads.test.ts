import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { ask, openBrowser, signUp } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
let page: Page;
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

const cards = () => page.locator('.ad h2').allTextContents();
const tab = (name: string) => page.getByRole('tab', { name }).click();

test('signed out, My Ads and Interests go to the sign-in page', async () => {
  for (const name of ['ads.html', 'interests.html']) {
    const p = await b.open(name);
    await p.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await p.close();
  }
});
test('an empty stash explains itself', async () => {
  await signUp(b.open);
  page = await b.open('ads.html');
  await page.getByText('Nothing here yet').waitFor();
});
test('ads are sorted under the right tab, newest first', async () => {
  // Seeded through the waiting list, exactly as ads seen offline would be.
  const uid = (await ask(page, { type: 'status' })).uid;
  await b.worker.evaluate(async uid => {
    await (globalThis as any).chrome.storage.local.set({ queue: [
      { title: 'Acme Running Shoes', link: 'https://acme.example/' },
      { title: 'Yoga Mats' },
      { title: '<img src=x onerror="window.hacked=1">', advertiser: 'Odd Co' },
    ].map((ad, n) => ({ key: 'k' + n, uid, ad: { seenAt: 1_700_000_000_000 + n, ...ad } })) });
  }, uid);
  await ask(page, { type: 'setPrefs', prefs: { topics: ['fitness'], keywords: [], blocked: [] } });
  await ask(page, { type: 'sendWaiting' });
  await page.reload();
  await page.locator('.ad').first().waitFor();
  assert.deepEqual(await cards(), ['Yoga Mats', 'Acme Running Shoes']);
  await tab('Everything else');
  assert.deepEqual(await cards(), ['<img src=x onerror="window.hacked=1">']);
  assert.equal(await page.evaluate(() => (window as any).hacked), undefined);
});
test('changing interests re-sorts ads already saved', async () => {
  await ask(page, { type: 'setPrefs', prefs: { topics: [], keywords: ['odd co'], blocked: [] } });
  await page.reload();
  await page.getByRole('tab', { name: 'Everything else', selected: true }).waitFor(); // your place is kept
  await tab('For you');
  assert.deepEqual(await cards(), ['<img src=x onerror="window.hacked=1">']);
});
test('search and topic filter narrow the list', async () => {
  await tab('Everything else');
  await page.getByLabel('Search').fill('ACME');
  assert.deepEqual(await cards(), ['Acme Running Shoes']);
  await page.getByLabel('Search').fill('');
  await page.getByLabel('Search').fill('nothing like this');
  await page.getByText('No ads match').waitFor();
  await page.getByLabel('Search').fill('');
  await page.getByRole('button', { name: 'Fitness' }).click();
  assert.deepEqual(await cards(), ['Yoga Mats', 'Acme Running Shoes']);
  await page.getByRole('button', { name: 'Fashion' }).click();
  assert.deepEqual(await cards(), ['Acme Running Shoes']);
  await page.getByRole('button', { name: 'Fashion' }).click(); // pressing it again shows everything
  assert.equal((await cards()).length, 2);
});
test('company pictures are offered, shown, remembered and turned off again', async () => {
  let visits = 0;
  const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"/>';
  await b.context.route('https://acme.example/**', r => {
    if (r.request().url().endsWith('.svg')) return r.fulfill({ contentType: 'image/svg+xml', body: picture });
    if (new URL(r.request().url()).pathname !== '/') return r.fulfill({ status: 404 });
    visits++;
    assert.equal(r.request().headers().cookie, undefined);
    return r.fulfill({ contentType: 'text/html', body: '<head><meta property="og:image" content="/gone.png"><meta name="twitter:image" content="/hero.svg"></head>' });
  });
  const photos = page.locator('.poster.photo');
  const settings = await b.open('settings.html');
  assert.equal(visits, 0); // nothing is read before the person says yes
  await page.getByRole('button', { name: 'Show pictures' }).click();
  await page.getByText('Never looks at the websites you visit').waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await page.locator('.poster.photo').count(), 0); // nothing happens until Continue
  await page.getByRole('button', { name: 'Show pictures' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await photos.first().waitFor();
  assert.deepEqual(await photos.locator('h2').allTextContents(), ['Acme Running Shoes']);
  assert.equal(await photos.locator('img').getAttribute('src'), 'https://acme.example/hero.svg'); // the first one didn't load
  assert.equal(await page.getByRole('button', { name: 'Show pictures' }).isVisible(), false);
  await page.reload();
  await tab('Everything else');
  await photos.first().waitFor();
  assert.equal(visits, 1);
  await settings.locator('#pictures[aria-checked=true]').click();
  await photos.first().waitFor({ state: 'detached' });
  await page.reload();
  await tab('Everything else');
  assert.equal(await photos.count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Show pictures' }).isVisible(), false); // it doesn't nag
});
test('Visit opens the saved link safely', async () => {
  const visit = page.locator('.ad', { hasText: 'Acme' }).getByRole('link', { name: 'Visit' });
  assert.equal(await visit.getAttribute('href'), 'https://acme.example/');
  assert.equal(await visit.getAttribute('target'), '_blank');
  assert.match((await visit.getAttribute('rel'))!, /noopener/);
  assert.equal(await page.locator('.ad', { hasText: 'Yoga' }).getByRole('link', { name: 'Visit' }).count(), 0);
});
test('Refresh brings in new ads and keeps your place', async () => {
  await tab('Everything else');
  await page.getByLabel('Search').fill('s');
  const uid = (await ask(page, { type: 'status' })).uid;
  await b.worker.evaluate(uid => (globalThis as any).chrome.storage.local.set({ queue: [{ key: 'new', uid, ad: { title: 'Best Socks', seenAt: Date.now() } }] }), uid);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await page.getByText('1 new ad', { exact: true }).waitFor();
  assert.deepEqual(await cards(), ['Best Socks', 'Yoga Mats', 'Acme Running Shoes']);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await page.getByText('You’re up to date').waitFor();
  await page.getByLabel('Search').fill('');
  await ask(page, { type: 'deleteAd', id: (await ask(page, { type: 'listAds' })).ads[0].id });
  await page.getByRole('button', { name: 'Refresh' }).click();
  await page.locator('.ad', { hasText: 'Best Socks' }).waitFor({ state: 'detached' });
});
test('a deleted ad can be brought back with Undo', async () => {
  const before = (await ask(page, { type: 'listAds' })).ads;
  await page.locator('.ad', { hasText: 'Yoga' }).getByRole('button', { name: 'Delete' }).click();
  await page.locator('.ad', { hasText: 'Yoga' }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.locator('.ad', { hasText: 'Yoga' }).waitFor();
  let now: any[] = [];
  for (let i = 0; i < 30 && now.length !== before.length; i++) { await page.waitForTimeout(100); now = (await ask(page, { type: 'listAds' })).ads; }
  assert.deepEqual(now, before);
});
test('saved ads show without waiting for the cloud, and changes that fail are taken back', async () => {
  const p = await b.context.newPage();
  await p.addInitScript(() => { // a cloud that never lists anything, and refuses every change
    const runtime = (globalThis as any).chrome?.runtime, real = runtime?.sendMessage;
    if (real) runtime.sendMessage = async (m: any) => {
      if (['status', 'getPrefs'].includes(m.type)) return real.call(runtime, m);
      return ['setFavorite', 'deleteAd'].includes(m.type) ? { error: 'Can’t connect.' } : new Promise(() => {});
    };
  });
  await p.goto(b.base + 'ads.html');
  await p.getByRole('tab', { name: 'Everything else' }).click();
  const yoga = p.locator('.ad', { hasText: 'Yoga' });
  await yoga.waitFor();
  await yoga.getByRole('button', { name: 'Favorite' }).click();
  await p.getByText('Can’t connect.').waitFor();
  assert.equal(await yoga.locator('[aria-pressed=true]').count(), 0);
  await yoga.getByRole('button', { name: 'Delete' }).click();
  await p.waitForTimeout(500);
  await yoga.waitFor(); // back again
  await p.close();
});
test('favorite and delete are remembered', async () => {
  await page.locator('.ad', { hasText: 'Acme' }).getByRole('button', { name: 'Favorite' }).click();
  await page.locator('.ad', { hasText: 'Acme' }).locator('[aria-pressed=true]').waitFor();
  await page.locator('.ad', { hasText: 'Yoga' }).getByRole('button', { name: 'Delete' }).click();
  await page.locator('.ad', { hasText: 'Yoga' }).waitFor({ state: 'detached' });
  await page.reload();
  await page.locator('.ad').first().waitFor();
  await tab('Favorites');
  assert.deepEqual(await cards(), ['Acme Running Shoes']);
  assert.equal((await ask(page, { type: 'listAds' })).ads.length, 2);
});
test('company pictures are never cut off, whatever their shape', async () => {
  const uid = (await ask(page, { type: 'status' })).uid;
  const shapes = { wide: [1200, 630], square: [600, 600], banner: [1500, 500], tiny: [64, 64] };
  for (const [name, [width, height]] of Object.entries(shapes))
    await b.context.route(`https://${name}.example/**`, r => r.request().url().endsWith('.svg')
      ? r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>` })
      : r.fulfill({ contentType: 'text/html', body: '<meta property="og:image" content="/p.svg">' }));
  await b.worker.evaluate(({ uid, names }) => (globalThis as any).chrome.storage.local.set({ showPictures: true, queue: names.map((n, i) =>
    ({ key: n, uid, ad: { title: `Shape ${n}`, link: `https://${n}.example/`, seenAt: Date.now() + i } })) }), { uid, names: Object.keys(shapes) });
  const p = await b.open('ads.html');
  await p.getByRole('tab', { name: 'Everything else' }).click();
  for (const [name, [width, height]] of Object.entries(shapes)) {
    const img = p.locator('.ad', { hasText: `Shape ${name}` }).locator('.photo img');
    await img.waitFor();
    const { fit, w, h } = await img.evaluate(e => ({ fit: getComputedStyle(e).objectFit, w: e.clientWidth, h: e.clientHeight }));
    assert.ok(fit === 'contain' || Math.abs(w / h - width / height) < 0.02, `${name} is cut off: ${fit} in ${w} by ${h}`);
    await p.evaluate(id => (globalThis as any).chrome.runtime.sendMessage({ type: 'deleteAd', id }), (await ask(p, { type: 'listAds' })).ads.find((a: any) => a.title === `Shape ${name}`).id);
  }
  await p.close();
  await b.worker.evaluate(() => (globalThis as any).chrome.storage.local.set({ showPictures: false }));
});
test('Delete all asks first', async () => {
  const settings = await b.open('settings.html');
  const question = settings.getByRole('dialog', { name: 'Delete every saved ad?' });
  const press = () => settings.locator('#deleteAll').click();
  await press();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await press();
  await settings.keyboard.press('Enter'); // Cancel is the one ready to press
  await press();
  await settings.mouse.click(5, 5); // outside the box
  await question.waitFor({ state: 'detached' });
  assert.equal((await ask(page, { type: 'listAds' })).ads.length, 2);
  const [file] = await Promise.all([settings.waitForEvent('download'), settings.getByRole('button', { name: 'Download' }).click()]);
  assert.equal(file.suggestedFilename(), 'skipstash-ads.csv');
  await settings.getByText('Downloaded 2 ads').waitFor();
  await press();
  await question.getByRole('button', { name: 'Delete all ads' }).click();
  await settings.getByText('All ads deleted').waitFor();
  await page.reload();
  await page.getByText('Nothing here yet').waitFor();
  assert.equal((await ask(page, { type: 'listAds' })).ads.length, 0);
});
test('a tab left open from one account cannot touch another account', async () => {
  const old = (await ask(page, { type: 'status' })).uid;
  await page.getByLabel('Account menu').click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
  const kept = await b.worker.evaluate(() => (globalThis as any).chrome.storage.local.get(['stash', 'account']));
  assert.deepEqual(kept, {}); // signing out leaves no ads or email address behind
  page = (await signUp(b.open)).page;
  for (const type of ['deleteAll', 'setPrefs', 'deleteAd', 'restoreAd', 'setFavorite', 'deleteAccount'])
    assert.match((await ask(page, { type, uid: old })).error ?? '', /different account/, type);
});
