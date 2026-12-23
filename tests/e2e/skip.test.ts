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

test('switched off, ads play normally', async () => {
  const popup = await b.open('popup.html');
  await popup.getByRole('switch', { name: 'Skip ads' }).click();
  const page = await fakeYouTube(b.context, ADS);
  await page.waitForTimeout(1500);
  const s = await state(page);
  assert.deepEqual(s.log, ['ad Acme Running Shoes']);
  assert.equal(s.muted, false);
});
