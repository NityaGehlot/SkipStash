import { linkHost, matchAd } from './match.ts';
import { allowPictures, keepOnly, picturesFor, picturesOn, retryMissing, stopPictures } from './pictures.ts';
import { poster, showKnown, showPicture } from './poster.ts';
import { TOPICS } from './topics.ts';
import type { Preferences, SavedAd } from './types.ts';
import { $, accountMenu, ask, el, icon, linkToSite, openAccount, run, savingSwitch } from './ui.ts';

type Tab = 'forYou' | 'rest' | 'favorites';
type Entry = { ad: SavedAd; forYou: boolean; topics: string[] };

let entries: Entry[] = [];
let tab: Tab = 'forYou';
let topic = '';
const search = $<HTMLInputElement>('search');
const note = $('note');
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];

const EMPTY: Record<Tab, string> = {
  forYou: 'No matches yet. Add more interests, or look under Everything else.',
  rest: 'Every saved ad matches your interests.',
  favorites: 'No favorites yet. Press the star on an ad to keep it here.',
};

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

async function remove(entry: Entry, tile: HTMLElement) {
  const { ad } = entry;
  await act(null, async () => {
    await ask({ type: 'deleteAd', id: ad.id });
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      await tile.animate({ opacity: 0, transform: 'scale(.9)' }, { duration: 160, easing: 'ease-in' }).finished;
    entries = entries.filter(e => e !== entry);
    show();
    return 'Deleted';
  });
  if (entries.includes(entry)) return; // it failed, and the message says why
  const undo = el('button', { textContent: 'Undo' });
  undo.onclick = () => act(undo, async () => {
    await ask({ type: 'restoreAd', ad });
    entries = [...entries, entry].sort((a, b) => b.ad.lastSeen - a.ad.lastSeen);
    show();
  });
  note.append(undo);
}

function card(entry: Entry): HTMLElement {
  const { ad } = entry;
  const host = linkHost(ad.link);
  const title = ad.title ?? ad.advertiser ?? host;
  const from = ad.advertiser && ad.advertiser !== title ? ad.advertiser : host;

  const favorite = iconButton('star', 'Favorite', 'star');
  favorite.setAttribute('aria-pressed', String(ad.favorite));
  favorite.onclick = () => act(favorite, async () => {
    await ask({ type: 'setFavorite', id: ad.id, favorite: !ad.favorite });
    ad.favorite = !ad.favorite;
    show();
  });
  const bin = iconButton('trash', 'Delete', 'remove');
  const picture = poster(title, from || title, ad.image);
  if (pictures && ad.link) {
    picture.dataset.link = ad.link;
    if (!showKnown(picture, ad.link)) nearby.observe(picture);
  }
  favorite.style.setProperty('--fg', picture.style.getPropertyValue('--fg'));

  const seen = `Seen ${ad.timesSeen === 1 ? '' : `${ad.timesSeen} times, last `}${lastSeen(ad.lastSeen)}`;
  const about = el('div', {});
  if (ad.link) about.append(el('p', { className: 'from' }, el('a', { className: 'visit', href: ad.link, target: '_blank', rel: 'noopener noreferrer', textContent: `Visit ${host}` })));
  else if (from) about.append(el('p', { className: 'from', textContent: from }));
  about.append(el('p', { className: 'hint', textContent: seen }));

  const tile = el('article', { className: 'ad' }, picture, favorite, el('div', { className: 'about' }, about, bin));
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

/** Offers company pictures until the person has said yes or no. The account menu can change it later. */
async function showPictureChoice() {
  const { showPictures } = await chrome.storage.local.get('showPictures');
  $('pictures').textContent = pictures ? 'Hide company pictures' : 'Show company pictures';
  $('pictures').hidden = entries.length === 0;
  $('offer').hidden = pictures || showPictures === false || !entries.some(e => e.ad.link);
}
const turnOn = (button: HTMLElement) => act(button, async () => {
  if (!(await allowPictures())) return 'Your browser didn’t allow it, so ads keep their colors.';
  pictures = true;
  show();
  await showPictureChoice();
});
$('allow').onclick = () => turnOn($('allow'));
$('notNow').onclick = () => act($('notNow'), async () => {
  await stopPictures();
  await showPictureChoice();
  return 'You can turn pictures on later from your account button.';
});
$('pictures').onclick = () => {
  $<HTMLDetailsElement>('menu').open = false;
  if (!pictures) return void turnOn($('pictures'));
  void act($('pictures'), async () => { await stopPictures(); pictures = false; show(); await showPictureChoice(); });
};

const inTab = (t: Tab) => entries.filter(e => (t === 'favorites' ? e.ad.favorite : e.forYou === (t === 'forYou')));

function showTabs() {
  for (const t of tabs) {
    const on = t.dataset.tab === tab;
    t.setAttribute('aria-selected', String(on));
    t.querySelector('span')!.textContent = String(inTab(t.dataset.tab as Tab).length);
    if (on) {
      t.parentElement!.style.setProperty('--x', `${t.offsetLeft}px`);
      t.parentElement!.style.setProperty('--w', `${t.offsetWidth}px`);
    }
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
  $('stash').hidden = $('deleteAll').hidden = entries.length === 0;
  const here = inTab(tab);
  showTabs();
  showTopics(here);
  const words = search.value.trim().toLowerCase();
  const found = here.filter(e =>
    (!topic || e.topics.includes(topic)) &&
    [e.ad.title, e.ad.advertiser, e.ad.link].join(' ').toLowerCase().includes(words));
  $('list').replaceChildren(...found.map(card));
  $('empty').hidden = found.length > 0;
  $('empty').textContent = !entries.length
    ? 'Nothing here yet. Watch YouTube as usual, and skipped video ads will show up here.'
    : here.length ? 'No ads match your search.' : EMPTY[tab];
}

async function load() {
  const { waiting } = await ask<{ waiting: number }>({ type: 'sendWaiting' }); // anything seen while offline
  const [{ ads }, { prefs }] = await Promise.all([ask<{ ads: SavedAd[] }>({ type: 'listAds' }), ask<{ prefs: Preferences }>({ type: 'getPrefs' })]);
  entries = ads.map(ad => ({ ad, ...matchAd(ad, prefs) }));
  pictures = await picturesOn();
  if (pictures) await keepOnly(new Set(ads.flatMap(a => a.link ?? [])));
  show();
  await showPictureChoice();
  if (waiting) throw new Error(`${waiting} skipped ${waiting === 1 ? 'ad is' : 'ads are'} still waiting to be saved. Press Refresh to try again.`);
}

tabs.forEach(t => (t.onclick = () => { tab = t.dataset.tab as Tab; show(); }));
search.oninput = show;
document.fonts.ready.then(showTabs);
window.addEventListener('resize', showTabs);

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
$('report').onclick = () => {
  $<HTMLDetailsElement>('menu').open = false;
  void act($('report'), async () => {
    await navigator.clipboard.writeText((await ask<{ report: string }>({ type: 'report' })).report);
    return 'Copied';
  });
};
$('deleteAll').onclick = () => {
  if (!confirm('Delete every saved ad? This can’t be undone.')) return;
  $<HTMLDetailsElement>('menu').open = false;
  void act($('deleteAll'), async () => { await ask({ type: 'deleteAll' }); entries = []; await keepOnly(new Set()); show(); await showPictureChoice(); });
};

linkToSite();
void run(null, note, async () => {
  try {
    const { email } = await openAccount();
    if (email === null) {
      $('empty').hidden = true;
      $('signedOut').hidden = false;
      return;
    }
    accountMenu(email, note);
    $('heading').hidden = $('refresh').hidden = $('toInterests').hidden = false;
    await Promise.all([savingSwitch($('saving'), note), load()]);
  } catch (e) {
    $('empty').hidden = true;
    throw e;
  }
});
