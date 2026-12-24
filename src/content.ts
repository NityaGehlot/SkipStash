// Runs on youtube.com: finds the player and skips its ads.
import type { CapturedAd } from './types.ts';
import { PLAYER, RELOAD, SHORTS } from './youtube/selectors.ts';
import { createSkipper } from './youtube/skipper.ts';

let enabled = false; // until settings are read
let shorts = true;
let signedIn = false;
let saving = true;
let attached: { player: HTMLElement; skipper: ReturnType<typeof createSkipper> } | null = null;

chrome.storage.local.get(['enabled', 'shorts', 'signedIn', 'saving']).then(s => {
  enabled = s.enabled !== false;
  shorts = s.shorts !== false;
  signedIn = s.signedIn === true;
  saving = s.saving !== false;
  attached?.skipper.check();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.enabled) enabled = changes.enabled.newValue !== false;
  if (changes.shorts) shorts = changes.shorts.newValue !== false;
  if (changes.signedIn) signedIn = changes.signedIn.newValue === true;
  if (changes.saving) saving = changes.saving.newValue !== false;
  attached?.skipper.check();
});

function send(msg: object) {
  try {
    chrome.runtime.sendMessage(msg).catch(() => undefined);
  } catch {
    // The extension was updated while this tab was open; saving resumes after a reload.
  }
}

document.addEventListener(SHORTS, e => { if (enabled && shorts) e.preventDefault(); });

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
    skipper: createSkipper({ player, enabled: () => enabled, collect: () => signedIn && saving, onAd: (ad: CapturedAd) => send({ type: 'ad', ad }), onNotCollecting: () => send({ type: 'notCollecting' }), now: Date.now, restart }),
  };
}
attach();
setInterval(attach, 500);

// Lets the background worker tell which YouTube tabs SkipStash is working in.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => { if (msg === 'there?') reply(true); });
if (window === window.top) chrome.storage.local.get('oldTabs').then(s => { if (s.oldTabs) send({ type: 'started' }); });
