import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeYouTube, openBrowser, restart } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

test('changing a setting offers to refresh YouTube, only while that would make a difference', async () => {
  const settings = await b.open('settings.html');
  const box = settings.locator('.changed');
  const sw = settings.getByRole('switch', { name: 'Wait for the Skip button' });
  const flip = async (on: boolean) => { await settings.bringToFront(); await sw.click(); await settings.locator(`#wait[aria-checked=${on}]`).waitFor(); };
  await flip(true);
  await settings.waitForTimeout(400);
  assert.equal(await box.count(), 0, 'YouTube is not open');
  await flip(false);

  const tube = await fakeYouTube(b.context, []);
  await tube.waitForFunction(() => (window as any).log.includes('video'));
  await tube.evaluate(() => { document.querySelector('video')!.currentTime = 40; });
  await flip(true);
  await box.getByText('An open YouTube tab is still using your old setting.').waitFor();
  await flip(false);
  await box.waitFor({ state: 'detached' }); // changed back
  await flip(true);
  await box.getByRole('button', { name: 'Dismiss' }).click();
  assert.equal(await box.count(), 0);
  await settings.locator('[name=theme][value=dark]').check({ force: true }); // nothing to do with YouTube
  await settings.waitForTimeout(400);
  assert.equal(await box.count(), 0);

  const popup = await b.open('popup.html');
  await popup.getByRole('switch', { name: 'Skipping' }).click();
  await popup.locator('.changed').waitFor();
  await popup.getByRole('switch', { name: 'Skipping' }).click();
  await popup.locator('.changed').waitFor(); // waiting is still new to that tab
  assert.equal(new URL(tube.url()).searchParams.get('t'), null, 'nothing is refreshed without asking');
  await Promise.all([tube.waitForEvent('load'), popup.locator('.changed').getByRole('button', { name: 'Refresh YouTube' }).click()]);
  await popup.getByText('YouTube refreshed').waitFor();
  assert.match(new URL(tube.url()).searchParams.get('t')!, /^4\ds$/);
  await popup.locator('.changed').waitFor({ state: 'detached' });
  await flip(false);
  await box.waitFor();
  await tube.close();
  await settings.close();
});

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
