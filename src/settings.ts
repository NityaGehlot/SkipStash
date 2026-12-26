import { skips } from './apart.ts';
import { toCsv } from './csv.ts';
import { confirmDelete, explainPictures, explainSponsors } from './dialog.ts';
import { keepOnly, picturesOn, stopPictures } from './pictures.ts';
import type { SavedAd } from './types.ts';
import { $, accountMenu, alerts, ask, drawUpdate, el, linkToSite, openAccount, remembered, run, savingSwitch, signOut, watchUpdate } from './ui.ts';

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

// Skipping. Each switch works by itself, whatever the others say.
const SWITCHES = ['enabled', 'wait', 'shorts', 'sponsors', 'guessSponsors', 'saveSponsors'];
async function showSkipping() {
  const s = await chrome.storage.local.get(SWITCHES);
  for (const [name, on] of Object.entries(skips(s))) turn($(name), on);
  turn($('wait'), s.wait === true);
  turn($('saveSponsors'), s.saveSponsors !== false);
  const skipping = s.enabled !== false, wait = s.wait === true;
  $('skipHint').textContent = skipping && wait ? 'Video ads end as soon as YouTube lets you skip them.' : 'Ads on videos are muted and skipped for you.';
  $('waitHint').textContent = `A backup if YouTube warns you about ad blockers. Ads play until YouTube’s Skip button appears, then end. Ads without one play in full.${skipping ? '' : ' Used when Skip ads is on.'}`;
  $('shortsHint').textContent = `Ads are taken out before you scroll to them.${wait ? ' If YouTube still warns you, turn this off too.' : ''}`;
}
for (const name of ['enabled', 'wait', 'shorts', 'guessSponsors', 'saveSponsors']) $(name).onclick = () => chrome.storage.local.set({ [name]: !isOn($(name)) });
$('sponsors').onclick = async () => {
  if (isOn($('sponsors'))) return chrome.storage.local.set({ sponsors: false });
  const { guessSponsors, saveSponsors } = await chrome.storage.local.get(['guessSponsors', 'saveSponsors']);
  const guess = guessSponsors !== false; // the first time, looking in captions comes with it
  if (await explainSponsors(guess, saveSponsors !== false)) await chrome.storage.local.set({ sponsors: true, guessSponsors: guess });
};
chrome.storage.onChanged.addListener((changes, area) => { // also when changed in the popup
  if (area === 'local' && SWITCHES.some(k => changes[k])) void showSkipping();
  if (area === 'local' && changes.showPictures) void picturesOn().then(on => turn($('pictures'), on)); // or in My Ads
});
void showSkipping();

// My Ads
$('pictures').onclick = () => act($('pictures'), async () => {
  if (isOn($('pictures'))) await stopPictures();
  else if ((await explainPictures()) === 'refused') return 'Your browser didn’t allow it, so ads keep their colors.';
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
$('deleteAll').onclick = async () => {
  if (!(await confirmDelete('Delete every saved ad?', 'My Ads will be empty, favorites included. This can’t be undone.', 'Delete all ads'))) return;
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
  // The last sections can't reach the top of the window, so near the end the reading line moves down to meet them.
  const { scrollTop, scrollHeight, clientHeight } = document.documentElement;
  const left = scrollHeight - clientHeight - scrollTop, last = Math.min(scrollHeight - clientHeight, clientHeight);
  const line = 160 + (last > 0 ? Math.max(0, 1 - left / last) : 0) * (clientHeight - 160);
  mark(left < 2 && last > 0 ? shown.at(-1) : shown.filter(a => sectionOf(a).getBoundingClientRect().top < line).at(-1) ?? shown[0]);
}
links.forEach(a => (a.onclick = e => {
  e.preventDefault();
  history.replaceState(null, '', a.hash); // not a new step, so the browser's Back leaves Settings instead of retracing its sections
  sectionOf(a).scrollIntoView();
  pressed = true;
  mark(a);
}));
for (const moved of ['wheel', 'touchmove', 'keydown', 'pointerdown']) window.addEventListener(moved, () => { pressed = false; }, { passive: true });
window.addEventListener('scroll', follow, { passive: true });
follow();

$('version').textContent = `SkipStash ${chrome.runtime.getManifest().version}`;
let updateReady = false;
void watchUpdate(update => { updateReady = update !== null; drawUpdate(update); });
void alerts();
new IntersectionObserver(([e]) => document.body.classList.toggle('sees-update', e.isIntersecting)).observe($('update')); // no need to say it twice
$('checkUpdate').onclick = () => act($('checkUpdate'), async () => {
  await ask({ type: 'checkForUpdate' });
  await new Promise(done => setTimeout(done, 100)); // for the notice below to follow
  return updateReady ? '' : `You have the newest version, ${chrome.runtime.getManifest().version}.`;
});

// Account
let deleting = false;
$('withPassword').onsubmit = async e => {
  e.preventDefault();
  if (!(await confirmDelete('Delete your account?', 'Your interests and every saved ad go with it. This can’t be undone.', 'Delete account'))) return;
  void act($('close'), async () => {
    deleting = true; // stay here to confirm, rather than reloading as signed out
    try {
      await ask({ type: 'deleteAccount', password: $<HTMLInputElement>('password').value });
    } catch (e) {
      deleting = false;
      throw e;
    }
    $('settings').hidden = $('menu').hidden = $('main').hidden = true;
    $('gone').hidden = false;
  });
};

linkToSite();
function showAccount(email: string, hasPassword: boolean) {
  accountMenu(email, note);
  for (const id of ['signedIn', 'stash']) $(id).hidden = false;
  links.find(a => a.hash === '#stash')!.hidden = false;
  $('email').textContent = email;
  $('method').textContent = hasPassword ? 'You sign in with your email and password.' : 'You sign in with Google.';
  $('passwordRow').hidden = $('withPassword').hidden = !hasPassword;
  $('withGoogle').hidden = hasPassword;
  $('signOutHere').onclick = () => run($('signOutHere'), note, signOut);
  $('reset').onclick = () => act($('reset'), async () => { await ask({ type: 'resetPassword', email }); return `Check ${email} for a link.`; });
}
void run(null, note, async () => {
  const [known, on] = await Promise.all([remembered(), picturesOn()]);
  turn($('pictures'), on);
  $('pictures').removeAttribute('disabled');
  if (known) showAccount(known.account.email, known.account.hasPassword);
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
  const { email, hasPassword } = await openAccount(() => deleting);
  $('signedOut').hidden = email !== null;
  if (email === null) {
    for (const id of ['signedIn', 'stash', 'menu']) $(id).hidden = true;
    links.find(a => a.hash === '#stash')!.hidden = true;
    return;
  }
  showAccount(email, hasPassword);
  await savingSwitch($('saving'), note);
});
