import { linkHost, matchAd } from './match.ts';
import { keepOnly, picturesFor, picturesOn, retryMissing, stopPictures } from './pictures.ts';
import { explainPictures } from './dialog.ts';
import { isSponsor } from './sponsorAd.ts';
import { poster, showKnown, showPicture } from './poster.ts';
import { TOPICS } from './topics.ts';
import type { Preferences, SavedAd } from './types.ts';
import { $, accountMenu, alerts, ask, el, goSignIn, icon, openAccount, remembered, run, savingSwitch } from './ui.ts';

type Tab = 'forYou' | 'rest' | 'favorites';
type Source = 'all' | 'ads' | 'sponsors';
type Entry = { ad: SavedAd; forYou: boolean; topics: string[] };

let entries: Entry[] = [];
let tab = (sessionStorage.getItem('tab') ?? 'forYou') as Tab;
let source = (sessionStorage.getItem('source') ?? 'all') as Source;
let topic = '';
const search = $<HTMLInputElement>('search');
const note = $('note');
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];

type Empty = { title: string; text: string; press?: string; go?: string | (() => void) };
const EMPTY: Record<Tab, Empty> = {
  forYou: { title: 'No matches yet', text: 'Pick more interests and matching ads will show up here.', press: 'Choose interests', go: 'interests.html' },
  rest: { title: 'Nothing left over', text: 'Every saved ad matches your interests.', press: 'See ads for you', go: () => openTab('forYou') },
  favorites: { title: 'No favorites yet', text: 'Press the star on an ad to keep it here.' },
};
function showEmpty({ title, text, press, go }: Empty) {
  $('empty').replaceChildren(el('h2', { textContent: title }), el('p', { textContent: text }));
  if (typeof go === 'string') $('empty').append(el('a', { className: 'button primary', href: go, textContent: press }));
  else if (go) $('empty').append(el('button', { className: 'primary', textContent: press, onclick: go }));
}

/** Runs an action, then clears its message after a few seconds. */
let clearing: ReturnType<typeof setTimeout>;
async function act(button: HTMLElement | null, action: () => Promise<string | void>) {
  clearTimeout(clearing);
  await run(button, note, action);
  clearing = setTimeout(() => (note.textContent = ''), 6000);
}

function lastSeen(time: number): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((day(Date.now()) - day(time)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return days < 7 ? `${days} days ago` : `on ${new Date(time).toLocaleDateString()}`;
}

function iconButton(name: string, label: string, className: string) {
  const button = el('button', { className: `round ${className}`, title: label, ariaLabel: label });
  button.append(icon(name));
  return button;
}

/** Takes the ad away at once, and puts it back if that fails or the person presses Undo. */
async function remove(entry: Entry, tile: HTMLElement) {
  const { ad } = entry;
  const putBack = () => {
    entries = [...entries.filter(e => e.ad.id !== ad.id), entry].sort((a, b) => b.ad.lastSeen - a.ad.lastSeen);
    show();
  };
  const problem = ask({ type: 'deleteAd', id: ad.id }).then(() => null, e => e as Error);
  const undo = el('button', { textContent: 'Undo' });
  let undone = false;
  undo.onclick = () => {
    undone = true;
    putBack();
    void act(undo, async () => { if (!(await problem)) await ask({ type: 'restoreAd', ad }); });
  };
  await act(null, async () => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      await tile.animate({ opacity: 0, transform: 'scale(.96)' }, { duration: 110, easing: 'ease-in' }).finished;
    entries = entries.filter(e => e.ad.id !== ad.id);
    show();
    return 'Deleted';
  });
  note.append(undo);
  const failed = await problem;
  if (!failed || undone) return;
  putBack();
  await act(null, async () => { throw failed; });
}

function card(entry: Entry): HTMLElement {
  const { ad } = entry;
  const host = linkHost(ad.link);
  const sponsor = isSponsor(ad);
  const title = (sponsor ? undefined : ad.title) ?? ad.advertiser ?? host;
  const from = ad.advertiser && ad.advertiser !== title ? ad.advertiser : host;

  const favorite = iconButton('star', 'Favorite', 'star');
  favorite.setAttribute('aria-pressed', String(ad.favorite));
  favorite.onclick = () => {
    const want = !ad.favorite;
    const set = (on: boolean) => {
      ad.favorite = on;
      favorite.setAttribute('aria-pressed', String(on));
      if (tab === 'favorites') show(); else showTabs();
    };
    set(want); // at once, and back again if it can't be saved
    void act(null, async () => { try { await ask({ type: 'setFavorite', id: ad.id, favorite: want }); } catch (e) { set(!want); throw e; } });
  };
  const bin = iconButton('trash', 'Delete', 'remove');
  const picture = poster(title, from || title, ad.image);
  if (pictures && ad.link) {
    picture.dataset.link = ad.link;
    if (!showKnown(picture, ad.link)) nearby.observe(picture);
  }
  favorite.style.setProperty('--fg', picture.style.getPropertyValue('--fg'));

  const seen = `${sponsor ? 'Video sponsor, seen' : 'Seen'} ${ad.timesSeen === 1 ? '' : `${ad.timesSeen} times, last `}${lastSeen(ad.lastSeen)}`;
  const about = el('div', { className: 'about' });
  if (ad.link) about.append(el('a', { className: 'visit', href: ad.link, target: '_blank', rel: 'noopener noreferrer', ariaLabel: `Visit ${host}` }, host, icon('out')));
  else if (from) about.append(el('p', { className: 'from', textContent: from }));
  about.append(el('p', { className: 'hint', textContent: seen }));

  const tile = el('article', { className: 'ad' }, picture, about, el('div', { className: 'actions' }, bin, favorite));
  bin.onclick = () => remove(entry, tile);
  return tile;
}

let pictures = false;
/** Looks for a company's picture only once its ad is about to be on screen. */
const nearby = new IntersectionObserver(seen => {
  for (const { isIntersecting, target } of seen) {
    if (!isIntersecting) continue;
    nearby.unobserve(target);
    void showPicture(target as HTMLElement, (target as HTMLElement).dataset.link!, picturesFor);
  }
}, { rootMargin: '300px' });

/** Offers company pictures until the person has said yes or no. Settings can change it later. */
async function showPictureChoice() {
  const { showPictures } = await chrome.storage.local.get('showPictures');
  $('offer').hidden = pictures || showPictures === false || !entries.some(e => e.ad.link);
}
$('allow').onclick = () => act($('allow'), async () => {
  if ((await explainPictures()) === 'refused') return 'Your browser didn’t allow it, so ads keep their colors.';
});
$('notNow').onclick = () => act($('notNow'), async () => {
  await stopPictures();
  return 'You can turn pictures on later in Settings.';
});
const inTab = (t: Tab) => entries.filter(e => (source === 'all' || isSponsor(e.ad) === (source === 'sponsors')) && (t === 'favorites' ? e.ad.favorite : e.forYou === (t === 'forYou')));

/** Moves a group's mark to the chosen button. */
function slideTo(button: HTMLElement) {
  button.parentElement!.style.setProperty('--x', `${button.offsetLeft}px`);
  button.parentElement!.style.setProperty('--w', `${button.offsetWidth}px`);
}
const sources = [...$('sources').querySelectorAll('button')];
/** YouTube's ads or videos' sponsors: a choice once there are both. */
function showSources() {
  $('sources').hidden = new Set(entries.map(e => isSponsor(e.ad))).size < 2;
  if ($('sources').hidden) source = 'all';
  for (const b of sources) {
    b.setAttribute('aria-pressed', String(b.dataset.source === source));
    if (b.dataset.source === source) slideTo(b);
  }
}
function pickSource(to: Source) {
  source = to;
  sessionStorage.setItem('source', to);
  show();
}
sources.forEach(b => (b.onclick = () => pickSource(b.dataset.source as Source)));

function showTabs() {
  for (const t of tabs) {
    const on = t.dataset.tab === tab;
    t.setAttribute('aria-selected', String(on));
    t.querySelector('span')!.textContent = String(inTab(t.dataset.tab as Tab).length);
    if (on) slideTo(t);
  }
}

/** One chip for each topic that has ads in this tab, when there are at least two. */
function showTopics(here: Entry[]) {
  const found = TOPICS.filter(t => here.some(e => e.topics.includes(t.id)));
  const present = found.length > 1 ? found : []; // a single topic is nothing to choose from
  $('filter').hidden = present.length === 0;
  if (!present.some(t => t.id === topic)) topic = '';
  $('topics').replaceChildren(...present.map(t => {
    const chip = el('button', { textContent: t.label });
    chip.setAttribute('aria-pressed', String(t.id === topic));
    chip.onclick = () => { topic = topic === t.id ? '' : t.id; show(); };
    return chip;
  }));
}

function show() {
  nearby.disconnect();
  $('stash').hidden = $('searchBox').hidden = entries.length === 0;
  showSources();
  const here = inTab(tab);
  showTabs();
  showTopics(here);
  const words = search.value.trim().toLowerCase();
  const found = here.filter(e =>
    (!topic || e.topics.includes(topic)) &&
    [e.ad.title, e.ad.advertiser, e.ad.link].join(' ').toLowerCase().includes(words));
  $('list').replaceChildren(...found.map(card));
  $('empty').hidden = found.length > 0;
  if (found.length) return;
  showEmpty(!entries.length
    ? { title: 'Nothing here yet', text: 'Watch YouTube as usual. Skipped ads and video sponsors will show up here.', press: 'Open YouTube', go: 'https://www.youtube.com/' }
    : here.length || source !== 'all' ? { title: 'No ads match', text: 'Try another word or filter.', press: 'Clear filters', go: () => { search.value = topic = ''; pickSource('all'); } } : EMPTY[tab]);
}
function openTab(to: Tab) {
  tab = to;
  sessionStorage.setItem('tab', to); // so coming back to this page keeps your place
  show();
}

/** Shows these ads, unless they are already on screen. */
let onScreen = '';
function showAds(ads: SavedAd[], prefs: Preferences) {
  const { topics, keywords } = prefs;
  const now = JSON.stringify([ads, topics, keywords, pictures]);
  if (now === onScreen) return;
  onScreen = now;
  entries = ads.map(ad => ({ ad: { ...ad }, ...matchAd(ad, prefs) }));
  show();
}

async function load() {
  const { waiting } = await ask<{ waiting: number }>({ type: 'sendWaiting' }); // anything seen while offline
  const [{ ads }, { prefs }] = await Promise.all([ask<{ ads: SavedAd[] }>({ type: 'listAds' }), ask<{ prefs: Preferences }>({ type: 'getPrefs' })]);
  pictures = await picturesOn();
  if (pictures) await keepOnly(new Set(ads.flatMap(a => a.link ?? [])));
  showAds(ads, prefs);
  await showPictureChoice();
  if (waiting) throw new Error(`${waiting} skipped ${waiting === 1 ? 'ad is' : 'ads are'} still waiting to be saved. Press Refresh to try again.`);
}

tabs.forEach(t => (t.onclick = () => openTab(t.dataset.tab as Tab)));
document.addEventListener('keydown', e => { // like YouTube, / goes to the search box
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.activeElement instanceof HTMLInputElement) return;
  e.preventDefault();
  search.focus();
});
search.oninput = show;
document.fonts.ready.then(() => { showTabs(); showSources(); setTimeout(() => document.querySelectorAll('.tabs').forEach(t => t.classList.add('ready')), 100); }); // the first time, the mark is simply there
window.addEventListener('resize', () => { showTabs(); showSources(); });

$('refresh').onclick = async () => {
  $('refresh').classList.add('busy');
  await act($('refresh'), async () => {
    const before = new Set(entries.map(e => e.ad.id));
    await retryMissing();
    await load();
    const added = entries.filter(e => !before.has(e.ad.id)).length;
    return added ? `${added} new ${added === 1 ? 'ad' : 'ads'}` : 'You’re up to date';
  });
  $('refresh').classList.remove('busy');
};
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.showPictures) return; // switched in Settings, or here
  void picturesOn().then(on => { pictures = on; show(); return showPictureChoice(); });
});

void run(null, note, async () => {
  try {
    const [known, on] = await Promise.all([remembered(), picturesOn()]);
    pictures = on;
    if (known) {
      accountMenu(known.account.email, note);
      $('heading').hidden = $('refresh').hidden = false;
      if (known.stash?.ads.length && known.prefs?.uid === known.stash.uid) showAds(known.stash.ads, known.prefs);
    }
    const { email } = await openAccount();
    if (email === null) return goSignIn();
    accountMenu(email, note);
    $('heading').hidden = $('refresh').hidden = false;
    await Promise.all([savingSwitch($('saving'), note), load()]);
  } catch (e) {
    if (!entries.length) $('empty').hidden = true;
    throw e;
  }
});
void alerts();
