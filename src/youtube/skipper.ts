import type { CapturedAd } from '../types.ts';
import { readAd } from './readAd.ts';
import { AD_PLAYING_CLASSES, SKIP_BUTTON, SKIP_WORDS, VIDEO } from './selectors.ts';

const CHECK_EVERY = 250;
/** YouTube sometimes ignores a press, such as on an ad's closing card, so press again this often. */
const PRESS_EVERY = 500;
/** How long to wait for an ad's details to appear before skipping without them. */
const DETAILS_WAIT = 1000;
/** While saving, an ad stays up at least this long, so there is time to read it. */
const READ_FOR = 1500;
/** Anything longer is only jumped after its Skip button failed, in case it is really the video. */
const LONGEST_UNSKIPPABLE = 180;
/** What plays this long with no ad showing is the video itself, and is never skipped. */
const SURELY_VIDEO = 1500;
/** After the first ad, the next thing to load may be the video, so wait for YouTube to say so. */
const NEXT_WAIT = 1000;
/** Restarting normally leaves no ads. If YouTube adds one anyway, restart again, but never endlessly. */
const RESTARTS = 3;
const RESTARTS_WITHIN = 60_000;
/** After a restart, how long to leave alone whatever plays, since it is probably the video. */
const RESTART_WAIT = 3000;

type Options = {
  player: HTMLElement;
  enabled: () => boolean;
  /** Whether to let an ad play, sound and all, until YouTube's Skip button appears. */
  wait?: () => boolean;
  /** Whether to read ad details (only when signed in). */
  collect: () => boolean;
  onAd: (ad: CapturedAd) => void;
  /** An ad came up while not collecting. */
  onNotCollecting?: () => void;
  readFor?: number;
  now: () => number;
  /** Restarts the video without its ads. Jumping to the end of an ad instead brings up a closing card. Returns false if it can't. */
  restart?: () => boolean;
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

export function createSkipper({ player, enabled, wait = () => false, collect, onAd, now, onNotCollecting, readFor = READ_FOR, restart = () => false }: Options) {
  let sound: { video: HTMLVideoElement; wasMuted: boolean } | null = null;
  let current: Current | null = null;
  let reported = new Set<string>(); // during this ad break
  let idle: { media: Media; since: number } | null = null; // what plays while no ad is showing
  let theVideo: Media | undefined;
  let restarts: number[] = []; // when
  let settling = false; // restarted, and YouTube has not yet said the ad is over
  let timer: ReturnType<typeof setInterval> | undefined;

  const adPlaying = () => AD_PLAYING_CLASSES.some(c => player.classList.contains(c));

  function restoreSound() {
    if (sound) sound.video.muted = sound.wasMuted;
    sound = null;
  }

  function finish() {
    restoreSound();
    current = null;
    settling = false;
    reported = new Set();
    clearInterval(timer);
    timer = undefined;
  }

  /** Reads the ad's details. Returns true once it is fine to skip the ad. */
  function detailsDone(c: Current): boolean {
    if (!collect()) return true;
    const found = c.read || read(c);
    return found && now() - c.since >= readFor;
  }

  /** Returns true once we have the details, or have waited long enough. */
  function read(c: Current): boolean {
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
    // With nothing found yet, skip anyway but keep looking: some ads only name themselves on their closing card.
    if (ad && !reported.has(identity)) {
      c.read = true;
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

  function tryRestart(): boolean {
    restarts = restarts.filter(t => now() - t < RESTARTS_WITHIN);
    if (restarts.length >= RESTARTS || !restart()) return false;
    restarts.push(now());
    settling = true;
    current = null;
    return true;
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

    if (wait()) restoreSound();
    else {
      if (sound?.video !== video) {
        restoreSound();
        sound = { video, wasMuted: video.muted };
      }
      video.muted = true;
    }

    if (settling && now() - restarts.at(-1)! < RESTART_WAIT) return;
    settling = false;

    if (same(theVideo, media)) return; // the ad has not loaded yet, or has already ended
    if (!current || !same(current.media, media)) {
      const first = current === null;
      current = { media, since: now(), first, lastRead: '', read: false, clicked: false, pressedAt: -Infinity };
      if (!collect()) onNotCollecting?.();
      detailsDone(current);
      return; // look twice before acting, in case the player is just switching back to the video
    }
    current.media = media;
    if (!detailsDone(current)) return;

    const button = findSkip(player);
    const loaded = Number.isFinite(media.duration) && media.duration > 0;
    if (wait()) {
      // Go straight to the ad's end. YouTube ignores presses made by programs, and takes note of them.
      if (button && loaded && (current.first || now() - current.since >= NEXT_WAIT) && video.currentTime < media.duration) video.currentTime = media.duration;
      return;
    }
    const surelyAd = (button || media.duration <= LONGEST_UNSKIPPABLE) && (current.first || now() - current.since >= NEXT_WAIT);
    if (loaded && surelyAd && tryRestart()) return;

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
