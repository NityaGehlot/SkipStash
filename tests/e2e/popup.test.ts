import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, newTab, openBrowser, signUp } from './browser.ts';

let b: Awaited<ReturnType<typeof openBrowser>>;
let email = '';
before(async () => { b = await openBrowser(); });
after(() => b.context.close());

test('the switch works signed out and is remembered', async () => {
  const popup = await b.open('popup.html');
  const sw = popup.getByRole('switch', { name: 'Skip ads' });
  assert.equal(await sw.getAttribute('aria-checked'), 'true');
  await sw.click();
  await popup.reload();
  await popup.locator('[role=switch][aria-checked=false]').waitFor();
  await popup.getByText('YouTube ads show as normal, including in Shorts.').waitFor();
  await sw.click();
  await popup.getByText('YouTube ads are skipped, including in Shorts.').waitFor();
});
test('a new account is walked through interests to My Ads', async () => {
  const { page, email: made } = await signUp(b.open);
  email = made;
  assert.equal(await page.getByRole('button', { name: 'Delete account' }).count(), 0);
  const saving = page.getByRole('switch', { name: 'Save skipped ads' });
  assert.equal(await saving.getAttribute('aria-checked'), 'true');
  await page.getByLabel('Tech', { exact: true }).check();
  await page.getByRole('button', { name: 'See my ads' }).click();
  await page.getByText('Nothing here yet').waitFor();
  assert.deepEqual((await ask(page, { type: 'getPrefs' })).prefs.topics, ['tech']);
});
test('signed in, the popup opens My Ads and Interests in new tabs', async () => {
  const popup = await b.open('popup.html');
  await (await newTab(b.context, () => popup.getByRole('link', { name: 'My Ads' }).click())).getByRole('heading', { name: 'My Ads' }).waitFor();
  await (await newTab(b.context, () => popup.getByRole('link', { name: 'Interests' }).click())).getByRole('heading', { name: 'Your interests' }).waitFor();
});
test('interests survive a reload', async () => {
  const page = await b.open('interests.html');
  await page.getByRole('heading', { name: 'Your interests' }).waitFor();
  await page.getByLabel('Tech', { exact: true }).check();
  await page.getByLabel('Your own keywords').fill('lego, mechanical keyboard, LEGO');
  await page.getByLabel('Your own keywords').press('Enter');
  await page.getByRole('button', { name: 'Remove mechanical keyboard' }).click();
  await page.getByLabel('Your own keywords').fill('board games'); // no Enter: leaving the box keeps it
  await page.getByLabel('Advertisers to leave out').fill('Bolt, Bolt');
  await page.getByLabel('Advertisers to leave out').press('Enter');
  await page.getByText('Saved', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Save' }).count(), 0);
  await page.reload();
  await page.getByRole('heading', { name: 'Your interests' }).waitFor();
  assert.equal(await page.getByLabel('Tech', { exact: true }).isChecked(), true);
  assert.deepEqual((await ask(page, { type: 'getPrefs' })).prefs, { topics: ['tech'], keywords: ['lego', 'board games'], blocked: ['Bolt'], saving: true });
  for (const word of ['lego', 'board games', 'Bolt']) await page.getByRole('button', { name: `Remove ${word}` }).waitFor();
});
test('choices made before the cloud answers are kept, along with newer ones from another computer', async () => {
  const page = await b.context.newPage();
  await page.addInitScript(() => { // the cloud answers late, with interests changed elsewhere meanwhile
    const runtime = (globalThis as any).chrome?.runtime, real = runtime?.sendMessage;
    if (real) runtime.sendMessage = async (m: any) => {
      const answer = await real.call(runtime, m);
      if (m.type !== 'getPrefs' || (globalThis as any).late) return answer;
      await new Promise(go => { (globalThis as any).late = go; });
      return { prefs: { ...answer.prefs, topics: ['tech', 'home'], keywords: ['board games', 'kites'] } };
    };
  });
  await page.goto(b.base + 'interests.html');
  await page.getByLabel('Travel', { exact: true }).check();
  await page.getByLabel('Your own keywords').fill('chess');
  await page.getByLabel('Your own keywords').press('Enter');
  await page.waitForFunction(() => (globalThis as any).late);
  await page.evaluate(() => (globalThis as any).late());
  await page.getByText('Saved', { exact: true }).waitFor();
  const { prefs } = await ask(page, { type: 'getPrefs' });
  assert.deepEqual([prefs.topics, prefs.keywords], [['tech', 'travel', 'home'], ['board games', 'kites', 'chess']]);
  await page.close();
});
test('a choice that could not be saved says so, and can be tried again', async () => {
  const page = await b.open('interests.html');
  await page.getByLabel('Cars', { exact: true }).waitFor();
  await page.evaluate(() => {
    const runtime = (globalThis as any).chrome.runtime, real = runtime.sendMessage;
    runtime.sendMessage = async () => { runtime.sendMessage = real; return { error: 'Can’t connect.' }; };
  });
  await page.getByLabel('Cars', { exact: true }).check();
  await page.getByText('Can’t connect.').waitFor();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText('Saved', { exact: true }).waitFor();
  assert.ok((await ask(page, { type: 'getPrefs' })).prefs.topics.includes('cars'));
  await page.close();
});
test('saving can be switched off and on, stays in step everywhere, and survives saving interests', async () => {
  const popup = await b.open('popup.html');
  const page = await b.open('ads.html');
  const interests = await b.open('interests.html');
  const inPopup = popup.getByRole('switch', { name: 'Save skipped ads' });
  const inPage = page.locator('[role=switch][aria-label="Save skipped ads"]');
  await page.getByRole('heading', { name: 'My Ads' }).waitFor();
  const on = 'Skipped video ads are saved to My Ads.', off = 'Ads are still skipped, but none are saved.';
  await popup.getByText(on).waitFor();
  await inPopup.click();
  await popup.getByText(off).waitFor();
  assert.equal(await popup.getByText(on).count(), 0);
  await page.getByText(off).waitFor();
  await page.locator('[role=switch][aria-checked=false]').waitFor();
  await interests.getByLabel('Pets', { exact: true }).click();
  assert.equal(await interests.getByRole('switch').count(), 0);
  await interests.getByText('Saved', { exact: true }).waitFor();
  assert.equal((await ask(page, { type: 'getPrefs' })).prefs.saving, false);
  await inPage.click();
  await popup.locator('[role=switch][aria-label="Save skipped ads"][aria-checked=true]').waitFor();
  assert.equal((await ask(page, { type: 'getPrefs' })).prefs.saving, true);
});
test('signing out, a wrong password, a reset email, and signing back in', async () => {
  const popup = await b.open('popup.html');
  await popup.getByRole('button', { name: 'Sign out' }).click();
  const page = await newTab(b.context, () => popup.getByRole('link', { name: 'Sign in' }).click());
  const password = page.getByLabel('Password', { exact: true });
  await page.getByLabel('Email').fill(email);
  await password.fill('wrong-one');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('don’t match an account').waitFor();
  await page.getByRole('button', { name: 'Forgot password' }).click();
  await page.getByText('password reset link').waitFor();
  await password.fill('secret123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'My Ads' }).waitFor();
  assert.equal((await ask(page, { type: 'status' })).email, email);
});
test('signing out from the Interests page', async () => {
  const page = await b.open('interests.html');
  await page.getByLabel('Account menu').click();
  await page.getByText(email).waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor(); // straight to the sign-in page
  await page.close();
  await ask(await b.open('popup.html'), { type: 'signIn', email, password: 'secret123' });
});
test('deleting the account needs the password and removes the login', async () => {
  const page = await b.open('settings.html');
  await page.locator('#email', { hasText: email }).waitFor();
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByText(`Check ${email} for a link`).waitFor();
  await page.getByLabel('Password', { exact: true }).fill('wrong-one');
  const close = async () => {
    await page.locator('#close').click();
    await page.getByRole('dialog', { name: 'Delete your account?' }).getByRole('button', { name: 'Delete account' }).click();
  };
  await close();
  await page.getByText('don’t match an account').waitFor();
  assert.equal((await ask(page, { type: 'status' })).email, email);
  await page.getByLabel('Password', { exact: true }).fill('secret123');
  await close();
  await page.getByText('Your account is deleted').waitFor();
  assert.ok((await ask(page, { type: 'signIn', email, password: 'secret123' })).error);
});
test('the color choice is followed by every page and remembered', async () => {
  const dark = 'rgb(18, 22, 19)', white = 'rgb(255, 255, 255)';
  const is = (page: any, color: string) => page.waitForFunction((c: string) => getComputedStyle(document.body).backgroundColor === c, color);
  const popup = await b.open('popup.html');
  const settings = await newTab(b.context, () => popup.getByRole('link', { name: 'Settings' }).click());
  await popup.emulateMedia({ colorScheme: 'dark' });
  await settings.emulateMedia({ colorScheme: 'dark' });
  for (const page of [popup, settings]) await is(page, white); // white unless someone chooses otherwise
  await settings.getByText('Dark', { exact: true }).click();
  for (const page of [popup, settings, await b.open('welcome.html')]) await is(page, dark);
  await is(await newTab(b.context, () => popup.getByRole('link', { name: 'Create account' }).click()), dark);
  await settings.getByText('Light', { exact: true }).click();
  await is(popup, white);
  await settings.getByText('Match my computer').click();
  await is(popup, dark);
  await settings.emulateMedia({ colorScheme: 'light' });
  await is(settings, white);
  await settings.reload();
  assert.equal(await settings.getByLabel('Match my computer').isChecked(), true);
});
