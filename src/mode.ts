/**
 * What was on last time. A page can start before the settings are read, so YouTube's own page storage keeps this.
 * 'wait' leaves ads alone until YouTube's Skip button appears. Shorts have their own switch, kept as an ending: 'wait+shorts'.
 */
const MODE = 'skipstash-mode';
const SHORTS = '+shorts';
export type Mode = 'off' | 'skip' | 'save' | 'wait';

export function lastMode(): { mode: string | null; shorts: boolean } {
  let kept: string | null = null;
  try { kept = localStorage.getItem(MODE); } catch { /* storage is blocked */ }
  return { mode: kept?.replace(SHORTS, '') ?? null, shorts: kept?.endsWith(SHORTS) ?? false };
}
export function keepMode(mode: Mode, shorts: boolean) {
  try { localStorage.setItem(MODE, mode + (shorts ? SHORTS : '')); } catch { /* the first ad may be skipped rather than removed */ }
}
