import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, fakeYouTube, openBrowser, signUp } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

const ADS = [{ title: 'Acme Running Shoes', site: 'acme.com', skippable: true }, { title: 'Bolt Bank', site: 'bolt.example.com' }];
const state = (page: any) => page.evaluate(() => { const v = document.querySelector('video')!; return { log: (window as any).log, muted: v.muted, time: v.currentTime }; });

/** Lets YouTube's page notice changed settings. The first video after a change made with no YouTube open can still follow the old ones. */
async function noticed() {
  const page = await fakeYouTube(b.context, []);
  await page.waitForTimeout(400);
  await page.close();
}

test('skips ads without an account, saves nothing, and leaves the video alone', async () => {
  // The very first visit can start before the settings are known. Its ad is passed at once instead.
  const visit = await fakeYouTube(b.context, ADS);
  await visit.waitForFunction(() => (window as any).log.includes('video'));
  assert.ok(!(await state(visit)).log.some((l: string) => ['card', 'ad Bolt Bank', 'ad Third Ad'].includes(l)));
  await visit.close();
  const page = await fakeYouTube(b.context, ADS);
  await page.waitForFunction(() => (window as any).log.includes('video'));
  await page.waitForTimeout(700);
  const s = await state(page);
  assert.deepEqual(s.log, ['video'], 'no ad ever comes up');
  assert.equal(s.muted, false);
  assert.ok(s.time > 0 && s.time < 10, `video at ${s.time}`);
  const stored = await b.worker.evaluate(() => (globalThis as any).chrome.storage.local.get());
  assert.ok(!JSON.stringify(stored).includes('Acme'));
  await page.close();
});

test('signed in, skipped ads land in the stash without the video being recorded', async () => {
  const { popup } = await signUp(b.open);
  await noticed();
  for (let i = 0; i < 2; i++) {
    const page = await fakeYouTube(b.context, ADS);
    await page.waitForFunction(() => (window as any).log.includes('video'));
    assert.deepEqual((await state(page)).log, ['ad Acme Running Shoes', 'reloaded', 'video'], 'one ad is read; no card, second or third ad follows');
    await page.close();
  }
  let ads: any[] = [];
  for (let i = 0; i < 40 && !(ads[0]?.timesSeen === 2); i++) {
    await popup.waitForTimeout(100);
    ads = (await ask(popup, { type: 'listAds' })).ads;
  }
  assert.deepEqual(ads.map(a => [a.title, a.link, a.timesSeen]).sort(), [['Acme Running Shoes', 'https://acme.com/', 2]]);
  assert.ok(!JSON.stringify(ads).includes('SECRETVIDEO'));
});

test('a blocked advertiser is skipped but not saved', async () => {
  const { popup } = { popup: await b.open('popup.html') };
  await ask(popup, { type: 'deleteAll' });
  await ask(popup, { type: 'setPrefs', prefs: { topics: [], keywords: [], blocked: ['bolt'] } });
  for (const ad of [ADS[1], ADS[0]]) {
    const page = await fakeYouTube(b.context, [ad]);
    await page.waitForFunction(() => (window as any).log.includes('video'));
    await page.close();
  }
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
  await noticed();
  const page = await fakeYouTube(b.context, [{ title: 'Zebra Tours', site: 'zebra.example.com' }]);
  await page.waitForFunction(() => (window as any).log.includes('video'));
  await popup.waitForTimeout(800);
  assert.deepEqual((await state(page)).log, ['video']);
  assert.deepEqual((await ask(popup, { type: 'listAds' })).ads, before);
  await popup.getByRole('switch', { name: 'Save skipped ads' }).click();
  await popup.locator('[role=switch][aria-label="Save skipped ads"][aria-checked=true]').waitFor();
});

test('later videos lose their ads however YouTube asks for them, and otherwise arrive unchanged', async () => {
  const ways = async () => {
    const page = await fakeYouTube(b.context, []);
    await page.waitForTimeout(400);
    const got = await page.evaluate(async () => {
      const url = '/youtubei/v1/player?prettyPrint=false';
      const got = [await (await fetch(new Request(url, { method: 'POST', body: '{}' }))).json()];
      for (const type of ['', 'json'] as const) {
        const x = new XMLHttpRequest();
        x.open('POST', url);
        x.responseType = type;
        await new Promise(done => { x.onload = done; x.send('{}'); });
        got.push(type ? x.response : JSON.parse(x.responseText));
      }
      return got;
    });
    await page.close();
    return got.map(d => [d.videoDetails.videoId, 'adPlacements' in d]);
  };
  const popup = await b.open('popup.html');
  const saving = popup.getByRole('switch', { name: 'Save skipped ads' });
  assert.deepEqual(await ways(), Array(3).fill(['SECRETVIDEO', true]), 'left in while saving, to be read');
  await saving.click();
  await popup.locator('[role=switch][aria-label="Save skipped ads"][aria-checked=false]').waitFor();
  await noticed();
  assert.deepEqual(await ways(), Array(3).fill(['SECRETVIDEO', false]));
  await saving.click();
  await popup.locator('[role=switch][aria-label="Save skipped ads"][aria-checked=true]').waitFor();
});
test('while saving, the video carries on where it was, without closing cards', async () => {
  await noticed();
  const [mid, stubborn, start, linked, list] = await Promise.all([
    fakeYouTube(b.context, ADS, { videoFirst: true }), fakeYouTube(b.context, ADS, { videoFirst: true, inserted: 1 }), fakeYouTube(b.context, ADS),
    fakeYouTube(b.context, ADS, { url: 'watch?v=SECRETVIDEO&t=1m5s' }), fakeYouTube(b.context, ADS, { url: 'watch?v=SECRETVIDEO&list=PL1' }),
  ]);
  const settled = async (page: any, reloads: number) => {
    await page.waitForFunction((n: number) => (window as any).starts.length === n && (window as any).log.at(-1) === 'video', reloads)
      .catch(async () => assert.fail(`${reloads} reloads expected: ${JSON.stringify(await page.evaluate(() => [(window as any).log, (window as any).starts]))}`));
    await page.waitForTimeout(600);
    const s = await state(page);
    assert.ok(!s.log.includes('card'), s.log.join());
    assert.equal(s.muted, false);
    return { ...s, starts: await page.evaluate(() => (window as any).starts) };
  };
  const m = await settled(mid, 1);
  assert.ok(m.starts[0] > 21 && m.starts[0] < 24, `resumed at ${m.starts[0]}`);
  const again = await settled(stubborn, 2); // an ad YouTube adds even to the reload is passed too, and the spot is not lost
  assert.ok(again.starts[1] > 21 && again.starts[1] < 24, `resumed at ${again.starts}`);
  assert.ok(again.time > 21, `video at ${again.time}`);
  assert.deepEqual((await settled(start, 1)).starts, [undefined]);
  assert.deepEqual((await settled(linked, 1)).starts, [65]);
  assert.deepEqual((await settled(list, 0)).log, ['video'], 'a playlist can’t be reloaded, so its ads are taken out');
});

test('if YouTube wrongly thinks saving is off, it corrects itself and saves the next ad', async () => {
  const mine = await b.open('ads.html');
  for (const stale of [{ signedIn: false }, { saving: false }]) {
    await mine.waitForTimeout(500);
    await b.worker.evaluate(s => (globalThis as any).chrome.storage.local.set(s), stale);
    const name = `Late ${Object.keys(stale)[0]}`;
    const page = await fakeYouTube(b.context, [{ title: 'First', site: 'first.example.com' }]);
    await page.waitForFunction(() => (window as any).log.includes('video'));
    await mine.waitForFunction(async key => (await (globalThis as any).chrome.storage.local.get(key))[key] === true, Object.keys(stale)[0]);
    await noticed();
    const next = await fakeYouTube(b.context, [{ title: name, site: 'late.example.com' }]);
    await next.waitForFunction(() => (window as any).log.includes('video'));
    await next.close();
    let titles: string[] = [];
    for (let i = 0; i < 30 && !titles.includes(name); i++) { await mine.waitForTimeout(100); titles = (await ask(mine, { type: 'listAds' })).ads.map((a: any) => a.title); }
    assert.ok(titles.includes(name), `${name} missing from ${titles}`);
    await page.close();
  }
});

test('waiting for the Skip button leaves YouTube’s page alone, and still saves ads', async () => {
  const settings = await b.open('settings.html');
  await settings.getByRole('switch', { name: 'Wait for the Skip button' }).click();
  await settings.locator('#wait[aria-checked=true]').waitFor();
  await settings.locator('#shorts[aria-checked=true]').click(); // its own choice
  await settings.locator('#shorts[aria-checked=false]').waitFor();
  await noticed();
  const page = await fakeYouTube(b.context, [{ title: 'Patient Pans', site: 'pans.example.com', skippable: true, after: 2500 }]);
  assert.ok(await page.evaluate(() => /native code/.test(String(window.fetch)) && 'value' in Object.getOwnPropertyDescriptor(window, 'ytInitialPlayerResponse')!));
  await page.waitForTimeout(1200);
  const early = await state(page);
  assert.deepEqual(early.log, ['ad Patient Pans']);
  assert.equal(early.muted, false);
  assert.ok(early.time < 3, `ad at ${early.time}`);
  await page.waitForFunction(() => (window as any).log.includes('card'));
  assert.deepEqual((await state(page)).log.slice(0, 3), ['ad Patient Pans', 'skip offered', 'card']);
  await page.waitForFunction(() => (window as any).log.includes('video'));
  await page.close();
  let titles: string[] = [];
  for (let i = 0; i < 30 && !titles.includes('Patient Pans'); i++) { await settings.waitForTimeout(100); titles = (await ask(settings, { type: 'listAds' })).ads.map((a: any) => a.title); }
  assert.ok(titles.includes('Patient Pans'));
  await (await b.open('popup.html')).getByText('Ads end once YouTube’s Skip button appears.').waitFor();
  await settings.getByRole('switch', { name: 'Wait for the Skip button' }).click();
  await settings.locator('#wait[aria-checked=false]').waitFor();
});

test('switched off, ads play normally', async () => {
  const popup = await b.open('popup.html');
  await popup.getByRole('switch', { name: 'Skipping' }).click();
  const page = await fakeYouTube(b.context, ADS);
  await page.waitForTimeout(1500);
  const s = await state(page);
  assert.deepEqual(s.log, ['ad Acme Running Shoes']);
  assert.equal(s.muted, false);
});
