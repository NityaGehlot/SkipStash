import type { CapturedAd } from '../types.ts';
import { readAd } from './readAd.ts';
import { AD_PLAYING_CLASSES, SKIP_BUTTON, VIDEO } from './selectors.ts';

const CHECK_EVERY = 250;
/** How long to wait for an ad's details to appear before skipping without them. */
const DETAILS_WAIT = 1000;
/** Anything longer is only jumped after its Skip button failed, in case it is really the video. */
const LONGEST_UNSKIPPABLE = 180;

type Options = {
  player: HTMLElement;
  enabled: () => boolean;
  /** Whether to read ad details (only when signed in). */
  collect: () => boolean;
  onAd: (ad: CapturedAd) => void;
  now: () => number;
};
type Current = { key: string; since: number; lastRead: string; read: boolean; clicked: boolean };

export function createSkipper({ player, enabled, collect, onAd, now }: Options) {
  let sound: { video: HTMLVideoElement; wasMuted: boolean } | null = null;
  let current: Current | null = null;
  let reported = new Set<string>(); // during this ad break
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
    const settled = seen !== '' && seen === c.lastRead && !reported.has(seen);
    c.lastRead = seen;
    if (!settled && now() - c.since < DETAILS_WAIT) return false;
    c.read = true;
    if (ad && !reported.has(seen)) {
      reported.add(seen);
      onAd(ad);
    }
    return true;
  }

  function check() {
    const video = player.querySelector<HTMLVideoElement>(VIDEO);
    if (!video || !enabled() || !adPlaying()) return finish();
    timer ??= setInterval(check, CHECK_EVERY);

    if (sound?.video !== video) {
      restoreSound();
      sound = { video, wasMuted: video.muted };
    }
    video.muted = true;

    const key = `${video.currentSrc}|${video.duration}`;
    if (current?.key !== key) {
      current = { key, since: now(), lastRead: '', read: false, clicked: false };
      detailsDone(current);
      return; // look twice before acting, in case the player is just switching back to the video
    }
    if (!detailsDone(current)) return;

    const button = player.querySelector<HTMLElement>(SKIP_BUTTON);
    if (button && !current.clicked) {
      current.clicked = true;
      button.click();
      return;
    }
    const { duration } = video;
    if (!Number.isFinite(duration) || duration <= 0) return;
    if (!current.clicked && duration > LONGEST_UNSKIPPABLE) return;
    if (video.currentTime < duration) video.currentTime = duration;
  }

  const Observer = player.ownerDocument.defaultView!.MutationObserver;
  const observer = new Observer(() => {
    if (adPlaying() !== (current !== null)) check();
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
