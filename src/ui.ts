// Small helpers shared by the popup and pages.
import { SITE } from './site.ts';
import type { Preferences } from './types.ts';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

let account: string | undefined;

/** Ties this page to the account it was opened with, and reloads it when someone signs in or out. */
export async function openAccount(leaving: () => boolean = () => false): Promise<Status> {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.signedIn && !leaving()) location.reload();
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

export type Status = { configured: boolean; email: string | null; uid: string | null; hasPassword: boolean };

const ICONS: Record<string, string> = {
  refresh: 'M20 11a8 8 0 1 0-2.3 6.7M20 4v7h-7',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4',
  star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8Z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  remove: 'M7 7l10 10M17 7 7 17',
  next: 'm9 5 7 7-7 7',
  stash: 'M4 13v4a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4M9 4v8l6-4Z',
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

/** The round account button at the top of each page: who is signed in, and signing out. */
export function accountMenu(email: string, note: HTMLElement) {
  const menu = $<HTMLDetailsElement>('menu');
  menu.querySelector('summary')!.textContent = email[0].toUpperCase();
  $('who').textContent = email;
  menu.hidden = false;
  $('signOut').onclick = () => run($('signOut'), note, async () => { await ask({ type: 'signOut' }); }); // the page reloads itself
  document.addEventListener('click', e => { if (!menu.contains(e.target as Node)) menu.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.open = false; });
}

/** Points links marked data-site at the sign-up page. */
export function linkToSite() {
  const set = () => {
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-site]')) {
      a.href = `${SITE}${a.dataset.site || '?'}&theme=${document.documentElement.dataset.theme}`.replace('?&', '?');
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
  show((await ask<{ prefs: Preferences }>({ type: 'getPrefs' })).prefs.saving);
  button.removeAttribute('disabled');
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
