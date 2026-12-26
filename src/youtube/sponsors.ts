import type { Part } from '../sponsorTimes.ts';
import { AD_PLAYING_CLASSES, PLAYER, VIDEO } from './selectors.ts';

/** A video this much longer or shorter than when it was marked has been changed, or isn't loaded yet. */
const SAME_LENGTH = 2;
/** With no length to compare, wait this long after a new video is opened, as the previous one can still be playing. */
const NEW_VIDEO_WAIT = 3000;
const TRIES = 3;
const TRY_AGAIN = 10_000;
const NOTICE_FOR = 7000;
/** A question stays longer, so there is time to decide. */
const QUESTION_FOR = 15_000;

type Options = {
  page: Document;
  on: () => boolean;
  /** The video this page is for, if any. */
  videoId: () => string | null;
  look: (video: string) => Promise<Part[]>;
  /** Whether to look up parts that viewers have marked. */
  looking?: () => boolean;
  /** Works out parts from captions, for videos nobody has marked. Fails if it's too early to tell. */
  guess?: (video: string) => Promise<Part[]>;
  guessing?: () => boolean;
  onSkip?: (video: string, part: Part) => void;
  now: () => number;
};
/** 75 as 1:15. */
function length(seconds: number) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

type Search = { parts: Part[] | null; tries: number; triedAt: number };
type Watching = { id: string; since: number; marked: Search; guessed: Search; done: Set<Part> };
const search = (): Search => ({ parts: null, tries: 0, triedAt: 0 });

/** Jumps past the sponsored parts of videos, or offers to, each one once, so going back to one plays it. */
export function createSponsorSkipper({ page, on, videoId, look, looking = () => true, guess, guessing = () => true, onSkip, now }: Options) {
  let watching: Watching | null = null;
  let notice: { host: HTMLElement; timer: ReturnType<typeof setTimeout> } | null = null;
  let video: HTMLVideoElement | null = null;

  function closeNotice() {
    if (notice) clearTimeout(notice.timer);
    notice?.host.remove();
    notice = null;
  }

  function find(s: Search, how: () => Promise<Part[]>) {
    if (s.parts || s.tries >= TRIES || (s.tries && now() - s.triedAt < TRY_AGAIN)) return;
    s.tries++;
    s.triedAt = now();
    how().then(parts => { s.parts = parts; }, () => undefined);
  }

  function check() {
    const id = on() ? videoId() : null;
    if (id !== (watching?.id ?? null)) {
      closeNotice();
      watching = id ? { id, since: now(), marked: search(), guessed: search(), done: new Set() } : null;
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
    if (looking()) find(w.marked, () => look(w.id));
    const marked = looking() ? w.marked.parts : [];
    if (!marked || !player || !video || video.seeking || AD_PLAYING_CLASSES.some(c => player.classList.contains(c))) return;
    const { currentTime: time, duration } = video;
    if (!Number.isFinite(duration)) return;
    if (guess && guessing() && !marked.length && time > 0) find(w.guessed, () => guess(w.id));
    const part = [...marked, ...(guessing() && w.guessed.parts || [])].find(p => !w.done.has(p) && time >= p.start && time < p.end - 0.5);
    if (!part) return;
    if (part.length ? Math.abs(part.length - duration) > SAME_LENGTH : now() - w.since < NEW_VIDEO_WAIT) return;
    w.done.add(part);
    const jump = () => {
      if (watching !== w || !video) return;
      const from = video.currentTime, to = Math.min(part.end, duration);
      if (from >= to || from < part.start - 1) return; // they have moved elsewhere
      video.currentTime = to;
      onSkip?.(w.id, part);
      show(player, `Skipped sponsor, ${length(to - from)}`, 'Undo', () => { if (watching === w && video) video.currentTime = from; }, NOTICE_FOR);
    };
    if (!part.guess) jump();
    else if (part.end - time > 5) show(player, 'This sounds like a sponsor', `Skip ${length(part.end - time)}`, jump, Math.min(QUESTION_FOR, (part.end - time) * 1000));
  }

  function show(player: HTMLElement, says: string, label: string, press: () => void, time: number) {
    closeNotice();
    const host = page.createElement('div');
    host.setAttribute('style', 'position:absolute;left:16px;bottom:76px;z-index:70');
    const root = host.attachShadow({ mode: 'open' }); // so YouTube's styles and ours never mix
    const style = page.createElement('style');
    style.textContent = `div { display: flex; align-items: center; gap: 14px; padding: 8px 8px 8px 16px; border-radius: 99px; background: #121613eb; color: #eef3ef; font: 500 14px/1.3 Roboto, Arial, sans-serif; white-space: nowrap; }
button { all: unset; cursor: pointer; padding: 6px 14px; border-radius: 99px; background: #4fc981; color: #0c1a11; font-weight: 700; } button:hover { background: #6bd897; } button:focus-visible { outline: 3px solid #ffc933; outline-offset: 2px; }
.close, .close:hover { background: none; color: inherit; font-size: 20px; line-height: 1; padding: 4px 8px; margin-left: -10px; } .close:hover { color: #fff; }`;
    const box = page.createElement('div');
    box.setAttribute('role', 'status');
    const text = page.createElement('span');
    text.textContent = says;
    const button = page.createElement('button');
    button.textContent = label;
    button.onclick = () => { closeNotice(); press(); };
    const close = page.createElement('button');
    close.className = 'close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Dismiss');
    close.onclick = closeNotice;
    box.append(text, button, close);
    root.append(style, box);
    // Presses here must not also pause the video.
    for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup']) host.addEventListener(type, e => e.stopPropagation());
    player.append(host);
    notice = { host, timer: setTimeout(closeNotice, time) };
  }

  return {
    check,
    stop() { closeNotice(); video?.removeEventListener('timeupdate', check); video = null; watching = null; },
  };
}
