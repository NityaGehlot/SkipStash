// Runs inside YouTube's own page, where the player's functions and what YouTube sends can be reached.
// Takes ads out of videos before they show when nothing needs to be read from them. When an ad has been read,
// reloads the video at the same spot without its ads, before the ad can bring up its closing card.
import { AD_PLAYING_CLASSES, PLAYER, RELOAD, REMOVE, REMOVE_UNSAVEABLE, VIDEO_DESCRIPTION, VIDEO_FIRST_DESCRIPTION } from './youtube/selectors.ts';
import { about, hasAds, removeAds } from './youtube/videoAds.ts';

type Player = HTMLElement & {
  getVideoData?: () => { video_id?: string; isLive?: boolean };
  getCurrentTime?: () => number;
  getPlayerState?: () => number;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById?: (id: string, startSeconds?: number) => void;
};
const PLAYING = 1;
const findPlayer = () => document.querySelector<Player>(PLAYER);

/** Asks content.ts, which knows the settings. It says yes by cancelling the event. */
const ask = (question: string) => !document.dispatchEvent(new CustomEvent(question, { cancelable: true }));

/** Reloading would lose a playlist's place. */
const reloadablePage = () => location.pathname === '/watch' && !new URLSearchParams(location.search).has('list');

let reloaded: string | undefined; // this video's ads were already dealt with
const startsAt = new Map<string, number>(); // where YouTube picks up a video that was partly watched

/** Takes the ads out of what YouTube sent, if they shouldn't show. Returns whether anything changed. */
function clean(sent: unknown): boolean {
  const { id, live, startsAt: start } = about(sent);
  if (id && start) startsAt.set(id, start);
  if (!hasAds(sent)) return false;
  const remove = ask(REMOVE) || ((live || !reloadablePage() || (id !== undefined && id === reloaded)) && ask(REMOVE_UNSAVEABLE));
  if (remove) removeAds(sent);
  return remove;
}

// The first video comes with the page. It is looked at when YouTube reads it, when the settings are more likely to be known.
let first: unknown;
let checked = false;
Object.defineProperty(window, VIDEO_FIRST_DESCRIPTION, {
  configurable: true,
  enumerable: true,
  set(value) { first = value; checked = false; },
  get() {
    if (!checked && typeof first === 'object' && first) {
      try { checked = clean(first) || !hasAds(first); } catch { /* the video must play whatever happens here */ }
    }
    return first;
  },
});

// Later videos are asked for, in either of two ways.
const realFetch = window.fetch;
window.fetch = async function (...args: Parameters<typeof fetch>) {
  const response = await realFetch.apply(this, args);
  try {
    const url = args[0] instanceof Request ? args[0].url : String(args[0]);
    if (!VIDEO_DESCRIPTION.test(url) || !response.ok) return response;
    const sent = await response.clone().json();
    if (!clean(sent)) return response;
    const { status, statusText, headers } = response;
    return Object.defineProperty(new Response(JSON.stringify(sent), { status, statusText, headers }), 'url', { value: response.url });
  } catch {
    return response;
  }
};

const asked = new WeakMap<XMLHttpRequest, { raw?: unknown; cleaned?: unknown }>();
const realOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: any[]) {
  if (VIDEO_DESCRIPTION.test(String(args[1]))) asked.set(this, {});
  else asked.delete(this);
  return (realOpen as any).apply(this, args);
};
for (const name of ['response', 'responseText'] as const) {
  const real = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, name)!;
  Object.defineProperty(XMLHttpRequest.prototype, name, {
    ...real,
    get(this: XMLHttpRequest) {
      const raw = real.get!.call(this);
      const kept = asked.get(this);
      if (!kept || this.readyState !== 4 || !raw) return raw;
      if (kept.raw === raw) return kept.cleaned;
      let cleaned = raw;
      try {
        if (typeof raw === 'string') {
          const sent = JSON.parse(raw);
          if (clean(sent)) cleaned = JSON.stringify(sent);
        } else if (this.responseType === 'json') clean(raw);
      } catch { /* not what was expected, so leave it */ }
      Object.assign(kept, { raw, cleaned });
      return cleaned;
    },
  });
}

/** The video, as last seen without an ad. */
let seen: { id?: string; time: number; live: boolean } | null = null;
/** Where a reloaded video must carry on. Until it does, what the player says about the time isn't to be trusted. */
let resuming: { id: string; time: number; until: number } | null = null;
setInterval(() => {
  const player = findPlayer();
  if (!player?.getVideoData || !player.getCurrentTime || AD_PLAYING_CLASSES.some(c => player.classList.contains(c))) return;
  const { video_id: id, isLive } = player.getVideoData();
  const time = player.getCurrentTime();
  if (resuming && id && id !== resuming.id) resuming = null;
  if (resuming) {
    if (Date.now() < resuming.until && time < resuming.time - 2) {
      if (time > 0 && player.getPlayerState?.() === PLAYING) player.seekTo?.(resuming.time, true);
      return;
    }
    resuming = null;
  }
  seen = { id, time, live: isLive === true };
}, 250);

/** Reads a link's start time: 90, 90s or 1m30s. */
function linkTime(t: string | null): number | undefined {
  const m = t?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : undefined;
}

document.addEventListener(RELOAD, e => {
  const player = findPlayer();
  const page = new URLSearchParams(location.search);
  const id = page.get('v');
  const known = seen?.id === id ? seen : null;
  if (!player?.loadVideoById || !reloadablePage() || !id || known?.live) return;
  const time = known && known.time > 1 ? known.time : linkTime(page.get('t')) ?? startsAt.get(id);
  reloaded = id;
  resuming = time ? { id, time, until: Date.now() + 15_000 } : null;
  player.loadVideoById(id, time);
  e.preventDefault(); // tells content.ts it was done
});
