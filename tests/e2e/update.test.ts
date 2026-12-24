import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { newTab, openBrowser, restart, SITE } from './browser.ts';

// An old copy of SkipStash, in a folder of its own.
const home = mkdtempSync(join(tmpdir(), 'skipstash-'));
const folder = join(home, 'SkipStash'), copy = join(home, 'SkipStash 2');
const built = JSON.parse(readFileSync('dist-test/manifest.json', 'utf8'));
const installed = (version: string, dir = folder) => writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ ...built, version }));

let announced: string | null = JSON.stringify({ version: built.version, news: 'Skips <b>faster</b>.' });
let visits = 0;
let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => {
  for (const dir of [folder, copy]) { cpSync('dist-test', dir, { recursive: true }); installed('0.4.0', dir); }
  writeFileSync(join(folder, 'csv-old.txt'), 'kept');
  writeFileSync(join(folder, 'fonts/figtree-LICENSE.txt'), 'old text');
  rmSync(join(folder, 'topics'), { recursive: true }); // as if the new version brought a folder
  b = await openBrowser({ dir: folder, route: r => { visits++; return r.fulfill({ status: announced ? 200 : 404, contentType: 'application/json', body: announced ?? '' }); } });
  // Tests can't press the browser's own folder window, so this stands in for it. What it writes is real.
  await b.context.exposeFunction('disk', (what: string, path: string, data?: number[]) => {
    if (what === 'has') return existsSync(path);
    if (what === 'read') return readFileSync(path, 'utf8');
    if (what === 'remove') return rmSync(path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(data!));
  });
  await b.context.addInitScript(`{
    const handle = path => ({
      requestPermission: async () => 'granted', queryPermission: async () => 'granted',
      getDirectoryHandle: async name => handle(path + '/' + name),
      removeEntry: name => disk('remove', path + '/' + name),
      getFileHandle: async (name, { create } = {}) => {
        const file = path + '/' + name;
        if (!create && !(await disk('has', file))) throw new DOMException('none', 'NotFoundError');
        return { getFile: async () => ({ text: () => disk('read', file) }), createWritable: async () => { let d; return { write: async x => { d = [...x]; }, close: () => disk('write', file, d) }; } };
      },
    });
    window.showDirectoryPicker = async () => handle(window.picked);
  }`);
});
after(async () => { await b?.context.close(); rmSync(home, { recursive: true, force: true }); });

const badge = (page: any) => page.evaluate(() => (globalThis as any).chrome.action.getBadgeText({}));
async function until(what: () => Promise<boolean>) {
  for (let i = 0; i < 50; i++) { if (await what()) return; await new Promise(r => setTimeout(r, 100)); }
  assert.fail('never happened: ' + what);
}

test('a newer version is pointed out, and can be dismissed until the popup is next opened', async () => {
  let popup = await b.open('popup.html');
  await popup.getByText(`Version ${built.version} is ready`).waitFor();
  await popup.getByText('Skips <b>faster</b>.').waitFor();
  await until(async () => (await badge(popup)) === '!');
  await popup.close();
  await restart(b); // also turns on Developer mode, which people have on when they load SkipStash from a folder
  popup = await b.open('popup.html');
  await popup.getByText(`Version ${built.version} is ready`).waitFor();
  await popup.getByRole('button', { name: 'Dismiss' }).click();
  assert.equal(await popup.locator('#update').isVisible(), false);
  await popup.close();
  await (popup = await b.open('popup.html')).getByText(`Version ${built.version} is ready`).waitFor();
  await popup.close();
});
test('pages and the website look afresh when opened, and their notice can be dismissed', async () => {
  const text = 'A new update is available';
  const before = visits;
  const settings = await b.open('settings.html');
  const notice = settings.locator('.alert');
  await notice.getByText(text).waitFor();
  assert.equal(await notice.locator('p').textContent(), 'Skips <b>faster</b>.', 'plain text, never HTML');
  await until(async () => visits > before);
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await settings.reload(); // as when moving between pages
  await settings.locator('#update').getByText('is ready').waitFor();
  assert.equal(await notice.count(), 0);
  const again = await b.open('settings.html');
  await again.getByText(text).waitFor();

  const site = await b.context.newPage();
  const seen = visits;
  await site.goto(SITE);
  await site.getByText(text).waitFor();
  assert.ok(visits > seen);
  const update = await newTab(b.context, () => site.getByRole('button', { name: 'Update now' }).click());
  await update.getByRole('heading', { name: 'is ready' }).waitFor();
  await site.getByRole('button', { name: 'Dismiss' }).click();
  assert.equal(await site.getByText(text).count(), 0);
  for (const page of [settings, again, site, update]) await page.close();
});
test('picking the wrong folder changes nothing', async () => {
  const page = await b.open('update.html');
  for (const wrong of [home, copy]) {
    await page.evaluate(p => { (window as any).picked = p; }, wrong);
    await page.getByRole('button', { name: 'Choose folder and update' }).click();
    await page.getByText('That isn’t the folder your browser uses').waitFor();
    await page.evaluate(() => { document.querySelector('#note')!.textContent = ''; });
  }
  assert.equal(JSON.parse(readFileSync(join(copy, 'manifest.json'), 'utf8')).version, '0.4.0');
  assert.ok(!existsSync(join(copy, 'update-check.txt')) && !existsSync(join(home, 'update-check.txt')));
  await page.close();
});
test('a file that arrives damaged stops the update before anything is replaced', async () => {
  const page = await b.open('update.html');
  await b.context.route('**/latest/fonts/figtree-LICENSE.txt', r => r.fulfill({ body: 'damaged' }));
  await page.evaluate(p => { (window as any).picked = p; }, folder);
  await page.getByRole('button', { name: 'Choose folder and update' }).click();
  await page.getByText('still being published').waitFor();
  await b.context.unroute('**/latest/fonts/figtree-LICENSE.txt');
  assert.equal(readFileSync(join(folder, 'fonts/figtree-LICENSE.txt'), 'utf8'), 'old text');
  assert.ok(!existsSync(join(folder, 'topics')));
  await page.close();
});
test('picking the folder is all it takes to update', async () => {
  const page = await b.open('update.html');
  await page.evaluate(p => { (window as any).picked = p; }, folder);
  const [after] = await Promise.all([
    b.context.waitForEvent('page', { timeout: 15000 }),
    page.getByRole('button', { name: 'Choose folder and update' }).click(),
  ]);
  await after.getByRole('heading', { name: 'SkipStash is updated' }).waitFor();
  await after.getByText(`You now have version ${built.version}`).waitFor();
  const mine = after.locator('#history li', { hasText: 'You have this' });
  await mine.getByText(built.version, { exact: true }).waitFor();
  const middle = async (what: any) => { const box = await what.boundingBox(); return box.y + box.height / 2; };
  await until(async () => Math.abs(await middle(after.locator('.dot')) - await middle(mine.locator('strong'))) < 4); // the dot has travelled up
  assert.equal(await after.evaluate(() => (globalThis as any).chrome.runtime.getManifest().version), built.version);
  for (const file of ['manifest.json', 'fonts/figtree-LICENSE.txt', 'topics/' + 'tech.webp']) assert.deepEqual(readFileSync(join(folder, file)), readFileSync(join('dist-test', file)), file);
  assert.ok(existsSync(join(folder, 'csv-old.txt')), 'other files are left alone');
  assert.ok(!existsSync(join(folder, 'update-check.txt')));
  await until(async () => (await badge(after)) === '');
  await after.close();
});
test('Settings can check right now, and the update page says when there is nothing to do', async () => {
  const settings = await b.open('settings.html');
  const check = settings.getByRole('button', { name: 'Check for updates' });
  await check.click();
  await settings.getByText(`You have the newest version, ${built.version}.`).waitFor();
  const page = await b.open('update.html');
  await page.getByRole('heading', { name: 'You have the newest version' }).waitFor();
  const shown = await page.locator('#history li:visible').count();
  await page.getByRole('button', { name: 'Show earlier versions' }).click();
  assert.ok((await page.locator('#history li:visible').count()) > shown);
  announced = null;
  await check.click();
  await settings.getByText('Couldn’t check for a newer version').waitFor();
  await (await b.open('update.html')).getByRole('heading', { name: 'Couldn’t check for updates' }).waitFor();
  announced = JSON.stringify({ version: '99.0', news: 'More.' });
  await check.click();
  await settings.getByText('Version 99.0 is ready').waitFor();
  await settings.getByRole('link', { name: 'Update now' }).waitFor();
  await until(async () => (await badge(settings)) === '!');
});
