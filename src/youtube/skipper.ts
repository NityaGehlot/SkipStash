import type { CapturedAd } from '../types.ts';
import { readAd } from './readAd.ts';
import { AD_PLAYING_CLASSES, SKIP_BUTTON, SKIP_WORDS, VIDEO } from './selectors.ts';

const CHECK_EVERY = 250;
/** YouTube sometimes ignores a press, such as on an ad's closing card, so press again this often. */
const PRESS_EVERY = 500;
/** How long to wait for an ad's details to appear before skipping without them. */
const DETAILS_WAIT = 1000;
/** Anything longer is only jumped after its Skip button failed, in case it is really the video. */
const LONGEST_UNSKIPPABLE = 180;
/** What plays this long with no ad showing is the video itself, and is never skipped. */
const SURELY_VIDEO = 1500;
/** After the first ad, the next thing to load may be the video, so wait for YouTube to say so. */
const NEXT_WAIT = 1000;

type Options = {
  player: HTMLElement;
  enabled: () => boolean;
  /** Whether to read ad details (only when signed in). */
  collect: () => boolean;
  onAd: (ad: CapturedAd) => void;
  now: () => number;
};
type Media = { src: string; duration: number };
type Current = { media: Media; since: number; first: boolean; lastRead: string; read: boolean; clicked: boolean; pressedAt: number };

/** Same thing playing? A length that has not loaded yet matches any. */
const same = (a: Media | undefined, b: Media) =>
  a !== undefined && a.src === b.src && (a.duration === b.duration || Number.isNaN(a.duration) || Number.isNaN(b.duration));

function pressable(button: HTMLElement): boolean {
  if ((button as HTMLButtonElement).disabled) return false;
  if (typeof button.checkVisibility === 'function') return button.checkVisibility();
  return button.ownerDocument.defaultView!.getComputedStyle(button).display !== 'none';
}

function findSkip(player: HTMLElement): HTMLElement | undefined {
  const known = [...player.querySelectorAll<HTMLElement>(SKIP_BUTTON)].find(pressable);
  return known ?? [...player.querySelectorAll<HTMLElement>('button')].find(b => SKIP_WORDS.test(b.textContent?.trim() ?? '') && pressable(b));
}

export function createSkipper({ player, enabled, collect, onAd, now }: Options) {
  let sound: { video: HTMLVideoElement; wasMuted: boolean } | null = null;
  let current: Current | null = null;
  let reported = new Set<string>(); // during this ad break
  let idle: { media: Media; since: number } | null = null; // what plays while no ad is showing
  let theVideo: Media | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;

  const adPlaying = () => AD_PLAYING_CLASSES.some(c => player.classList.contains(c));

  function restoreSound() {
    if (sound) sound.video.muted = sound.wasMuted;
    sound = null;
  }

  function finish() {
    restoreSound();
    current = null;
    reported = new Set();
    clearInterval(timer);
    timer = undefined;
  }

  /** Reads the ad's details. Returns true once we have them, or have waited long enough. */
  function detailsDone(c: Current): boolean {
    if (c.read || !collect()) return true;
    let ad: CapturedAd | null = null;
    try {
      ad = readAd(player, now());
    } catch {
      // Reading must never get in the way of skipping.
    }
    const seen = ad ? JSON.stringify({ ...ad, seenAt: 0 }) : '';
    const identity = ad ? JSON.stringify(ad.title || ad.advertiser ? [ad.advertiser, ad.title] : ad.link) : '';
    const complete = ad?.link && (ad.title || ad.advertiser);
    const settled = complete && seen === c.lastRead && !reported.has(identity);
    c.lastRead = seen;
    if (!settled && now() - c.since < DETAILS_WAIT) return false;
    c.read = true;
    if (ad && !reported.has(identity)) {
      reported.add(identity);
      onAd(ad);
    }
    return true;
  }

  /** Remembers the video, so it can be told apart if YouTube announces an ad early or late. */
  function noteVideo(media: Media) {
    if (!same(idle?.media, media)) idle = { media, since: now() };
    else idle!.media = media;
    if (now() - idle!.since >= SURELY_VIDEO && !Number.isNaN(media.duration)) theVideo = media;
  }

  function check() {
    const video = player.querySelector<HTMLVideoElement>(VIDEO);
    const media = video && { src: video.currentSrc, duration: video.duration };
    if (!adPlaying()) {
      if (media) noteVideo(media);
      return finish();
    }
    if (!media || !enabled()) return finish();
    timer ??= setInterval(check, CHECK_EVERY);

    if (sound?.video !== video) {
      restoreSound();
      sound = { video, wasMuted: video.muted };
    }
    video.muted = true;

    if (same(theVideo, media)) return; // the ad has not loaded yet, or has already ended
    if (!current || !same(current.media, media)) {
      current = { media, since: now(), first: current === null, lastRead: '', read: false, clicked: false, pressedAt: -Infinity };
      detailsDone(current);
      return; // look twice before acting, in case the player is just switching back to the video
    }
    current.media = media;
    if (!detailsDone(current)) return;

    const button = findSkip(player);
    if (button && now() - current.pressedAt >= PRESS_EVERY) {
      const firstPress = !current.clicked;
      current.clicked = true;
      current.pressedAt = now();
      button.click();
      if (firstPress) return; // give it a moment to work before jumping
    }
    // The press may have ended the ad, and the video must never be jumped.
    if (!adPlaying() || !same(current.media, { src: video.currentSrc, duration: video.duration })) return;
    if (!current.first && now() - current.since < NEXT_WAIT) return;
    const { duration } = video;
    if (!Number.isFinite(duration) || duration <= 0) return;
    if (!current.clicked && duration > LONGEST_UNSKIPPABLE) return;
    if (video.currentTime < duration) video.currentTime = duration;
  }

  const Observer = player.ownerDocument.defaultView!.MutationObserver;
  const observer = new Observer(() => {
    if (adPlaying() !== (timer !== undefined)) check();
  });
  observer.observe(player, { attributes: true, attributeFilter: ['class'] });
  check();

  return {
    check,
    stop() {
      observer.disconnect();
      finish();
    },
  };
}
