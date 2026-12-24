// Finds a company's own picture for an ad: the one its web page offers for link previews, or else its logo.
// Reading other sites needs a permission the person grants in My Ads or Settings (see dialog.ts). Without it, nothing here runs.
import { line } from './queue.ts';

const ALL_SITES = { origins: ['https://*/*'] };
const DAY = 86_400_000;
type Found = { at: number; pictures: string[] };

export async function picturesOn(): Promise<boolean> {
  const { showPictures } = await chrome.storage.local.get('showPictures');
  return showPictures === true && chrome.permissions.contains(ALL_SITES);
}
/** Must be called straight from a click, or the browser won't show its question. */
export async function allowPictures(): Promise<boolean> {
  const allowed = await chrome.permissions.request(ALL_SITES);
  if (allowed) await chrome.storage.local.set({ showPictures: true });
  return allowed;
}
export async function stopPictures() {
  await chrome.storage.local.set({ showPictures: false });
  await chrome.storage.local.remove('pictures');
  await chrome.permissions.remove(ALL_SITES).catch(() => false);
}

/** Every picture a page offers for itself, best first. */
export function findPictures(page: Document, address: string): string[] {
  const meta = (...names: string[]) => names.flatMap(n =>
    [...page.querySelectorAll(`meta[property="${n}" i], meta[name="${n}" i]`)].map(m => m.getAttribute('content')));
  const icons = (rel: string) => [...page.querySelectorAll(`link[rel~="${rel}" i]`)];
  const size = (l: Element) => (l.getAttribute('type') === 'image/svg+xml' ? 512 : parseInt(l.getAttribute('sizes') ?? '', 10) || 0);
  const logos = [
    ...icons('apple-touch-icon'), ...icons('apple-touch-icon-precomposed'), ...icons('icon').filter(l => size(l) >= 96),
  ].sort((a, b) => size(b) - size(a)).map(l => l.getAttribute('href'));

  const found = [...meta('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'), ...logos].flatMap(raw => {
    try {
      const url = new URL(raw?.trim() || 'none:', address);
      if (url.protocol === 'http:') url.protocol = 'https:';
      return url.protocol === 'https:' && url.href.length < 2000 ? [url.href] : [];
    } catch {
      return [];
    }
  });
  return [...new Set(found)].slice(0, 5);
}

/** Only ordinary public websites: never a number address or a name on the home network. */
export function publicPage(link: string): string | null {
  try {
    const url = new URL(link);
    if (url.protocol === 'http:') url.protocol = 'https:';
    const { hostname, port } = url;
    return url.protocol === 'https:' && !port && /\.[a-z][a-z0-9-]+$/i.test(hostname) && !/\.(local|internal|home|lan|arpa)$/i.test(hostname) ? url.href : null;
  } catch {
    return null;
  }
}

async function read(address: string): Promise<string[]> {
  // No cookies and no referrer, so the company can't tell who is asking or why.
  const answer = await fetch(address, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000), headers: { accept: 'text/html' } });
  if (!answer.ok || !answer.headers.get('content-type')?.includes('html') || !answer.body) return [];
  // Pictures are named in the head, so stop there instead of loading the whole page.
  const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
  let html = '';
  while (html.length < 2_000_000 && !/<\/head>/i.test(html.slice(-70_000))) {
    const { done, value } = await reader.read();
    if (done) break;
    html += value;
  }
  void reader.cancel().catch(() => undefined);
  return findPictures(new DOMParser().parseFromString(html, 'text/html'), answer.url || address);
}

const inTurn = line();
const kept = () => chrome.storage.local.get('pictures').then(s => (s.pictures ?? {}) as Record<string, Found>);
const change = (edit: (all: Record<string, Found>) => void) => inTurn(async () => {
  const pictures = await kept();
  edit(pictures);
  await chrome.storage.local.set({ pictures });
});

/** Forgets pages whose ads are gone. */
export const keepOnly = (links: Set<string>) => change(all => { for (const k of Object.keys(all)) if (!links.has(k)) delete all[k]; });

/** Lets pages that gave no picture be tried again. */
export async function retryMissing() {
  asking.clear();
  await change(all => { for (const k of Object.keys(all)) if (!all[k].pictures.length) delete all[k]; });
}

const asking = new Map<string, Promise<string[]>>();
let busy = 0;
const waiting: (() => void)[] = [];

/** The pictures for a link. Remembered for a month, or for a day if there were none. */
export function picturesFor(link: string): Promise<string[]> {
  let work = asking.get(link);
  if (!work) asking.set(link, (work = look(link)));
  return work;
}
async function look(link: string): Promise<string[]> {
  const page = publicPage(link);
  if (!page) return [];
  const old = (await kept())[link];
  if (old && Date.now() - old.at < (old.pictures.length ? 30 : 1) * DAY) return old.pictures;
  if (busy >= 4) await new Promise<void>(go => waiting.push(go)); // a few at a time
  busy++;
  try {
    let pictures = await read(page).catch(() => [] as string[]);
    const home = new URL('/', page).href;
    if (!pictures.length && home !== page) pictures = await read(home).catch(() => []);
    if (pictures.length || navigator.onLine) await change(all => { all[link] = { at: Date.now(), pictures }; });
    return pictures;
  } finally {
    busy--;
    waiting.shift()?.();
  }
}
