import type { Part } from '../sponsorTimes.ts';
import { AD_PLAYING_CLASSES, PLAYER, VIDEO } from './selectors.ts';

/** A video this much longer or shorter than when it was marked has been changed, or isn't loaded yet. */
const SAME_LENGTH = 2;
/** With no length to compare, wait this long after a new video is opened, as the previous one can still be playing. */
const NEW_VIDEO_WAIT = 3000;
const TRIES = 3;
const TRY_AGAIN = 10_000;
const NOTICE_FOR = 7000;

type Options = {
  page: Document;
  on: () => boolean;
  /** The video this page is for, if any. */
  videoId: () => string | null;
  look: (video: string) => Promise<Part[]>;
  now: () => number;
};
type Watching = { id: string; since: number; parts: Part[] | null; tries: number; triedAt: number; done: Set<Part> };

/** Jumps past the sponsored parts of videos, each one once, so going back to one plays it. */
export function createSponsorSkipper({ page, on, videoId, look, now }: Options) {
  let watching: Watching | null = null;
  let notice: { host: HTMLElement; timer: ReturnType<typeof setTimeout> } | null = null;
  let video: HTMLVideoElement | null = null;

  function closeNotice() {
    if (notice) clearTimeout(notice.timer);
    notice?.host.remove();
    notice = null;
  }

  function find(w: Watching) {
    if (w.parts || w.tries >= TRIES || (w.tries && now() - w.triedAt < TRY_AGAIN)) return;
    w.tries++;
    w.triedAt = now();
    look(w.id).then(parts => { w.parts = parts; }, () => undefined);
  }

  function check() {
    const id = on() ? videoId() : null;
    if (id !== (watching?.id ?? null)) {
      closeNotice();
      watching = id ? { id, since: now(), parts: null, tries: 0, triedAt: 0, done: new Set() } : null;
    }
    const player = page.querySelector<HTMLElement>(PLAYER);
    const current = player?.querySelector<HTMLVideoElement>(VIDEO) ?? null;
    if (current !== video) {
      video?.removeEventListener('timeupdate', check);
      video = current;
      video?.addEventListener('timeupdate', check);
    }
    const w = watching;
    if (!w) return;
    find(w);
    if (!w.parts || !player || !video || video.seeking || AD_PLAYING_CLASSES.some(c => player.classList.contains(c))) return;
    const { currentTime: time, duration } = video;
    if (!Number.isFinite(duration)) return;
    const part = w.parts.find(p => !w.done.has(p) && time >= p.start && time < p.end - 0.5);
    if (!part) return;
    if (part.length ? Math.abs(part.length - duration) > SAME_LENGTH : now() - w.since < NEW_VIDEO_WAIT) return;
    w.done.add(part);
    const to = Math.min(part.end, duration);
    video.currentTime = to;
    show(player, to - time, () => { if (watching === w && video) video.currentTime = time; });
  }

  function show(player: HTMLElement, seconds: number, undo: () => void) {
    closeNotice();
    const host = page.createElement('div');
    host.setAttribute('style', 'position:absolute;left:16px;bottom:76px;z-index:70');
    const root = host.attachShadow({ mode: 'open' }); // so YouTube's styles and ours never mix
    const style = page.createElement('style');
    style.textContent = `div { display: flex; align-items: center; gap: 14px; padding: 8px 8px 8px 16px; border-radius: 99px; background: #121613eb; color: #eef3ef; font: 500 14px/1.3 Roboto, Arial, sans-serif; white-space: nowrap; }
button { all: unset; cursor: pointer; padding: 6px 14px; border-radius: 99px; background: #4fc981; color: #0c1a11; font-weight: 700; } button:hover { background: #6bd897; } button:focus-visible { outline: 3px solid #ffc933; outline-offset: 2px; }`;
    const box = page.createElement('div');
    box.setAttribute('role', 'status');
    const s = Math.round(seconds);
    const text = page.createElement('span');
    text.textContent = `Skipped sponsor, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const button = page.createElement('button');
    button.textContent = 'Undo';
    button.onclick = () => { closeNotice(); undo(); };
    box.append(text, button);
    root.append(style, box);
    // Presses here must not also pause the video.
    for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup']) host.addEventListener(type, e => e.stopPropagation());
    player.append(host);
    notice = { host, timer: setTimeout(closeNotice, NOTICE_FOR) };
  }

  return {
    check,
    stop() { closeNotice(); video?.removeEventListener('timeupdate', check); video = null; watching = null; },
  };
}
