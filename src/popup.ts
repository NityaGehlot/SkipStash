import { SKIPS, skips, switchAll } from './apart.ts';
import { $, ask, drawUpdate, linkToSite, offerRefresh, remembered, run, savingSwitch, type Status, watchOldTabs, watchUpdate } from './ui.ts';

const toggle = $<HTMLButtonElement>('enabled');
const note = $('note');

const KEYS = [...SKIPS, 'wait', 'before'];
/** The big switch turns all skipping off, and back on as it was. Settings has a switch for each kind. */
async function showSkipping() {
  const s = await chrome.storage.local.get(KEYS);
  const { enabled, shorts, sponsors, guessSponsors } = skips(s);
  const on = enabled || shorts || sponsors || guessSponsors;
  toggle.setAttribute('aria-checked', String(on));
  $('state').textContent = enabled || shorts ? 'Skipping ads' : on ? 'Skipping sponsors' : 'Not skipping';
  $('stateHint').textContent = !on ? 'YouTube ads show as normal, including in Shorts.'
    : enabled && s.wait === true ? 'Ads end once YouTube’s Skip button appears.'
    : enabled ? (shorts ? 'YouTube ads are skipped, including in Shorts.' : 'Ads on videos are skipped. Ads in Shorts aren’t.')
    : shorts ? 'Ads in Shorts are skipped. Ads on videos aren’t.' : 'YouTube ads show as normal.';
  $('warned').hidden = !enabled || s.wait === true;
  $('hero').classList.toggle('paused', !on);
}
toggle.onclick = async () => {
  await chrome.storage.local.set(switchAll(await chrome.storage.local.get(KEYS), toggle.getAttribute('aria-checked') !== 'true'));
  await showSkipping();
};
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && KEYS.some(k => changes[k])) void showSkipping(); });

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

void showSkipping();
linkToSite();
void run(null, note, showAccount);
void watchOldTabs(note);
offerRefresh();
let closed = false; // until the popup is next opened
$('closeUpdate').onclick = () => { closed = true; drawUpdate(null); };
void watchUpdate(update => drawUpdate(closed ? null : update));
