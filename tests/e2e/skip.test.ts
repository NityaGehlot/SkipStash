import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, fakeYouTube, openBrowser, signUp } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

const ADS = [{ title: 'Acme Running Shoes', site: 'acme.com', skippable: true }, { title: 'Bolt Bank', site: 'bolt.example.com' }];
const state = (page: any) => page.evaluate(() => { const v = document.querySelector('video')!; return { log: (window as any).log, muted: v.muted, time: v.currentTime }; });

test('skips ads without an account, saves nothing, and leaves the video alone', async () => {
  const page = await fakeYouTube(b.context, ADS);
  await page.waitForFunction(() => (window as any).log.includes('video'));
  await page.waitForTimeout(700);
  const s = await state(page);
  assert.deepEqual(s.log, ['ad Acme Running Shoes', 'skip pressed', 'ad Bolt Bank', 'video']);
  assert.equal(s.muted, false);
  assert.ok(s.time > 0 && s.time < 10, `video at ${s.time}`);
  const stored = await b.worker.evaluate(() => (globalThis as any).chrome.storage.local.get());
  assert.ok(!JSON.stringify(stored).includes('Acme'));
  await page.close();
});

test('signed in, skipped ads land in the stash without the video being recorded', async () => {
  const { popup } = await signUp(b.open);
  for (let i = 0; i < 2; i++) {
    const page = await fakeYouTube(b.context, ADS);
    await page.waitForFunction(() => (window as any).log.includes('video'));
    await page.close();
  }
  let ads: any[] = [];
  for (let i = 0; i < 40 && !(ads.length === 2 && ads.every(a => a.timesSeen === 2)); i++) {
    await popup.waitForTimeout(100);
    ads = (await ask(popup, { type: 'listAds' })).ads;
  }
  assert.deepEqual(ads.map(a => [a.title, a.link, a.timesSeen]).sort(), [['Acme Running Shoes', 'https://acme.com/', 2], ['Bolt Bank', 'https://bolt.example.com/', 2]]);
  assert.ok(!JSON.stringify(ads).includes('SECRETVIDEO'));
});

test('a blocked advertiser is skipped but not saved', async () => {
  const { popup } = { popup: await b.open('popup.html') };
  await ask(popup, { type: 'deleteAll' });
  await ask(popup, { type: 'setPrefs', prefs: { topics: [], keywords: [], blocked: ['bolt'] } });
  const page = await fakeYouTube(b.context, ADS);
  await page.waitForFunction(() => (window as any).log.includes('video'));
  let ads: any[] = [];
  for (let i = 0; i < 40 && !ads.length; i++) { await popup.waitForTimeout(100); ads = (await ask(popup, { type: 'listAds' })).ads; }
  await popup.waitForTimeout(500);
  ads = (await ask(popup, { type: 'listAds' })).ads;
  assert.deepEqual(ads.map(a => a.title), ['Acme Running Shoes']);
});

test('with saving off, ads are still skipped, none are saved, and earlier ones stay', async () => {
  const popup = await b.open('popup.html');
  const before = (await ask(popup, { type: 'listAds' })).ads;
  assert.ok(before.length > 0);
  await popup.getByRole('switch', { name: 'Save skipped ads' }).click();
  await popup.locator('[role=switch][aria-label="Save skipped ads"][aria-checked=false]').waitFor();
  const page = await fakeYouTube(b.context, [{ title: 'Zebra Tours', site: 'zebra.example.com' }]);
  await page.waitForFunction(() => (window as any).log.includes('video'));
  await popup.waitForTimeout(800);
  assert.deepEqual((await ask(popup, { type: 'listAds' })).ads, before);
  await popup.getByRole('switch', { name: 'Save skipped ads' }).click();
});

test('a closing card that ignores Skip is passed by reloading the video where it was', async () => {
  const CARD = [{ title: 'Marvel', site: 'marvel.example.com', card: true }];
  const [mid, start, linked, list] = await Promise.all([
    fakeYouTube(b.context, CARD, { videoFirst: true }), fakeYouTube(b.context, CARD),
    fakeYouTube(b.context, CARD, { url: 'watch?v=SECRETVIDEO&t=1m5s' }), fakeYouTube(b.context, CARD, { url: 'watch?v=SECRETVIDEO&list=PL1' }),
  ]);
  const at = async (page: any) => {
    await page.waitForFunction(() => (window as any).log.includes('reloaded SECRETVIDEO'));
    return page.evaluate(() => (window as any).at);
  };
  const spot = await at(mid);
  assert.ok(spot > 21 && spot < 24, `resumed at ${spot}`);
  assert.equal(await at(start), undefined);
  assert.equal(await at(linked), 65);
  assert.ok(!(await state(list)).log.some((l: string) => l.startsWith('reloaded')), 'playlists are left alone');
  await mid.waitForTimeout(600);
  assert.equal((await state(mid)).muted, false);
});

test('if YouTube wrongly thinks saving is off, it corrects itself and saves the next ad', async () => {
  const mine = await b.open('ads.html');
  for (const stale of [{ signedIn: false }, { saving: false }]) {
    await mine.waitForTimeout(500);
    await b.worker.evaluate(s => (globalThis as any).chrome.storage.local.set(s), stale);
    const name = `Late ${Object.keys(stale)[0]}`;
    const page = await fakeYouTube(b.context, [{ title: 'First', site: 'first.example.com' }, { title: name, site: 'late.example.com' }]);
    await page.waitForFunction(() => (window as any).log.includes('video'));
    let titles: string[] = [];
    for (let i = 0; i < 30 && !titles.includes(name); i++) { await mine.waitForTimeout(100); titles = (await ask(mine, { type: 'listAds' })).ads.map((a: any) => a.title); }
    assert.ok(titles.includes(name), `${name} missing from ${titles}`);
    await page.close();
  }
  assert.match((await ask(mine, { type: 'report' })).report, /not read/);
});

test('an ad that could not be read shows up in the problem report, without its words', async () => {
  const page = await fakeYouTube(b.context, [{ title: '', site: '' }]);
  await page.waitForFunction(() => (window as any).log.includes('video'));
  const mine = await b.open('ads.html');
  let report = '';
  for (let i = 0; i < 40 && !report.includes('unread'); i++) { await mine.waitForTimeout(100); report = (await ask(mine, { type: 'report' })).report; }
  assert.match(report, /unread/);
  assert.match(report, /ytp-visit-advertiser-link/);
  assert.match(report, /saved/);
  assert.ok(!/Acme|Bolt|SECRETVIDEO|@/.test(report), report);
  await b.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await mine.getByLabel('Account menu').click();
  await mine.getByRole('button', { name: 'Copy problem report' }).click();
  await mine.getByText('Copied').waitFor();
});

test('switched off, ads play normally', async () => {
  const popup = await b.open('popup.html');
  await popup.getByRole('switch', { name: 'Skip ads' }).click();
  const page = await fakeYouTube(b.context, ADS);
  await page.waitForTimeout(1500);
  const s = await state(page);
  assert.deepEqual(s.log, ['ad Acme Running Shoes']);
  assert.equal(s.muted, false);
});
