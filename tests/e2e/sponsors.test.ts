import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ask, fakeYouTube, openBrowser, restart, signUp } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
const asked: string[] = [];
let marked = true;
before(async () => {
  b = await openBrowser();
  await b.context.route('https://sponsor.ajay.app/**', r => {
    asked.push(r.request().url());
    if (!marked) return r.fulfill({ status: 404, body: 'Not Found' });
    return r.fulfill({ json: [
      { videoID: 'ANOTHERVID0', segments: [{ segment: [0, 90], category: 'sponsor', actionType: 'skip', videoDuration: 100 }] },
      { videoID: 'SECRETVIDEO', segments: [{ segment: [2, 47], category: 'sponsor', actionType: 'skip', videoDuration: 100 }] },
    ] });
  });
});
after(() => b.context.close());
const time = (page: any) => page.evaluate(() => document.querySelector('video')!.currentTime) as Promise<number>;

test('sponsored parts play until the person agrees to skip them', async () => {
  const page = await fakeYouTube(b.context, []);
  const settings = await b.open('settings.html');
  const sw = settings.getByRole('switch', { name: 'Skip sponsored parts' });
  await sw.click();
  await settings.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await sw.getAttribute('aria-checked'), 'false');
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 3);
  assert.ok((await time(page)) < 20);
  assert.deepEqual(asked, [], 'SponsorBlock hears nothing while this is off');
  await sw.click();
  await settings.getByRole('button', { name: 'Turn on' }).click();
  await settings.locator('#sponsors[aria-checked=true]').waitFor();
  assert.equal(await settings.locator('.changed').count(), 0, 'it works without refreshing');
  await page.waitForFunction(() => document.querySelector('video')!.currentTime >= 47);
  await page.close();
});
test('the jump is announced, can be undone without pausing the video, and never names the video', async () => {
  const page = await fakeYouTube(b.context, []);
  await page.evaluate(() => document.querySelector('#movie_player')!.addEventListener('click', () => document.querySelector('video')!.pause()));
  await page.getByText('Skipped sponsor, 0:45').waitFor();
  assert.ok((await time(page)) >= 47);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForTimeout(900);
  const back = await time(page);
  assert.ok(back > 2 && back < 8, `back at ${back}`);
  assert.equal(await page.evaluate(() => document.querySelector('video')!.paused), false);
  assert.equal(await page.getByText('Skipped sponsor').count(), 0);
  const code = createHash('sha256').update('SECRETVIDEO').digest('hex').slice(0, 4);
  assert.deepEqual(new Set(asked.map(u => new URL(u).pathname)), new Set([`/api/skipSegments/${code}`]));
  assert.ok(!asked.join().includes('SECRETVIDEO'));
  await page.close();
});

test('signed in, a skipped sponsor is saved with its link, and the video is not', async () => {
  const { popup } = await signUp(b.open);
  const settings = await b.open('settings.html');
  await settings.locator('#saveSponsors[aria-checked=true]').waitFor();
  const description = 'Thanks to Brilliant for sponsoring!\nGet 20% off: https://brilliant.org/workshop?utm_source=yt\n\nInstagram: https://instagram.com/me';
  const skip = async () => {
    const page = await fakeYouTube(b.context, [], { description });
    await page.getByText('Skipped sponsor').waitFor();
    await page.waitForTimeout(600);
    await page.close();
  };
  const saved = async (n: number) => {
    let ads: any[] = [];
    for (let i = 0; i < 40 && !ads.some(a => a.timesSeen === n); i++) { await popup.waitForTimeout(100); ads = (await ask(popup, { type: 'listAds' })).ads; }
    return ads;
  };
  await skip();
  await saved(1);
  await skip();
  const ads = await saved(2);
  assert.deepEqual(ads.map(a => [a.advertiser, a.title, a.link, a.timesSeen]), [['Brilliant', 'Sponsor: Brilliant', 'https://brilliant.org/workshop', 2]]);
  assert.ok(!JSON.stringify(ads).includes('SECRETVIDEO'));

  await ask(popup, { type: 'restoreAd', ad: { ...ads[0], id: 'x', title: 'Shoes', advertiser: 'Acme', link: 'https://acme.example.com/' } });
  const mine = await b.open('ads.html');
  await mine.getByRole('tab', { name: 'Everything else' }).click();
  await mine.getByRole('heading', { name: 'Brilliant', exact: true }).waitFor();
  await mine.getByText('Video sponsor, seen 2 times, last today').waitFor();
  for (const [id, title] of [['y', 'SeatGeek'], ['z', 'Get anime for only $5.99/mo for 4 months']]) await ask(popup, { type: 'restoreAd', ad: { ...ads[0], id, title, advertiser: 'Acme' } });
  await mine.reload();
  await mine.locator('.poster h2.line').nth(3).waitFor();
  assert.deepEqual(await mine.locator('.poster h2').evaluateAll(all => all.filter(h => h.scrollWidth > h.clientWidth || h.clientHeight > parseFloat(getComputedStyle(h).fontSize) * 1.5).map(h => h.textContent)), [], 'names fit on one line');
  for (const id of ['y', 'z']) await ask(popup, { type: 'deleteAd', id });
  await mine.reload();
  await mine.locator('.poster h2.line').nth(1).waitFor();
  const shown = () => mine.locator('#list h2').allTextContents();
  await mine.getByRole('button', { name: 'Video sponsors' }).click();
  assert.deepEqual(await shown(), ['Brilliant']);
  await mine.getByRole('button', { name: 'YouTube ads' }).click();
  assert.deepEqual(await shown(), ['Shoes']);
  await mine.reload(); // your place is kept
  await mine.locator('[data-source=ads][aria-pressed=true]').waitFor();
  assert.deepEqual(await shown(), ['Shoes']);
  await mine.getByRole('button', { name: 'All', exact: true }).click();
  assert.equal((await shown()).length, 2);

  // Saving sponsors, and skipping them, doesn't depend on ads being saved or skipped.
  await ask(popup, { type: 'setSaving', saving: false });
  for (const name of ['Skip ads', 'Skip ads in Shorts']) await settings.getByRole('switch', { name, exact: true }).click();
  await settings.locator('#shorts[aria-checked=false]').waitFor();
  await popup.getByText('Skipping sponsors').waitFor();
  await skip();
  assert.equal((await saved(3)).find(a => a.advertiser === 'Brilliant').timesSeen, 3);

  await settings.getByRole('switch', { name: 'Save video sponsors' }).click();
  await settings.locator('#saveSponsors[aria-checked=false]').waitFor();
  await skip();
  assert.equal((await ask(popup, { type: 'listAds' })).ads.find((a: any) => a.advertiser === 'Brilliant').timesSeen, 3);
});

const SAID: [number, string][] = [
  [0, 'Hello and welcome to the workshop.'], [5, 'This video is sponsored by Acme VPN.'], [10, 'It keeps you safe on hotel wifi.'], [20, 'I use it on every device I own.'],
  [30, 'Use the link in the description'], [34, 'and get 20% off your first year.'], [40, 'So, the first thing to do is open the box.'], [46, 'It is full of parts.'],
];
test('in a video nobody has marked, its captions are read out of sight and a skip is offered', async () => {
  marked = false;
  await restart(b); // it remembers answers
  const settings = await b.open('settings.html');
  await settings.locator('#guessSponsors[aria-checked=true]').waitFor();
  const page = await fakeYouTube(b.context, [], { said: SAID });
  await page.getByText('This sounds like a sponsor').waitFor({ timeout: 12_000 });
  assert.ok((await time(page)) < 15, 'not skipped unasked');
  const after = await page.evaluate(() => ({ log: (window as any).captionLog, seen: (window as any).captionSeen, kept: localStorage.getItem('yt-player-sticky-caption'), native: /native code/.test(String(XMLHttpRequest.prototype.open)) }));
  assert.deepEqual(after.log, ['en', 'off'], 'on for a moment, then off again');
  assert.equal(after.seen, false, 'never seen');
  assert.equal(after.kept, null, 'the choice YouTube remembers is as it was');
  await page.getByRole('button', { name: /^Skip 0:/ }).click();
  await page.waitForFunction(() => document.querySelector('video')!.currentTime >= 38);
  await page.getByText('Skipped sponsor').waitFor();
  await page.close();
  await settings.getByRole('switch', { name: 'Look for unmarked sponsors' }).click();
  await settings.locator('#guessSponsors[aria-checked=false]').waitFor();
  const quiet = await fakeYouTube(b.context, [], { said: SAID });
  await quiet.waitForFunction(() => document.querySelector('video')!.currentTime > 7);
  assert.deepEqual(await quiet.evaluate(() => (window as any).captionLog), []);
  await quiet.close();
});
