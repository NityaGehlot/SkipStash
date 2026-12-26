import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fakeYouTube, openBrowser } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
const asked: string[] = [];
before(async () => {
  b = await openBrowser();
  await b.context.route('https://sponsor.ajay.app/**', r => {
    asked.push(r.request().url());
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
