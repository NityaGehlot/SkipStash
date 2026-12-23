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

/** Points links marked data-site at the sign-up page. */
export function linkToSite() {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-site]')) a.href = SITE + a.dataset.site;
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

/** The "Save skipped ads" switch. The popup and Interests page each have one, and they follow each other. */
export async function savingSwitch(button: HTMLElement, note: HTMLElement) {
  const isOn = () => button.getAttribute('aria-checked') === 'true';
  const show = (on: boolean) => button.setAttribute('aria-checked', String(on));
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
