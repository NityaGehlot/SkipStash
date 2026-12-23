import { cleanLink } from '../links.ts';
import type { CapturedAd } from '../types.ts';
import { ADVERTISER, IMAGE, LINK, TITLE } from './selectors.ts';

const MAX_TEXT = 200;

function text(player: Element, selectors: string[]): string | undefined {
  for (const s of selectors) {
    const t = player.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim();
    if (t) return t.slice(0, MAX_TEXT).replace(/[\uD800-\uDBFF]$/, ''); // never half an emoji
  }
}

function image(player: Element): string | undefined {
  for (const s of IMAGE) {
    const src = player.querySelector(s)?.getAttribute('src');
    if (src?.startsWith('https://') && src.length <= 2000) return src;
  }
}

function link(player: Element): string | undefined {
  for (const s of LINK) {
    for (const el of player.querySelectorAll(s)) {
      const href = el.getAttribute('href') ?? el.querySelector('a[href]')?.getAttribute('href') ?? '';
      // The address can have neighbors, such as a star rating, so try each piece before the whole.
      for (const words of [href, ...[...el.querySelectorAll('*')].filter(e => !e.children.length).map(e => e.textContent), el.textContent]) {
        const found = cleanLink(words ?? '');
        if (found && found.length <= 2000) return found;
      }
    }
  }
}

/** Reads the ad on screen, or null when there is nothing worth saving. */
export function readAd(player: Element, now: number): CapturedAd | null {
  const found = { advertiser: text(player, ADVERTISER), title: text(player, TITLE), image: image(player), link: link(player) };
  if (!found.advertiser && !found.title && !found.link) return null;
  return { ...Object.fromEntries(Object.entries(found).filter(([, v]) => v)), seenAt: now };
}

/** For problem reports: which parts of an ad were on screen, by class name only, never their words. */
export function adParts(player: Element): string[] {
  const names = new Set([...player.querySelectorAll('[class]')].flatMap(e => [...e.classList]));
  return [...names].filter(n => /^ytp-.*(ad-|advertiser|interstitial|flyout)/.test(n)).sort().slice(0, 80);
}
