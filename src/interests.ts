import { COLORS } from './poster.ts';
import { TOPICS } from './topics.ts';
import type { Preferences } from './types.ts';
import { tagInput } from './tags.ts';
import { $, accountMenu, ask, el, linkToSite, openAccount, run, savingSwitch } from './ui.ts';

const keywords = tagInput($<HTMLInputElement>('keywords'));
const blocked = tagInput($<HTMLInputElement>('blocked'));
/** Which poster color sets off each topic's picture (static/topics). */
const TILE: Record<string, number> = {
  tech: 0, ai: 6, gaming: 5, fitness: 1, wellness: 3, sports: 2, food: 4, travel: 7, fashion: 3, beauty: 5, finance: 0, education: 1,
  home: 6, cars: 2, entertainment: 4, health: 7, pets: 5, business: 3,
};
const boxes = TOPICS.map(t => el('input', { type: 'checkbox', value: t.id }));
$('topics').append(...TOPICS.map((t, i) => {
  const tile = el('label', {}, boxes[i], el('img', { src: `topics/${t.id}.webp`, alt: '' }), t.label);
  const [bg, fg] = COLORS[TILE[t.id] ?? 0];
  tile.style.setProperty('--bg', bg);
  tile.style.setProperty('--fg', fg);
  return tile;
}));

// Straight after creating an account, this page is the second and last step.
const welcome = new URLSearchParams(location.search).has('welcome');
$('step').hidden = $('later').hidden = !welcome;
$('closing').hidden = welcome;
if (welcome) {
  $('title').textContent = 'What are you into?';
  $('save').textContent = 'Save and see my ads';
}

let deleting = false;

async function load() {
  const { prefs } = await ask<{ prefs: Preferences }>({ type: 'getPrefs' });
  boxes.forEach(b => (b.checked = prefs.topics.includes(b.value)));
  keywords.set(prefs.keywords);
  blocked.set(prefs.blocked);
}

$('form').onsubmit = e => {
  e.preventDefault();
  void run($('save'), $('saved'), async () => {
    const prefs = { topics: boxes.filter(b => b.checked).map(b => b.value), keywords: keywords.get(), blocked: blocked.get() };
    await ask({ type: 'setPrefs', prefs });
    if (welcome) return location.assign('ads.html');
    return 'Saved';
  });
};

$('withPassword').onsubmit = e => {
  e.preventDefault();
  if (!confirm('Delete your account and every saved ad? This can’t be undone.')) return;
  void run($('close'), $('closeNote'), async () => {
    deleting = true; // stay here to confirm, rather than reloading as signed out
    try {
      await ask({ type: 'deleteAccount', password: $<HTMLInputElement>('password').value });
    } catch (e) {
      deleting = false;
      throw e;
    }
    $('signedIn').hidden = true;
    $('gone').hidden = false;
    $('menu').hidden = true;
  });
};

void (async () => {
  linkToSite();
  const { email, hasPassword } = await openAccount(() => deleting);
  $('signedOut').hidden = email !== null;
  if (email === null) return;
  accountMenu(email, $('loading'));
  $('toAds').hidden = false;
  $('withPassword').hidden = !hasPassword;
  $('withGoogle').hidden = hasPassword;
  $('signedIn').hidden = false;
  $('savingGroup').hidden = !welcome; // otherwise it is on My Ads and in the popup
  if (welcome) void run(null, $('savingNote'), () => savingSwitch($('saving'), $('savingNote')));
  // The form appears only once loaded, so early edits or a failed load can't overwrite saved interests.
  await run(null, $('loading'), async () => {
    await load();
    $('form').hidden = $('finish').hidden = false;
  });
})();
