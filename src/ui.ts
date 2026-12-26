// Small helpers shared by the popup and pages.
import { SITE } from './site.ts';
import { pendingUpdate, type Update } from './update.ts';
import type { Preferences, Stash } from './types.ts';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let account: string | undefined;

/** Ties this page to the account it was opened with, and reloads it when someone signs in or out. */
export async function openAccount(staying: () => boolean = () => false): Promise<Status> {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.signedIn && !leaving && !staying()) location.reload();
  });
  const status = await ask<Status>({ type: 'status' });
  account = status.uid ?? undefined;
  return status;
}

/** Asks the background worker; throws a readable message if it fails. */
export async function ask<T = object>(msg: object): Promise<T> {
  const r = await chrome.runtime.sendMessage(account ? { ...msg, uid: account } : msg);
  if (r?.error) throw new Error(r.error);
  return r as T;
}

/** What was true when a page was last open, read in an instant so pages needn't start empty. The cloud has the last word. */
export async function remembered() {
  const kept = await chrome.storage.local.get(['signedIn', 'account', 'stash', 'prefs', 'saving']) as {
    signedIn?: boolean; account?: { email: string; hasPassword: boolean }; stash?: Stash; prefs?: Preferences & { uid: string }; saving?: boolean;
  };
  return kept.signedIn && kept.account ? { ...kept, account: kept.account } : null;
}

export type Status = { configured: boolean; email: string | null; uid: string | null; hasPassword: boolean };

const ICONS: Record<string, string> = {
  refresh: 'M20 11a8 8 0 1 0-2.3 6.7M20 4v7h-7',
  gear: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  skip: 'M5 5v14l10-7ZM19 5v14',
  look: 'M12 4a8 8 0 1 0 0 16ZM12 4a8 8 0 0 1 0 16',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5 20c.6-3.5 3.4-5 7-5s6.4 1.5 7 5',
  info: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 11.5v4M12 8.5v.01',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  remove: 'M7 7l10 10M17 7 7 17',
  stash: 'M4 13v4a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4M9 4v8l6-4Z',
  out: 'M8 16 16.500 7.500M9.500 7H17v7.500',
  heart: 'M12 20S4 15 4 9.500A4.200 4.200 0 0 1 12 7a4.200 4.200 0 0 1 8 2.500C20 15 12 20 12 20Z',
};
export function icon(name: string, svg: Element = document.createElementNS('http://www.w3.org/2000/svg', 'svg')): Element {
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.replaceChildren(path);
  return svg;
}
document.querySelectorAll<SVGElement>('svg[data-icon]').forEach(svg => icon(svg.dataset.icon!, svg));

/** The sign-up page, in the colors this page has. */
const siteLink = (query: string) => `${SITE}${query || '?'}&theme=${document.documentElement.dataset.theme}`.replace('?&', '?');
let leaving = false;
/** Goes to the sign-in page, for pages that are no use to someone signed out. */
export function goSignIn() {
  leaving = true;
  location.replace(siteLink('?signin'));
}
export async function signOut() {
  leaving = true; // go straight there, rather than reloading first
  try {
    await ask({ type: 'signOut' });
  } catch (e) {
    leaving = false;
    throw e;
  }
  goSignIn();
}

/** The round account button at the top of each page: who is signed in, and signing out. */
export function accountMenu(email: string, note: HTMLElement) {
  const menu = $<HTMLDetailsElement>('menu');
  const drawn = !menu.hidden;
  menu.querySelector('summary')!.textContent = email[0].toUpperCase();
  $('who').textContent = email;
  menu.hidden = false;
  $('signOut').onclick = () => run($('signOut'), note, signOut);
  if (drawn) return;
  document.addEventListener('click', e => { if (!menu.contains(e.target as Node)) menu.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.open = false; });
}

/** Points links marked data-site at the sign-up page. */
export function linkToSite() {
  const set = () => {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-site]')) {
      a.href = siteLink(a.dataset.site!);
    }
  };
  set();
  window.addEventListener('themechange', set);
}

/** Creates an element. Text is always plain text, never HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

/** Runs an action with its button disabled, showing any problem in `out`. */
export async function run(button: HTMLElement | null, out: HTMLElement, action: () => Promise<string | void>) {
  button?.toggleAttribute('disabled', true);
  out.textContent = '';
  try {
    out.textContent = (await action()) ?? '';
    out.className = 'note';
  } catch (e) {
    out.textContent = (e as Error).message;
    out.className = 'note problem';
  } finally {
    button?.toggleAttribute('disabled', false);
  }
}

/** The "Save skipped ads" switch. The popup and pages each have one, and they follow each other. */
export async function savingSwitch(button: HTMLElement, note: HTMLElement) {
  const isOn = () => button.getAttribute('aria-checked') === 'true';
  const show = (on: boolean) => {
    button.setAttribute('aria-checked', String(on));
    $('savingHint').textContent = on ? 'Skipped video ads are saved to My Ads.' : 'Ads are still skipped, but none are saved.';
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.saving) show(changes.saving.newValue !== false);
  });
  button.onclick = () =>
    run(button, note, async () => {
      const on = !isOn();
      await ask({ type: 'setSaving', saving: on });
      show(on);
    });
  show((await chrome.storage.local.get('saving')).saving !== false);
  button.removeAttribute('disabled');
  show((await ask<{ prefs: Preferences }>({ type: 'getPrefs' })).prefs.saving); // perhaps changed on another computer
}

/** Points out YouTube tabs that need a refresh before SkipStash works in them, for as long as there are any. */
export async function watchOldTabs(note: HTMLElement, changed: (count: number) => void = () => {}) {
  const show = (count: number) => {
    $('oldTabs').hidden = count === 0;
    changed(count);
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.oldTabs) show(Number(changes.oldTabs.newValue ?? 0));
  });
  $('refreshTabs').onclick = () => run($('refreshTabs'), note, async () => { await ask({ type: 'refreshTabs' }); });
  show((await ask<{ count: number }>({ type: 'oldTabs' })).count);
}

/** Says when a newer version is ready, and looks for one right now. The update page does the rest. */
export async function watchUpdate(changed: (update: Update | null) => void) {
  const show = async () => changed(await pendingUpdate());
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.latest) void show(); });
  void ask({ type: 'checkForUpdate' }).catch(() => undefined); // offline? Then what was last heard stands
  await show();
}

/** Fills in the notice that the popup and Settings have. */
export function drawUpdate(update: Update | null) {
  $('update').hidden = !update;
  if (!update) return;
  $('updateTitle').textContent = `Version ${update.version} is ready`;
  $('updateNews').textContent = update.news;
}

/** The notice in the corner of a page. Once closed it stays closed in this tab, and is back when SkipStash is next opened. */
export function updateAlert(update: Update | null, open: () => unknown) {
  document.querySelector('.alert:not(.changed)')?.remove();
  if (!update || sessionStorage.getItem('closedUpdate') === update.version) return;
  const go = el('button', { className: 'primary', onclick: open }, 'Update now');
  const close = el('button', { className: 'round', title: 'Dismiss', onclick: () => {
    sessionStorage.setItem('closedUpdate', update.version);
    box.remove();
  } }, icon('remove') as SVGElement);
  close.setAttribute('aria-label', 'Dismiss');
  const box = el('aside', { className: 'newer alert' },
    el('img', { src: 'icon128.png', alt: '' }), el('h2', {}, 'A new update is available'), el('p', {}, update.news || `SkipStash ${update.version}`), go, close);
  box.setAttribute('role', 'status');
  document.body.append(box);
}

/** After a setting that YouTube follows is changed, offers to refresh the tabs still using the old one. Says nothing if there are none. */
export function offerRefresh() {
  let box: HTMLElement | undefined;
  const check = async () => {
    const { count } = await ask<{ count: number }>({ type: 'changedTabs' });
    box?.remove(); // changed back, or refreshed by hand
    box = undefined;
    if (count) show(count);
  };
  function show(count: number) {
    const title = el('h2', {}, 'Refresh YouTube?');
    const text = el('p', {}, `${count === 1 ? 'An open YouTube tab is' : `${count} open YouTube tabs are`} still using your old setting. Videos pick up where they were.`);
    const go = el('button', { className: 'primary', onclick: async () => {
      go.disabled = true;
      await ask({ type: 'refreshChanged' });
      title.textContent = 'YouTube refreshed';
      text.textContent = 'Your new setting is on.';
      go.remove();
      setTimeout(() => mine.remove(), 2500);
    } }, 'Refresh YouTube');
    const close = el('button', { className: 'round', title: 'Dismiss', onclick: () => mine.remove() }, icon('remove') as SVGElement);
    close.setAttribute('aria-label', 'Dismiss');
    const inPopup = document.body.classList.contains('popup');
    const mine = el('aside', { className: `newer changed${inPopup ? '' : ' alert'}` }, el('img', { src: 'icon128.png', alt: '' }), title, text, go, close);
    mine.setAttribute('role', 'status');
    if (inPopup) $('hero').after(mine);
    else document.body.append(mine);
    box = mine;
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && document.visibilityState === 'visible' && ['enabled', 'wait', 'shorts', 'saving'].some(k => changes[k])) void check();
  });
  document.addEventListener('visibilitychange', () => { if (box?.isConnected && document.visibilityState === 'visible') void check(); });
}

/** The corner notices of the extension's own pages. */
export const alerts = () => { offerRefresh(); return watchUpdate(update => updateAlert(update, () => chrome.tabs.create({ url: 'update.html' }))); };
