// Up to 0.19, some switches only worked while another was on. Now each stands alone, so what was really on must be written down once.
type Settings = Record<string, unknown>;
export const APART = ['apart', 'enabled', 'wait', 'shorts', 'sponsors', 'guessSponsors', 'saveSponsors', 'saving'];

/** What to store so that everything keeps working as it did, or null if that was done before. */
export function setApart(s: Settings): Settings | null {
  if (s.apart) return null;
  const now: Settings = { apart: true };
  const off = s.enabled === false;
  if (off || s.wait === true) now.shorts = false;
  if (off && s.sponsors === true) now.sponsors = false;
  if (s.sponsors === true || s.guessSponsors !== undefined) now.guessSponsors = !off && s.sponsors === true && s.guessSponsors !== false;
  if (off) now.before = { enabled: true, shorts: s.shorts !== false && s.wait !== true, sponsors: s.sponsors === true, guessSponsors: s.sponsors === true && s.guessSponsors !== false } satisfies Skips;
  if (s.saving === false) now.saveSponsors = false;
  return now;
}

/** Everything the popup's big switch turns off, and back on as it was. */
export const SKIPS = ['enabled', 'shorts', 'sponsors', 'guessSponsors'] as const;
export type Skips = Record<(typeof SKIPS)[number], boolean>;
export const skips = (s: Settings): Skips => ({ enabled: s.enabled !== false, shorts: s.shorts !== false, sponsors: s.sponsors === true, guessSponsors: s.guessSponsors === true });
export const anyOn = (s: Skips) => SKIPS.some(k => s[k]);

export function switchAll(s: Settings, on: boolean): Settings {
  const now = skips(s);
  if (!on) return { enabled: false, shorts: false, sponsors: false, guessSponsors: false, before: now };
  const before = s.before as Skips | undefined;
  return before && anyOn(before) ? before : { enabled: true, shorts: true };
}
