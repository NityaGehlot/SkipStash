// Runs inside YouTube's own page, where its player can be asked for a video's captions and description. Does nothing until content.ts asks.
// Many captions are only sent to YouTube's own player, so it loads them as usual, out of sight, and what it receives is read.
import { AD_PLAYING_CLASSES, CAPTION_TEXT, CAPTIONS, CAPTIONS_ANSWER, CAPTIONS_SHOWN, DESCRIPTION, DESCRIPTION_ANSWER, PLAYER } from './youtube/selectors.ts';

type Track = { languageCode?: string; kind?: string };
type Player = HTMLElement & {
  getVideoData?: () => { video_id?: string; isLive?: boolean };
  getPlayerResponse?: () => { videoDetails?: { videoId?: string; shortDescription?: string }; captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: Track[] } } };
  isSubtitlesOn?: () => boolean;
  loadModule?: (name: string) => void;
  getOption?: (module: string, name: string, how?: object) => unknown;
  setOption?: (module: string, name: string, value: unknown) => void;
};
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
const english = (t?: Track | null) => /^en\b/i.test(t?.languageCode ?? '');
/** Written captions before automatic ones. */
const best = (tracks: Track[]) => tracks.filter(english).sort((a, b) => Number(a.kind === 'asr') - Number(b.kind === 'asr'))[0];

/** Whether captions show, and in which language, as YouTube remembers it for the next video. */
const CHOICES = /^yt-player-(sticky-caption|caption-(sticky|language|persistence))/;
function keepChoices() {
  const read = () => Object.keys(localStorage).filter(k => CHOICES.test(k)).map(k => [k, localStorage.getItem(k)!] as const);
  const before = read();
  return () => {
    for (const [k] of read()) localStorage.removeItem(k);
    for (const [k, v] of before) localStorage.setItem(k, v);
  };
}

/** Listens, for a moment, to what the player receives. */
function overhear(video: string) {
  let heard!: (text: string) => void;
  const text = new Promise<string>(done => { heard = done; });
  const isIt = (address: string) => {
    const url = new URL(address, location.href);
    return url.pathname === CAPTION_TEXT && url.searchParams.get('v') === video && /^en\b/i.test(url.searchParams.get('lang') ?? '') && !url.searchParams.has('tlang');
  };
  const got = (body: string) => { if (body.startsWith('{')) heard(body); };
  const { open } = XMLHttpRequest.prototype, { fetch } = window;
  const ourOpen = function (this: XMLHttpRequest, ...args: any[]) {
    try {
      if (isIt(String(args[1]))) this.addEventListener('load', () => { if (['', 'text'].includes(this.responseType)) got(this.responseText); });
    } catch { /* not an address */ }
    return (open as any).apply(this, args);
  };
  const ourFetch = async function (this: unknown, ...args: Parameters<typeof fetch>) {
    const response = await fetch.apply(window, args);
    try {
      if (isIt(args[0] instanceof Request ? args[0].url : String(args[0]))) void response.clone().text().then(got, () => undefined);
    } catch { /* not an address */ }
    return response;
  };
  XMLHttpRequest.prototype.open = ourOpen as typeof open;
  window.fetch = ourFetch;
  return {
    text,
    stop() {
      if (XMLHttpRequest.prototype.open === ourOpen) XMLHttpRequest.prototype.open = open;
      if (window.fetch === ourFetch) window.fetch = fetch;
    },
  };
}

/** The video's captions, null if it has none to use, or undefined if it's too early to tell. */
async function read(video: string): Promise<string | null | undefined> {
  const player = document.querySelector<Player>(PLAYER);
  const data = player?.getVideoData?.();
  if (!player?.setOption || !player.getOption || data?.video_id !== video || AD_PLAYING_CLASSES.some(c => player.classList.contains(c))) return undefined;
  if (data.isLive || !best(player.getPlayerResponse?.().captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [])) return null;
  const on = player.isSubtitlesOn?.() === true;
  if (on && !english(player.getOption('captions', 'track') as Track)) return null; // being read in another language, so leave them be

  const restore = keepChoices();
  const hide = document.createElement('style');
  hide.textContent = `${CAPTIONS_SHOWN} { visibility: hidden !important; }`;
  const { text, stop } = overhear(video);
  let chosen = false;
  try {
    if (on) player.setOption('captions', 'reload', true);
    else {
      document.head.append(hide);
      player.loadModule?.('captions');
      let track: Track | undefined;
      for (let i = 0; i < 20 && !track; i++) {
        track = best((player.getOption('captions', 'tracklist', { includeAsr: true }) as Track[] | null) ?? []);
        if (!track) await wait(150);
      }
      if (!track) return undefined;
      chosen = true;
      player.setOption('captions', 'track', track);
    }
    return await Promise.race([text, wait(8000).then(() => undefined)]);
  } finally {
    stop();
    if (chosen) player.setOption('captions', 'track', {}); // off again
    restore();
    setTimeout(() => hide.remove(), 500);
  }
}

document.addEventListener(DESCRIPTION, e => {
  const details = document.querySelector<Player>(PLAYER)?.getPlayerResponse?.()?.videoDetails;
  if (details?.videoId === String((e as CustomEvent).detail)) document.dispatchEvent(new CustomEvent(DESCRIPTION_ANSWER, { detail: String(details.shortDescription ?? '') }));
});

let reading = false;
document.addEventListener(CAPTIONS, async e => {
  const video = String((e as CustomEvent).detail);
  const answer = (text?: string | null) => document.dispatchEvent(new CustomEvent(CAPTIONS_ANSWER, { detail: JSON.stringify({ video, text }) }));
  if (reading) return answer();
  reading = true;
  try { answer(await read(video)); } catch { answer(); } finally { reading = false; }
});
