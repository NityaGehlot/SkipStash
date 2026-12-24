import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

const batch = (...ids: string[]) => JSON.stringify({ entries: ids.map(videoId => ({ command: { reelWatchEndpoint: { videoId, ...(videoId.startsWith('ad') && { adClientParams: { isAd: true } }) } } })) });

/** Opens an imitation of Shorts, and returns the videos it was given: with the page, then while scrolling. */
async function shorts() {
  const page = await b.context.newPage();
  await page.route('https://www.youtube.com/**', r => r.request().url().includes('reel_watch_sequence')
    ? r.fulfill({ contentType: 'application/json', body: batch('c', 'ad2', 'd') })
    : r.fulfill({ contentType: 'text/html', body: `<script>var ytInitialReelWatchSequenceResponse = '${batch('a', 'ad1', 'b')}';
      window["ytInitialReelWatchSequenceResponse"] = JSON.parse(ytInitialReelWatchSequenceResponse);</script>` }));
  await page.goto('https://www.youtube.com/shorts/a');
  await page.waitForTimeout(300);
  const got = await page.evaluate(async () => {
    const url = 'https://www.youtube.com/youtubei/v1/reel/reel_watch_sequence?prettyPrint=false';
    const r = await fetch(new Request(url, { method: 'POST', body: '{}' }));
    return { first: (window as any).ytInitialReelWatchSequenceResponse, next: await r.json(), ok: r.ok, url: r.url === url };
  });
  await page.close();
  const ids = (d: any) => d.entries.map((e: any) => e.command.reelWatchEndpoint.videoId);
  return { ...got, first: ids(got.first), next: ids(got.next) };
}

test('ads never reach the Shorts feed', async () => {
  assert.deepEqual(await shorts(), { first: ['a', 'b'], next: ['c', 'd'], ok: true, url: true });
});
test('Shorts can be left alone while other ads are skipped', async () => {
  const settings = await b.open('settings.html');
  const sw = settings.getByRole('switch', { name: 'Skip ads in Shorts' });
  await sw.click();
  await settings.locator('#shorts[aria-checked=false]').waitFor();
  assert.deepEqual((await shorts()).first, ['a', 'ad1', 'b']);
  await (await b.open('popup.html')).getByText('Ads in Shorts aren’t').waitFor();
  await sw.click();
  await settings.locator('#shorts[aria-checked=true]').waitFor();
  assert.deepEqual((await shorts()).first, ['a', 'b']);
});
test('switched off, Shorts are left as YouTube sends them', async () => {
  const popup = await b.open('popup.html');
  await popup.getByRole('switch', { name: 'Skip ads' }).click();
  await popup.getByText('Not skipping').waitFor();
  assert.deepEqual(await shorts(), { first: ['a', 'ad1', 'b'], next: ['c', 'ad2', 'd'], ok: true, url: true });
});
