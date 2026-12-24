// Tells newer versions of SkipStash apart. Every one is announced in web/version.json.

export type Update = { version: string; news: string };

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
  const { version, news } = (sent ?? {}) as Record<string, unknown>;
  if (typeof version !== 'string' || !/^\d{1,5}(\.\d{1,5}){0,3}$/.test(version)) return null;
  return { version, news: typeof news === 'string' ? news.slice(0, 200) : '' };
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
