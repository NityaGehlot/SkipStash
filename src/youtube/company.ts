// Works out which company paid for a video's sponsored part, from the links in its description.
import { cleanLink } from '../links.ts';
import type { CapturedAd } from '../types.ts';
import { NOT_SPONSORED, OFFER, SPONSOR } from './guess.ts';

/** Places a link in a description goes to that are hardly ever the sponsor. */
const NOT_COMPANIES = new RegExp(`(^|\\.)(${[
  'youtube.com', 'youtu.be', 'instagram.com', 'twitter.com', 'x.com', 'facebook.com', 'fb.com', 'tiktok.com', 'threads.net', 'threads.com', 'discord.gg', 'discord.com', 'patreon.com', 'twitch.tv',
  'reddit.com', 'linkedin.com', 'spotify.com', 'soundcloud.com', 'bandcamp.com', 'music.apple.com', 'podcasts.apple.com', 'paypal.com', 'paypal.me', 'ko-fi.com', 'buymeacoffee.com', 'linktr.ee', 'github.com',
  'wikipedia.org', 'amazon.com', 'amzn.to', 'amzn.com', 'docs.google.com', 'goo.gl', 'forms.gle', 'snapchat.com', 'bsky.app', 'gofundme.com', 'creativecommons.org', 'teespring.com', 'imdb.com', 'pinterest.com', 't.me', 'whatsapp.com',
].map(h => h.replace('.', '\\.')).join('|')})$`);
/** Short links, which don't say whose they are. */
const SHORT = /(^|\.)(bit\.ly|tinyurl\.com|geni\.us|rebrand\.ly|cutt\.ly|lnk\.to|t\.ly|ow\.ly|shorturl\.at|sponsr\.is|smart\.link|linkly\.link)$/;
/** Links that name the company first, like acme.sjv.io. */
const NAMED_FIRST = /\.(sjv\.io|pxf\.io|onelink\.me|app\.link|page\.link|ojrq\.net|evyy\.net)$/;
const OWN = /\b(?:merch|my (?:book|course|store|shop|newsletter|website|channel|gear|music|other)|patreon|subscribe|support (?:me|us|the channel)|music (?:by|from)|follow me|become a member|affiliate)\b/i;
const LINKS = /(?:https?:\/\/|\bwww\.|\b(?=(?:[\w-]+\.)+(?:com|org|net|io|co|gg|tv|ai|app)\/))[^\s<>"]+/gi;
const NAME = "([A-Z0-9][\\w&'’+-]*(?:\\.[a-z]{2,3}\\b)?(?: [A-Z0-9&][\\w&'’+-]*){0,3})";
const NAMED = [
  new RegExp(`[Tt]han(?:ks|k you)(?: so much| again)? to ${NAME} for (?:sponsoring|supporting|partnering)`),
  new RegExp(`(?:[Ss]ponsored|SPONSORED|[Bb]rought to you) (?:by|BY):? ${NAME}`),
  new RegExp(`[Ss]ponsor(?: of (?:today's|this|the) video)?(?: is|:| -| –) ${NAME}`),
];

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const plain = (text: string) => text.replace(/[‘’]/g, "'");

/** The part of a web address that is the company's name, or '' if it doesn't have it. */
function label(host: string): string {
  if (SHORT.test(host)) return '';
  const parts = host.replace(/^www\./, '').split('.');
  if (NAMED_FIRST.test(host)) return parts[0];
  const ending = parts.length > 2 && /^(co|com|org|net)$/.test(parts.at(-2)!) && parts.at(-1)!.length === 2 ? 2 : 1;
  return parts.at(-1 - ending) ?? '';
}

/** The name as the description writes it: nordvpn is NordVPN, and skillshare might be Skill Share. */
function written(name: string, words: string): string | undefined {
  for (const n of [name, name.replace(/^(?:get|try|join|go|use|drink|shop|hello)(?=.{3})/, ''), name.replace(/(.{3})(?:app|hq|shop|official)$/, '$1')]) {
    const letters = squash(n);
    if (letters.length < 3) continue;
    const found = [...words.matchAll(new RegExp(`(?<![\\w])${[...letters].join("[ '.&-]?")}(?!\\w)`, 'gi'))].map(m => m[0]);
    const proper = found.find(f => /[A-Z]/.test(f));
    if (proper) return proper;
  }
}

type Company = Required<Pick<CapturedAd, 'advertiser' | 'link'>>;
/** The likeliest company, or null rather than name the wrong one. */
export const findCompany = (description: string, said = ''): Company | null => findCompanies(description, said)[0] ?? null;

/** Every company that seems to be a sponsor, likeliest first. `said` is what is heard during the part, if that's known. */
export function findCompanies(description: string, said = ''): Company[] {
  const lines = plain(description).split(/\r?\n/).map(l => l.trim());
  const words = lines.map(l => l.replace(LINKS, ' '));
  const hasLink = (i: number) => lines[i] !== undefined && lines[i] !== words[i];
  const heard = squash(said);
  const sponsored = (text: string) => [...SPONSOR, /\bsponsor(?:s|ed|ing)?\b/].some(r => {
    const m = text.match(r);
    return m !== null && !NOT_SPONSORED.test(text.slice(Math.max(0, m.index! - 45), m.index));
  });

  const found = new Map<string, Company & { score: number }>();
  lines.forEach((line, i) => {
    // The words that go with a link are on its line, or on a line of their own right beside it.
    const near = [hasLink(i - 1) ? '' : words[i - 1] ?? '', words[i], hasLink(i + 1) ? '' : words[i + 1] ?? ''].join(' \n ');
    for (const [raw] of line.matchAll(LINKS)) {
      const link = cleanLink(raw.replace(/[)\],.!?;:'*]+$/, ''));
      if (!link || link.length > 2000) continue;
      const host = new URL(link).hostname;
      if (NOT_COMPANIES.test(host)) continue;
      const name = label(host);
      const advertiser = (name && written(name, words.join('\n'))) || NAMED.map(r => near.match(r)?.[1]).find(Boolean) || (name && name[0].toUpperCase() + name.slice(1));
      if (!advertiser) continue;
      const low = near.toLowerCase();
      const score = (sponsored(low) ? 5 : 0)
        + Math.min(6, 3 * OFFER.filter(o => o.deal && o.words.test(low)).length)
        + ([name, advertiser].some(n => squash(n).length >= 4 && heard.includes(squash(n))) ? 6 : 0)
        - (OWN.test(words[i]) ? 4 : 0);
      const key = squash(advertiser);
      if (score >= 5 && score > (found.get(key)?.score ?? 0)) found.set(key, { score, advertiser: advertiser.slice(0, 100), link });
    }
  });
  return [...found.values()].sort((a, b) => b.score - a.score).map(({ advertiser, link }) => ({ advertiser, link }));
}
