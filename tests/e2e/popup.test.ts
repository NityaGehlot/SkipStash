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
  await page.getByRole('button', { name: 'Save and see my ads' }).click();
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
  await page.getByLabel('Your own keywords').fill('board games'); // left in the box: Save still keeps it
  await page.getByLabel('Advertisers to leave out').fill('Bolt, Bolt');
  await page.getByRole('button', { name: 'Save interests' }).click();
  await page.getByText('Saved', { exact: true }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Your interests' }).waitFor();
  assert.equal(await page.getByLabel('Tech', { exact: true }).isChecked(), true);
  assert.deepEqual((await ask(page, { type: 'getPrefs' })).prefs, { topics: ['tech'], keywords: ['lego', 'board games'], blocked: ['Bolt'], saving: true });
  for (const word of ['lego', 'board games', 'Bolt']) await page.getByRole('button', { name: `Remove ${word}` }).waitFor();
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
  await interests.getByRole('button', { name: 'Save interests' }).click();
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
  await page.getByRole('link', { name: 'Sign in' }).waitFor();
  // From the popup, because this page reloads itself when someone signs in.
  await ask(await b.open('popup.html'), { type: 'signIn', email, password: 'secret123' });
  await page.getByLabel('Account menu').waitFor();
});
test('deleting the account needs the password and removes the login', async () => {
  const page = await b.open('interests.html');
  await page.getByText('Delete your account').click();
  await page.getByLabel('Password', { exact: true }).fill('wrong-one');
  page.on('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByText('don’t match an account').waitFor();
  assert.equal((await ask(page, { type: 'status' })).email, email);
  await page.getByLabel('Password', { exact: true }).fill('secret123');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByText('Your account is deleted').waitFor();
  assert.ok((await ask(page, { type: 'signIn', email, password: 'secret123' })).error);
});
test('dark mode is a choice that every page follows and remembers', async () => {
  const bg = (page: any) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const [popup, ads] = [await b.open('popup.html'), await b.open('ads.html')];
  await ads.getByRole('button', { name: 'Dark mode' }).click();
  assert.equal(await bg(ads), 'rgb(18, 22, 19)');
  await popup.locator('[aria-label="Dark mode"][aria-pressed=true]').waitFor();
  assert.equal(await bg(popup), 'rgb(18, 22, 19)');
  assert.equal(await bg(await b.open('interests.html')), 'rgb(18, 22, 19)');
  const site = await newTab(b.context, () => popup.getByRole('link', { name: 'Create account' }).click());
  assert.equal(await bg(site), 'rgb(18, 22, 19)');
  await popup.getByRole('button', { name: 'Dark mode' }).click();
  await ads.locator('[aria-label="Dark mode"][aria-pressed=false]').waitFor();
  assert.equal(await bg(ads), 'rgb(255, 255, 255)');
});
test('stays white on computers set to dark mode', async () => {
  for (const name of ['popup.html', 'ads.html', 'interests.html']) {
    const page = await b.open(name);
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)', name);
  }
});
