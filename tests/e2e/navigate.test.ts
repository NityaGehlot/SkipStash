import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, openBrowser, signUp } from './browser.ts';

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
      assert.ok(extra <= 0, `${name} scrolls sideways at ${width}`);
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
  await fits(['ads.html', 'interests.html', 'settings.html', 'welcome.html']);
});
test('every page leads to the others, and the browser’s Back returns to the one before', async () => {
  const page = await b.open('ads.html');
  const main = page.getByRole('navigation', { name: 'Main' });
  const title = (name: string) => page.getByRole('heading', { name, level: 1 }).waitFor();
  await title('My Ads');
  await main.getByRole('link', { name: 'Interests' }).click();
  await title('Your interests');
  assert.equal(await main.locator('[aria-current=page]').innerText(), 'Interests');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await title('Settings');
  for (const name of ['Account', 'About']) await page.locator('#sections').getByRole('link', { name }).click();
  assert.equal(await page.locator(marked).innerText(), 'About');
  assert.equal(await page.locator('header [aria-current=page]').getAttribute('aria-label'), 'Settings');
  await page.goBack(); // not back through the sections
  await title('Your interests');
  await page.goBack();
  await title('My Ads');
  await page.close();
});
test('the welcome page offers an account, or your ads once signed in', async () => {
  const page = await b.open('welcome.html');
  await page.getByRole('link', { name: 'See my ads' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Create account' }).isVisible(), false);
  await ask(page, { type: 'signOut' }).catch(() => {}); // the page reloads itself, perhaps before the answer arrives
  await page.getByRole('link', { name: 'Create account' }).waitFor();
  assert.match((await page.getByRole('link', { name: 'Sign in' }).getAttribute('href'))!, /signin/);
  await page.close();
});
