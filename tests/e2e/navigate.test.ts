import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser, signUp } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

async function fits(names: string[]) {
  for (const name of names) {
    const page = await b.open(name);
    await page.waitForTimeout(400);
    for (const width of [1512, 1307, 1000, 800, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.equal(extra, 0, `${name} scrolls sideways at ${width}`);
    }
    await page.close();
  }
}
const marked = '#sections [aria-current]';

test('signed out, no page scrolls sideways and the Settings menu follows to the end', async () => {
  await fits(['settings.html', 'welcome.html']);
  const page = await b.open('settings.html');
  await page.setViewportSize({ width: 1307, height: 745 });
  await page.locator('#signedOut').waitFor();
  const seen = new Set<string>();
  const end = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= end; y += 10) {
    await page.evaluate(y => scrollTo(0, y), y);
    await page.waitForTimeout(20);
    seen.add(await page.locator(marked).innerText());
  }
  assert.deepEqual([...seen], ['Skipping', 'Appearance', 'Account', 'About']);
  await page.close();
});
test('signed in, no page scrolls sideways', async () => {
  await signUp(b.open);
  await fits(['ads.html', 'interests.html', 'settings.html']);
});
test('every page leads to the others, and Back returns to the one before', async () => {
  const page = await b.open('ads.html');
  const main = page.getByRole('navigation', { name: 'Main' });
  const title = (name: string) => page.getByRole('heading', { name, level: 1 }).waitFor();
  await title('My Ads');
  await main.getByRole('link', { name: 'Interests' }).click();
  await title('Your interests');
  assert.equal(await main.locator('[aria-current=page]').innerText(), 'Interests');
  await main.getByRole('link', { name: 'Settings' }).click();
  await title('Settings');
  for (const name of ['Account', 'About']) await page.locator('#sections').getByRole('link', { name }).click();
  assert.equal(await page.locator(marked).innerText(), 'About');
  await page.getByRole('link', { name: 'Back' }).click(); // not back through the sections
  await title('Your interests');
  await page.getByRole('link', { name: 'Back' }).click();
  await title('My Ads');
  await page.close();
});
test('opened in a new tab, Back leads to My Ads', async () => {
  const page = await b.open('settings.html');
  await page.locator('#email').waitFor();
  await page.getByRole('link', { name: 'Back' }).click();
  await page.getByRole('heading', { name: 'My Ads', level: 1 }).waitFor();
  await page.close();
});
