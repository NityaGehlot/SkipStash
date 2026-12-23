import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, openBrowser, signUp } from './browser.ts';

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
test('a new account goes straight to Interests', async () => {
  ({ email } = await signUp(b.open));
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    await new Promise(r => setTimeout(r, 100));
    page = b.context.pages().find(p => p.url().endsWith('interests.html'));
  }
  await page!.getByRole('heading', { name: 'Your interests' }).waitFor();
});
test('interests survive a reload', async () => {
  const page = await b.open('interests.html');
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
test('signing out, a wrong password, a reset email, and signing back in', async () => {
  const popup = await b.open('popup.html');
  await popup.getByRole('button', { name: 'Sign out' }).click();
  await popup.getByLabel('Email').fill(email);
  await popup.getByLabel('Password').fill('wrong-one');
  await popup.getByRole('button', { name: 'Sign in' }).click();
  await popup.getByText('don’t match an account').waitFor();
  await popup.getByRole('button', { name: 'Forgot password' }).click();
  await popup.getByText('password reset link').waitFor();
  await popup.getByLabel('Password').fill('secret123');
  await popup.getByRole('button', { name: 'Sign in' }).click();
  await popup.getByText(email).waitFor();
  assert.deepEqual((await ask(popup, { type: 'getPrefs' })).prefs.topics, ['tech']);
});
test('deleting the account needs the password and removes the login', async () => {
  const page = await b.open('interests.html');
  await page.getByLabel('Password').fill('wrong-one');
  page.on('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByText('don’t match an account').waitFor();
  assert.equal((await ask(page, { type: 'status' })).email, email);
  await page.getByLabel('Password').fill('secret123');
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByText('Your account is deleted').waitFor();
  assert.ok((await ask(page, { type: 'signIn', email, password: 'secret123' })).error);
});
