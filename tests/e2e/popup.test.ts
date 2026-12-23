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
  await sw.click();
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
  await page.getByLabel('Your own keywords').fill('lego\nmechanical keyboard');
  await page.getByLabel('Advertisers to leave out').fill('Bolt, Bolt');
  await page.getByRole('button', { name: 'Save interests' }).click();
  await page.getByText('Saved', { exact: true }).waitFor();
  await page.reload();
  await page.waitForFunction(() => (document.querySelector('#keywords') as HTMLTextAreaElement).value !== '');
  assert.equal(await page.getByLabel('Tech', { exact: true }).isChecked(), true);
  assert.equal(await page.getByLabel('Your own keywords').inputValue(), 'lego\nmechanical keyboard');
  assert.equal(await page.getByLabel('Advertisers to leave out').inputValue(), 'Bolt');
});
test('saving can be switched off and on, stays in step everywhere, and survives saving interests', async () => {
  const popup = await b.open('popup.html');
  const page = await b.open('interests.html');
  const inPopup = popup.getByRole('switch', { name: 'Save skipped ads' });
  const inPage = page.locator('[role=switch][aria-label="Save skipped ads"]');
  await page.getByRole('heading', { name: 'Your interests' }).waitFor();
  await inPopup.click();
  await page.locator('[role=switch][aria-checked=false]').waitFor();
  await page.getByRole('button', { name: 'Save interests' }).click();
  await page.getByText('Saved', { exact: true }).waitFor();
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
  await page.getByRole('button', { name: 'See my ads' }).click();
  await page.getByRole('heading', { name: 'My Ads' }).waitFor();
  assert.equal((await ask(page, { type: 'status' })).email, email);
});
test('deleting the account needs the password and removes the login', async () => {
  const page = await b.open('interests.html');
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
