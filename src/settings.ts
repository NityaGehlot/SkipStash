import { toCsv } from './csv.ts';
import { allowPictures, keepOnly, picturesOn, stopPictures } from './pictures.ts';
import type { SavedAd } from './types.ts';
import { $, accountMenu, ask, el, linkToSite, openAccount, run, savingSwitch, signOut } from './ui.ts';

const note = $('note');
let clearing: ReturnType<typeof setTimeout>;
/** Runs an action, then clears its message after a few seconds. */
async function act(button: HTMLElement, action: () => Promise<string | void>) {
  clearTimeout(clearing);
  await run(button, note, action);
  clearing = setTimeout(() => (note.textContent = ''), 6000);
}
const isOn = (button: HTMLElement) => button.getAttribute('aria-checked') === 'true';
const turn = (button: HTMLElement, on: boolean) => button.setAttribute('aria-checked', String(on));

// Skipping
async function showSkipping() {
  const { enabled, shorts } = await chrome.storage.local.get(['enabled', 'shorts']);
  turn($('enabled'), enabled !== false);
  turn($('shorts'), enabled !== false && shorts !== false);
  $('shorts').toggleAttribute('disabled', enabled === false);
}
for (const name of ['enabled', 'shorts']) $(name).onclick = () => chrome.storage.local.set({ [name]: !isOn($(name)) });
chrome.storage.onChanged.addListener((changes, area) => { // also when changed in the popup
  if (area === 'local' && (changes.enabled || changes.shorts)) void showSkipping();
});
void showSkipping();

// My Ads
$('pictures').onclick = () => act($('pictures'), async () => {
  if (isOn($('pictures'))) await stopPictures();
  else if (!(await allowPictures())) return 'Your browser didn’t allow it, so ads keep their colors.';
  turn($('pictures'), await picturesOn());
});
$('download').onclick = () => act($('download'), async () => {
  const { ads } = await ask<{ ads: SavedAd[] }>({ type: 'listAds' });
  if (!ads.length) return 'You haven’t saved any ads yet.';
  const href = URL.createObjectURL(new Blob([toCsv(ads)], { type: 'text/csv' }));
  el('a', { href, download: 'skipstash-ads.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return `Downloaded ${ads.length} ${ads.length === 1 ? 'ad' : 'ads'}`;
});
$('deleteAll').onclick = () => {
  if (!confirm('Delete every saved ad? This can’t be undone.')) return;
  void act($('deleteAll'), async () => { await ask({ type: 'deleteAll' }); await keepOnly(new Set()); return 'All ads deleted'; });
};

// Appearance. theme.ts applies it, here and on every other open page.
const themes = [...document.querySelectorAll<HTMLInputElement>('[name=theme]')];
const showTheme = () => themes.forEach(t => (t.checked = t.value === (localStorage.getItem('theme') ?? 'light')));
themes.forEach(t => (t.onchange = () => { localStorage.setItem('theme', t.value); window.dispatchEvent(new Event('storage')); }));
window.addEventListener('storage', showTheme);
showTheme();

// The menu on the left marks the section being read.
const links = [...$('sections').querySelectorAll('a')];
const sectionOf = (a: HTMLAnchorElement) => $(a.hash.slice(1));
let pressed = false; // a pressed link stays marked, even if its section is too short to reach the top
const mark = (current?: HTMLAnchorElement) => links.forEach(a => (a === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
function follow() {
  if (pressed) return;
  const shown = links.filter(a => !a.hidden);
  mark(shown.filter(a => sectionOf(a).getBoundingClientRect().top < 160).at(-1) ?? shown[0]);
}
links.forEach(a => (a.onclick = () => { pressed = true; mark(a); }));
for (const moved of ['wheel', 'touchmove', 'keydown']) window.addEventListener(moved, () => { pressed = false; }, { passive: true });
window.addEventListener('scroll', follow, { passive: true });
follow();

$('version').textContent = `SkipStash ${chrome.runtime.getManifest().version}`;

// Account
let deleting = false;
$('withPassword').onsubmit = e => {
  e.preventDefault();
  if (!confirm('Delete your account and every saved ad? This can’t be undone.')) return;
  void act($('close'), async () => {
    deleting = true; // stay here to confirm, rather than reloading as signed out
    try {
      await ask({ type: 'deleteAccount', password: $<HTMLInputElement>('password').value });
    } catch (e) {
      deleting = false;
      throw e;
    }
    $('settings').hidden = $('menu').hidden = $('toAds').hidden = $('toInterests').hidden = true;
    $('gone').hidden = false;
  });
};

linkToSite();
void run(null, note, async () => {
  const { email, hasPassword } = await openAccount(() => deleting);
  $('signedOut').hidden = email !== null;
  if (email === null) return;
  accountMenu(email, note);
  for (const id of ['signedIn', 'stash', 'toAds', 'toInterests']) $(id).hidden = false;
  links.find(a => a.hash === '#stash')!.hidden = false;
  $('email').textContent = email;
  $('method').textContent = hasPassword ? 'You sign in with your email and password.' : 'You sign in with Google.';
  $('passwordRow').hidden = $('withPassword').hidden = !hasPassword;
  $('withGoogle').hidden = hasPassword;
  $('signOutHere').onclick = () => run($('signOutHere'), note, signOut);
  $('reset').onclick = () => act($('reset'), async () => { await ask({ type: 'resetPassword', email }); return `Check ${email} for a link.`; });
  turn($('pictures'), await picturesOn());
  $('pictures').removeAttribute('disabled');
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
  await savingSwitch($('saving'), note);
});
