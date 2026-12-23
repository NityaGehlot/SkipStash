import { linkHost, matchAd } from './match.ts';
import { TOPICS } from './topics.ts';
import type { Preferences, SavedAd } from './types.ts';
import { $, ask, el, run, type Status } from './ui.ts';

type Tab = 'forYou' | 'rest' | 'favorites';
type Entry = { ad: SavedAd; forYou: boolean; topics: string[] };

let entries: Entry[] = [];
let tab: Tab = 'forYou';
const search = $<HTMLInputElement>('search');
const topic = $<HTMLSelectElement>('topic');
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];
topic.append(...TOPICS.map(t => el('option', { value: t.id, textContent: t.label })));

const EMPTY: Record<Tab, string> = {
  forYou: 'No matches yet. Pick more interests, or look under Everything else.',
  rest: 'Every stashed ad matches your interests.',
  favorites: 'No favorites yet. Press Favorite on an ad to keep it here.',
};

function picture(ad: SavedAd): HTMLElement {
  const name = ad.advertiser ?? ad.title ?? linkHost(ad.link);
  const placeholder = () => el('div', { className: 'noimage', textContent: [...name][0]?.toUpperCase() ?? '?' });
  if (!ad.image) return placeholder();
  const img = el('img', { src: ad.image, alt: '', referrerPolicy: 'no-referrer', loading: 'lazy' });
  img.onerror = () => img.replaceWith(placeholder());
  return img;
}

function card({ ad, topics }: Entry): HTMLElement {
  const host = linkHost(ad.link);
  const title = ad.title ?? ad.advertiser ?? host;
  const from = [ad.advertiser, host].filter(t => t && t !== title).join(' · ');
  const facts = [
    TOPICS.filter(t => topics.includes(t.id)).map(t => t.label).join(', '),
    ad.timesSeen === 1 ? 'Seen once' : `Seen ${ad.timesSeen} times`,
    `Last seen ${new Date(ad.lastSeen).toLocaleDateString()}`,
  ].filter(Boolean).join(' · ');

  const favorite = el('button', { textContent: 'Favorite' });
  favorite.setAttribute('aria-pressed', String(ad.favorite));
  favorite.onclick = () => run(favorite, $('note'), async () => {
    await ask({ type: 'setFavorite', id: ad.id, favorite: !ad.favorite });
    ad.favorite = !ad.favorite;
    show();
  });
  const remove = el('button', { textContent: 'Delete' });
  remove.onclick = () => run(remove, $('note'), async () => {
    await ask({ type: 'deleteAd', id: ad.id });
    entries = entries.filter(e => e.ad !== ad);
    show();
  });
  const visit = ad.link ? [el('a', { className: 'button primary', href: ad.link, target: '_blank', rel: 'noopener noreferrer', textContent: 'Visit' })] : [];

  return el('article', { className: 'ad' },
    picture(ad),
    el('div', {}, el('h2', { textContent: title }), ...(from ? [el('p', { textContent: from })] : []), el('p', { textContent: facts })),
    el('div', { className: 'actions' }, ...visit, favorite, remove));
}

function show() {
  tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === tab)));
  $('stash').hidden = $('deleteAll').hidden = entries.length === 0;
  const inTab = entries.filter(e => (tab === 'favorites' ? e.ad.favorite : e.forYou === (tab === 'forYou')));
  const words = search.value.trim().toLowerCase();
  const found = inTab.filter(e =>
    (!topic.value || e.topics.includes(topic.value)) &&
    [e.ad.title, e.ad.advertiser, e.ad.link].join(' ').toLowerCase().includes(words));
  $('list').replaceChildren(...found.map(card));
  $('empty').hidden = found.length > 0;
  $('empty').textContent = !entries.length
    ? 'Nothing here yet. Watch YouTube as usual, and skipped ads will show up here.'
    : inTab.length ? 'No ads match your search or topic.' : EMPTY[tab];
}

tabs.forEach(t => (t.onclick = () => { tab = t.dataset.tab as Tab; show(); }));
search.oninput = topic.onchange = show;
$('deleteAll').onclick = () => {
  if (!confirm('Delete every stashed ad? This can’t be undone.')) return;
  void run($('deleteAll'), $('note'), async () => { await ask({ type: 'deleteAll' }); entries = []; show(); });
};

void run(null, $('note'), async () => {
  try {
    if ((await ask<Status>({ type: 'status' })).email === null) {
      $('empty').textContent = 'Sign in to see your stash. Use the SkipStash button in your browser’s toolbar.';
      return;
    }
    const [{ ads }, { prefs }] = await Promise.all([ask<{ ads: SavedAd[] }>({ type: 'listAds' }), ask<{ prefs: Preferences }>({ type: 'getPrefs' })]);
    entries = ads.map(ad => ({ ad, ...matchAd(ad, prefs) }));
    show();
  } catch (e) {
    $('empty').hidden = true;
    throw e;
  }
});
