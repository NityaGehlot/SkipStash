import { COLORS } from './poster.ts';
import { TOPICS } from './topics.ts';
import type { Preferences } from './types.ts';
import { tagInput } from './tags.ts';
import { $, accountMenu, alertUpdates, ask, el, goSignIn, openAccount, remembered, run, savingSwitch } from './ui.ts';

const note = $('note');
const keywords = tagInput($<HTMLInputElement>('keywords'), changed);
const blocked = tagInput($<HTMLInputElement>('blocked'), changed);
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
$('step').hidden = !welcome;
if (welcome) $('title').textContent = 'What are you into?';

let fresh = false; // until the cloud answers, choices wait, so an old copy can't overwrite newer interests
const early = new Set<HTMLInputElement>();
let waiting = false;
function changed() { if (fresh) save(); else waiting = true; }
let latest: Promise<boolean> = Promise.resolve(true);
let clearing: ReturnType<typeof setTimeout>;
/** Saves every change by itself, at once, so leaving the page right after loses nothing. The background worker keeps them in order. */
function save() {
  clearTimeout(clearing);
  const prefs = { topics: boxes.filter(b => b.checked).map(b => b.value), keywords: keywords.get(), blocked: blocked.get() };
  const mine: Promise<boolean> = ask({ type: 'setPrefs', prefs }).then(() => '', e => (e as Error).message).then(problem => {
    if (mine !== latest) return true; // a newer change includes this one, and will say how it went
    note.textContent = problem || 'Saved';
    note.className = problem ? 'note problem' : 'note';
    if (problem) note.append(el('button', { type: 'button', textContent: 'Try again', onclick: save }));
    else clearing = setTimeout(() => (note.textContent = ''), 2500);
    return !problem;
  });
  latest = mine;
}
boxes.forEach(b => (b.onchange = () => { if (!fresh) early.add(b); changed(); }));
$('form').onsubmit = e => e.preventDefault();
$('done').onclick = () => run($('done'), $('doneNote'), async () => { if (await latest) location.assign('ads.html'); });

/** Shows interests, keeping whatever was changed since the page opened. */
let shown: Preferences | null = null;
function showPrefs(prefs: Preferences) {
  const merge = (now: string[], before: string[], latest: string[]) =>
    [...latest.filter(w => !before.includes(w) || now.includes(w)), ...now.filter(w => !before.includes(w) && !latest.includes(w))];
  boxes.forEach(b => { if (!early.has(b)) b.checked = prefs.topics.includes(b.value); });
  keywords.set(shown ? merge(keywords.get(), shown.keywords, prefs.keywords) : prefs.keywords);
  blocked.set(shown ? merge(blocked.get(), shown.blocked, prefs.blocked) : prefs.blocked);
  shown = prefs;
}

void (async () => {
  const known = await remembered();
  if (known) accountMenu(known.account.email, $('loading'));
  if (known?.prefs) {
    showPrefs(known.prefs);
    $('signedIn').hidden = $('form').hidden = false;
  }
  const { email } = await openAccount();
  if (email === null) return goSignIn();
  accountMenu(email, $('loading'));
  $('signedIn').hidden = false;
  $('savingGroup').hidden = !welcome; // otherwise it is on My Ads, in Settings and in the popup
  if (welcome) void run(null, $('savingNote'), () => savingSwitch($('saving'), $('savingNote')));
  try {
    showPrefs((await ask<{ prefs: Preferences }>({ type: 'getPrefs' })).prefs);
    fresh = true;
    if (waiting) save();
    $('form').hidden = false;
    $('finish').hidden = !welcome;
  } catch (e) {
    $('form').hidden = true; // nothing can be saved, so offer nothing to change
    await run(null, $('loading'), async () => { throw e; });
  }
})();
void alertUpdates();
