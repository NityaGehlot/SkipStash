import { TOPICS } from './topics.ts';
import type { CapturedAd, Preferences, SavedAd } from './types.ts';

const cache = new Map<string, RegExp>();

/** Matches a whole word or phrase, in any case, with an optional plural "s". */
function wordPattern(phrase: string): RegExp {
  let re = cache.get(phrase);
  if (!re) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
    re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}s?(?![\\p{L}\\p{N}])`, 'iu');
    cache.set(phrase, re);
  }
  return re;
}
const has = (text: string, phrase: string) => phrase.trim() !== '' && wordPattern(phrase.trim()).test(text);

export function linkHost(link?: string): string {
  try {
    return link ? new URL(link).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

export function matchAd(ad: SavedAd, prefs: Preferences): { forYou: boolean; topics: string[] } {
  const text = [ad.advertiser, ad.title, linkHost(ad.link)].filter(Boolean).join(' | ');
  const topics = TOPICS.filter(t => t.words.some(w => has(text, w))).map(t => t.id);
  return { topics, forYou: topics.some(t => prefs.topics.includes(t)) || prefs.keywords.some(k => has(text, k)) };
}

export function isBlocked(ad: CapturedAd, blocked: string[]): boolean {
  // YouTube often shows only a headline, which is then usually the brand name.
  const text = `${ad.advertiser ?? ad.title ?? ''} | ${linkHost(ad.link)}`;
  return blocked.some(b => has(text, b));
}
