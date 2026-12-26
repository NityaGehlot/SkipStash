import { $, ask, drawUpdate, linkToSite, offerRefresh, remembered, run, savingSwitch, type Status, watchOldTabs, watchUpdate } from './ui.ts';

const toggle = $<HTMLButtonElement>('enabled');
const note = $('note');

let shorts = true;
let wait = false;
function showEnabled(on: boolean) {
  toggle.setAttribute('aria-checked', String(on));
  $('state').textContent = on ? 'Skipping ads' : 'Not skipping';
  $('stateHint').textContent = on && wait ? 'Ads end once YouTube’s Skip button appears.' : on && !shorts ? 'Ads on videos are skipped. Ads in Shorts aren’t.' : on ? 'YouTube ads are skipped, including in Shorts.' : 'YouTube ads show as normal, including in Shorts.';
  $('warned').hidden = !on || wait;
  $('hero').classList.toggle('paused', !on);
}
toggle.onclick = async () => {
  const on = toggle.getAttribute('aria-checked') !== 'true';
  await chrome.storage.local.set({ enabled: on });
  showEnabled(on);
};

function drawAccount(email: string | null) {
  $('signedOut').hidden = email !== null;
  $('signedIn').hidden = email === null;
  $('who').textContent = email ?? '';
}
async function showAccount() {
  const known = await remembered();
  if (known) drawAccount(known.account.email);
  const s = await ask<Status>({ type: 'status' });
  drawAccount(s.email);
  if (s.email !== null) await savingSwitch($('saving'), note);
}

$('signOut').onclick = () => run($('signOut'), note, async () => { await ask({ type: 'signOut' }); await showAccount(); });

chrome.storage.local.get(['enabled', 'shorts', 'wait']).then(s => { shorts = s.shorts !== false; wait = s.wait === true; showEnabled(s.enabled !== false); });
linkToSite();
void run(null, note, showAccount);
void watchOldTabs(note);
offerRefresh();
let closed = false; // until the popup is next opened
$('closeUpdate').onclick = () => { closed = true; drawUpdate(null); };
void watchUpdate(update => drawUpdate(closed ? null : update));
