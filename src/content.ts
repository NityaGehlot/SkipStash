// Runs on youtube.com: finds the player and skips its ads.
import type { CapturedAd } from './types.ts';
import { CHECK_EVERY } from './update.ts';
import { PLAYER, RELOAD, REMOVE, REMOVE_UNSAVEABLE, SHORTS } from './youtube/selectors.ts';
import { createSkipper } from './youtube/skipper.ts';

/** What was on last time: 'skip' or 'save'. The first video can start before the settings are read, so YouTube's page keeps this. */
const MODE = 'skipstash-mode';
const lastTime = (() => { try { return localStorage.getItem(MODE); } catch { return null; } })();

// Until the settings are read:
let enabled = lastTime !== null;
let shorts = true;
let signedIn = lastTime === 'save';
let saving = true;
let attached: { player: HTMLElement; skipper: ReturnType<typeof createSkipper> } | null = null;

chrome.storage.local.get(['enabled', 'shorts', 'signedIn', 'saving']).then(s => {
  enabled = s.enabled !== false;
  shorts = s.shorts !== false;
  signedIn = s.signedIn === true;
  saving = s.saving !== false;
  remember();
  attached?.skipper.check();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.enabled) enabled = changes.enabled.newValue !== false;
  if (changes.shorts) shorts = changes.shorts.newValue !== false;
  if (changes.signedIn) signedIn = changes.signedIn.newValue === true;
  if (changes.saving) saving = changes.saving.newValue !== false;
  remember();
  attached?.skipper.check();
});

const collecting = () => signedIn && saving;
function remember() {
  try {
    if (enabled) localStorage.setItem(MODE, collecting() ? 'save' : 'skip');
    else localStorage.removeItem(MODE);
  } catch { /* storage is blocked, so the first ad may be skipped rather than removed */ }
}

function send(msg: object) {
  try {
    chrome.runtime.sendMessage(msg).catch(() => undefined);
  } catch {
    // The extension was updated while this tab was open; saving resumes after a reload.
  }
}

document.addEventListener(SHORTS, e => { if (enabled && shorts) e.preventDefault(); });

document.addEventListener(REMOVE, e => {
  if (!enabled || collecting()) return;
  e.preventDefault();
  notCollecting();
});
document.addEventListener(REMOVE_UNSAVEABLE, e => { if (enabled) e.preventDefault(); });
/** Has the background worker check that nothing should be saved, in case this tab is out of date. */
const notCollecting = () => send({ type: 'notCollecting' });

/** Asks reload.ts, in the page itself, to reload the video. It answers by cancelling the event. */
const restart = () => !document.dispatchEvent(new CustomEvent(RELOAD, { cancelable: true }));

// YouTube swaps pages without reloading, so keep checking that we hold the current player.
function attach() {
  const player = document.querySelector<HTMLElement>(PLAYER);
  if (player === (attached?.player ?? null)) {
    attached?.skipper.check(); // between ads, this is how it learns what the real video is
    return;
  }
  attached?.skipper.stop();
  attached = player && {
    player,
    skipper: createSkipper({ player, enabled: () => enabled, collect: collecting, onAd: (ad: CapturedAd) => send({ type: 'ad', ad }), onNotCollecting: notCollecting, now: Date.now, restart }),
  };
}
attach();
setInterval(attach, 500);

// Lets the background worker tell which YouTube tabs SkipStash is working in, and wakes it for its daily look for a newer version.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => { if (msg === 'there?') reply(true); });
if (window === window.top) chrome.storage.local.get(['oldTabs', 'updateCheckedAt']).then(s => { if (s.oldTabs || Date.now() - Number(s.updateCheckedAt ?? 0) > CHECK_EVERY) send({ type: 'started' }); });
