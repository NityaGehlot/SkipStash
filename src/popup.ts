import { $, ask, run, type Status } from './ui.ts';

const toggle = $<HTMLButtonElement>('enabled');
const email = $<HTMLInputElement>('email');
const password = $<HTMLInputElement>('password');
const note = $('note');

function showEnabled(on: boolean) {
  toggle.setAttribute('aria-checked', String(on));
  $('state').textContent = on ? 'Skipping YouTube ads.' : 'Paused. Ads will play.';
}
toggle.onclick = async () => {
  const on = toggle.getAttribute('aria-checked') !== 'true';
  await chrome.storage.local.set({ enabled: on });
  showEnabled(on);
};

async function showAccount() {
  const s = await ask<Status>({ type: 'status' });
  $('unconfigured').hidden = s.configured;
  $('signedOut').hidden = !s.configured || s.email !== null;
  $('signedIn').hidden = s.email === null;
  $('who').textContent = s.email ?? '';
}

const credentials = () => ({ email: email.value, password: password.value });

$('form').onsubmit = e => {
  e.preventDefault();
  void run($('signIn'), note, async () => {
    await ask({ type: 'signIn', ...credentials() });
    password.value = '';
    await showAccount();
  });
};
$('signUp').onclick = () => {
  if (!$<HTMLFormElement>('form').reportValidity()) return;
  void run($('signUp'), note, async () => {
    await ask({ type: 'signUp', ...credentials() });
    password.value = '';
    await showAccount();
    await chrome.tabs.create({ url: 'interests.html' });
  });
};
$('forgot').onclick = () =>
  run($('forgot'), note, async () => {
    await ask({ type: 'resetPassword', email: email.value });
    return 'If that email has an account, a password reset link is on its way.';
  });
$('signOut').onclick = () => run($('signOut'), note, async () => { await ask({ type: 'signOut' }); await showAccount(); });

chrome.storage.local.get('enabled').then(s => showEnabled(s.enabled !== false));
void run(null, note, showAccount);
