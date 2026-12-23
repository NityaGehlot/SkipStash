import { TOPICS } from './topics.ts';
import type { CapturedAd, Preferences, SavedAd } from './types.ts';

const cache = new Map<string, RegExp>();

const tidy = (text: string) => text.normalize('NFKC').replace(/[‘’]/g, "'").trim();

/** Matches a whole word or phrase, in any case, singular or plural. */
function wordPattern(phrase: string): RegExp {
  let re = cache.get(phrase);
  if (!re) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
    const plural = /[^aeiou\W]y$/i.test(escaped) ? `${escaped.slice(0, -1)}(?:y|ies)` : `${escaped}s?`;
    re = new RegExp(`(?<![\\p{L}\\p{N}])${plural}(?![\\p{L}\\p{N}])`, 'iu');
    cache.set(phrase, re);
  }
  return re;
}
const has = (text: string, phrase: string) => tidy(phrase) !== '' && wordPattern(tidy(phrase)).test(tidy(text));

export function linkHost(link?: string): string {
  try {
    return link ? new URL(link).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

/** The site's name without its ending, so acme.ai is not about AI. App stores say nothing about the ad. */
function siteName(link?: string): string {
  const host = linkHost(link);
  return /^(apps\.apple|itunes\.apple|play\.google)\.com$/.test(host) ? '' : host.replace(/\.[^.]+$/, '');
}

export function matchAd(ad: SavedAd, prefs: Preferences): { forYou: boolean; topics: string[] } {
  const words = [ad.advertiser, ad.title].filter(Boolean).join(' | ');
  const text = `${words} | ${linkHost(ad.link)}`;
  const about = `${words} | ${siteName(ad.link)}`;
  const topics = TOPICS.filter(t => t.words.some(w => has(about, w))).map(t => t.id);
  return { topics, forYou: topics.some(t => prefs.topics.includes(t)) || prefs.keywords.some(k => has(text, k)) };
}

export function isBlocked(ad: CapturedAd, blocked: string[]): boolean {
  // YouTube often shows only a headline, which is then usually the brand name.
  const text = `${ad.advertiser ?? ad.title ?? ''} | ${linkHost(ad.link)}`;
  // People may paste a web address: keep just the site.
  const site = (b: string) => b.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/^([^\s/]+\.[^\s/]+)\/.*$/, '$1');
  return blocked.some(b => has(text, site(b)));
}
