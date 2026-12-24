// Tells newer versions of SkipStash apart. Every one is announced in web/version.json.

export type Release = { version: string; art?: string; changes: { title: string; text: string }[] };
export type Update = { version: string; news: string; releases?: Release[] };

/** Is version a newer than version b? */
export function newer(a: string, b: string): boolean {
  const [x, y] = [a, b].map(v => v.split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

/** Reads an announcement, or null if it isn't one. */
export function readUpdate(sent: unknown): Update | null {
  const { version, news, releases } = (sent ?? {}) as Record<string, unknown>;
  if (!isVersion(version)) return null;
  const listed = Array.isArray(releases) ? releases.slice(0, 40).flatMap(readRelease) : [];
  return { version, news: short(news), ...(listed.length && { releases: listed }) };
}
const isVersion = (v: unknown): v is string => typeof v === 'string' && /^\d{1,5}(\.\d{1,5}){0,3}$/.test(v);
const short = (text: unknown) => (typeof text === 'string' ? text.slice(0, 200) : '');
function readRelease(sent: unknown): Release[] {
  const { version, art, changes } = (sent ?? {}) as Record<string, unknown>;
  if (!isVersion(version) || !Array.isArray(changes)) return [];
  return [{ version, ...(typeof art === 'string' && { art }), changes: changes.slice(0, 8).map(c => ({ title: short(c?.title), text: short(c?.text) })) }];
}

/** Every known version, newest first. What the website says wins over what came with the extension. The installed one is always there. */
export function history(sent: Update | null | undefined, own: Update | null, installed: string): Release[] {
  const all = new Map<string, Release>();
  for (const r of [...(own?.releases ?? []), ...(sent?.releases ?? [])]) all.set(r.version, r);
  if (sent && !all.has(sent.version)) all.set(sent.version, { version: sent.version, changes: sent.news ? [{ title: sent.news, text: '' }] : [] });
  if (!all.has(installed)) all.set(installed, { version: installed, changes: [] });
  return [...all.values()].sort((a, b) => (newer(a.version, b.version) ? -1 : 1));
}

/** Reads the list of a version's files and what each must hash to, or null if anything about it is odd. */
export function readFiles(sent: unknown): { version: string; files: Record<string, string> } | null {
  const version = readUpdate(sent)?.version;
  const { files } = (sent ?? {}) as { files?: unknown };
  if (!version || typeof files !== 'object' || !files || !('manifest.json' in files)) return null;
  const fine = Object.entries(files).every(([path, hash]) => /^\w[\w.-]*(\/\w[\w.-]*)*$/.test(path) && typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash));
  return fine ? { version, files: files as Record<string, string> } : null;
}

export const CHECK_EVERY = 24 * 60 * 60 * 1000;

/** The announced version, if it is newer than the one installed. */
export async function pendingUpdate(): Promise<Update | null> {
  const { latest } = await chrome.storage.local.get('latest') as { latest?: Update };
  return latest && newer(latest.version, chrome.runtime.getManifest().version) ? latest : null;
}
