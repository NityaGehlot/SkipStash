/**
 * What was on last time: 'skip', 'save' or 'wait' (leave ads alone until YouTube's Skip button appears).
 * A page can start before the settings are read, so YouTube's own page storage keeps this.
 */
const MODE = 'skipstash-mode';
export type Mode = 'skip' | 'save' | 'wait';

export function lastMode(): string | null {
  try { return localStorage.getItem(MODE); } catch { return null; }
}
export function keepMode(mode: Mode | null) {
  try {
    if (mode) localStorage.setItem(MODE, mode);
    else localStorage.removeItem(MODE);
  } catch { /* storage is blocked, so the first ad may be skipped rather than removed */ }
}
