import type { SavedAd } from './types.ts';

/** One spreadsheet cell. Text that a spreadsheet would run as a formula is kept as plain text. */
const cell = (value: string | number) => {
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const day = (time: number) => new Date(time).toISOString().slice(0, 10);

export function toCsv(ads: SavedAd[]): string {
  const rows = ads.map(a => [a.title ?? '', a.advertiser ?? '', a.link ?? '', day(a.firstSeen), day(a.lastSeen), a.timesSeen, a.favorite ? 'yes' : 'no']);
  const all = [['Ad', 'Advertiser', 'Link', 'First seen', 'Last seen', 'Times seen', 'Favorite'], ...rows];
  return `\uFEFF${all.map(r => r.map(cell).join(',')).join('\r\n')}\r\n`; // the mark tells Excel it is UTF-8
}
