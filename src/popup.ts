import { $, ask, linkToSite, run, savingSwitch, type Status, watchOldTabs } from './ui.ts';

const toggle = $<HTMLButtonElement>('enabled');
const note = $('note');

let shorts = true;
function showEnabled(on: boolean) {
  toggle.setAttribute('aria-checked', String(on));
  $('state').textContent = on ? 'Skipping ads' : 'Not skipping';
  $('stateHint').textContent = on && !shorts ? 'Ads on videos are skipped. Ads in Shorts aren’t.' : on ? 'YouTube ads are skipped, including in Shorts.' : 'YouTube ads show as normal, including in Shorts.';
  $('hero').classList.toggle('paused', !on);
}
toggle.onclick = async () => {
  const on = toggle.getAttribute('aria-checked') !== 'true';
  await chrome.storage.local.set({ enabled: on });
  showEnabled(on);
};

async function showAccount() {
  const s = await ask<Status>({ type: 'status' });
  $('signedOut').hidden = s.email !== null;
  $('signedIn').hidden = s.email === null;
  $('who').textContent = s.email ?? '';
  if (s.email !== null) await savingSwitch($('saving'), note);
}

$('signOut').onclick = () => run($('signOut'), note, async () => { await ask({ type: 'signOut' }); await showAccount(); });

chrome.storage.local.get(['enabled', 'shorts']).then(s => { shorts = s.shorts !== false; showEnabled(s.enabled !== false); });
linkToSite();
void run(null, note, showAccount);
void watchOldTabs(note);
