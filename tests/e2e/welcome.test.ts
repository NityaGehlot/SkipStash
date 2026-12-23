import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeYouTube, openBrowser, restart } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

test('YouTube tabs from before SkipStash arrived are pointed out, and refreshed with one press', async () => {
  const tube = await fakeYouTube(b.context, []);
  await tube.waitForFunction(() => (window as any).log.includes('video'));
  const fine = await b.open('popup.html');
  await fine.getByText('Skipping ads').waitFor();
  await fine.waitForTimeout(400);
  assert.equal(await fine.getByRole('button', { name: 'Refresh YouTube' }).count(), 0);

  // Reloading the extension leaves the open tab without a working SkipStash, just like installing does.
  await restart(b);
  const badge = () => popup.evaluate(() => (globalThis as any).chrome.action.getBadgeText({}));
  const popup = await b.open('popup.html');
  for (let i = 0; i < 40 && (await badge()) !== '!'; i++) await popup.waitForTimeout(100);
  assert.equal(await badge(), '!');
  const welcome = await b.open('welcome.html');
  await welcome.getByText('One last step').waitFor();
  await popup.getByText('YouTube was already open').waitFor();
  await Promise.all([tube.waitForEvent('load'), popup.getByRole('button', { name: 'Refresh YouTube' }).click()]);
  await popup.getByRole('button', { name: 'Refresh YouTube' }).waitFor({ state: 'hidden' });
  await welcome.getByText('YouTube ads will be skipped from now on').waitFor();
  for (let i = 0; i < 20 && (await badge()); i++) await popup.waitForTimeout(100);
  assert.equal(await badge(), '');
});
