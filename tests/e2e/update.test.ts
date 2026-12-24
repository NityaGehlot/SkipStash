import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { openBrowser, restart } from './browser.ts';

const MANIFEST = 'dist-test/manifest.json';
const real = readFileSync(MANIFEST, 'utf8');
const installed = (version: string) => writeFileSync(MANIFEST, JSON.stringify({ ...JSON.parse(real), version }));

let announced: string | null = JSON.stringify({ version: '0.5.0', news: 'Skips <b>faster</b>.' });
let visits = 0;
let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => {
  installed('0.4.0');
  b = await openBrowser({ route: r => { visits++; return r.fulfill({ status: announced ? 200 : 404, contentType: 'application/json', body: announced ?? '' }); } });
});
after(async () => { writeFileSync(MANIFEST, real); await b?.context.close(); });

const badge = (page: any) => page.evaluate(() => (globalThis as any).chrome.action.getBadgeText({}));
async function until(what: () => Promise<boolean>) {
  for (let i = 0; i < 50; i++) { if (await what()) return; await new Promise(r => setTimeout(r, 100)); }
  assert.fail('never happened: ' + what);
}
/** Presses Finish update, which closes SkipStash's pages, and waits for it to be back. */
async function finish(page: any) {
  await Promise.all([page.waitForEvent('close'), page.getByRole('button', { name: 'Finish update' }).click()]);
  for (let i = 0; i < 30; i++) {
    const p = await b.context.newPage();
    if (await p.goto(`${b.base}popup.html`).then(() => true, () => false)) return p;
    await p.close();
    await new Promise(r => setTimeout(r, 200));
  }
  assert.fail('SkipStash did not come back');
}

test('a newer version is pointed out, and finishing the update brings it in', async () => {
  let popup = await b.open('popup.html');
  await popup.getByText('Version 0.5.0 is ready').waitFor();
  await popup.getByText('Skips <b>faster</b>.').waitFor();
  assert.match((await popup.getByRole('link', { name: 'Download' }).getAttribute('href'))!, /releases\/latest\/download\/SkipStash\.zip$/);
  await until(async () => (await badge(popup)) === '!');
  await popup.close();

  await restart(b); // also turns on Developer mode, which people have on when they load SkipStash from a folder
  popup = await b.open('popup.html');
  await popup.getByText('Version 0.5.0 is ready').waitFor();
  assert.equal(visits, 1, 'looks only once a day');

  popup = await finish(popup); // without having replaced the files
  await popup.getByText('still finds version 0.4.0').waitFor();

  installed('0.5.0');
  popup = await finish(popup);
  await popup.getByText('Skipping ads').waitFor();
  assert.equal(await popup.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version), '0.5.0');
  await popup.waitForTimeout(300);
  assert.equal(await popup.getByRole('button', { name: 'Finish update' }).count(), 0);
  assert.equal(await badge(popup), '');
});
test('Settings can check right now', async () => {
  const settings = await b.open('settings.html');
  const check = settings.getByRole('button', { name: 'Check for updates' });
  await check.click();
  await settings.getByText('You have the newest version, 0.5.0.').waitFor();
  announced = null;
  await check.click();
  await settings.getByText('Couldn’t check for a newer version').waitFor();
  announced = JSON.stringify({ version: '0.6.0', news: 'More.' });
  await check.click();
  await settings.getByText('Version 0.6.0 is ready').waitFor();
  await until(async () => (await badge(settings)) === '!');
});
