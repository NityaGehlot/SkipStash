// Runs on youtube.com: finds the player and skips its ads.
import type { CapturedAd } from './types.ts';
import { keepMode, lastMode } from './mode.ts';
import { CHECK_EVERY } from './update.ts';
import { AD_PLAYING_CLASSES, CAPTIONS, CAPTIONS_ANSWER, DESCRIPTION, DESCRIPTION_ANSWER, PLAYER, RELOAD, REMOVE, REMOVE_UNSAVEABLE, SHORTS, VIDEO } from './youtube/selectors.ts';
import { createSkipper } from './youtube/skipper.ts';
import { createSponsorSkipper } from './youtube/sponsors.ts';
import { findCompanies } from './youtube/company.ts';
import { guessParts, readCaptions, saidDuring, type Speech } from './youtube/guess.ts';
import { sponsorAd } from './sponsorAd.ts';
import type { Part } from './sponsorTimes.ts';

const lastTime = lastMode();

// Until the settings are read:
let enabled = lastTime.mode !== null && lastTime.mode !== 'off';
let shorts = lastTime.shorts;
/** Leave ads alone until YouTube's Skip button appears. */
let wait = lastTime.mode === 'wait';
let sponsors = false;
let guessing = false;
let savingSponsors = true;
let signedIn = lastTime.mode === 'save';
let saving = true;
let attached: { player: HTMLElement; skipper: ReturnType<typeof createSkipper> } | null = null;

const SETTINGS = ['enabled', 'shorts', 'wait', 'saving'];
/** What the settings come to on this page. Two that come to the same need no refresh. */
const effect = (s: Record<string, unknown>) =>
  [s.enabled === false ? 'off' : [s.wait === true, s.saving !== false], s.shorts !== false].join();
let loadedWith: string | undefined;

chrome.storage.local.get([...SETTINGS, 'sponsors', 'guessSponsors', 'saveSponsors', 'signedIn']).then(s => {
  loadedWith = effect(s);
  enabled = s.enabled !== false;
  shorts = s.shorts !== false;
  wait = s.wait === true;
  sponsors = s.sponsors === true;
  guessing = s.guessSponsors === true;
  savingSponsors = s.saveSponsors !== false;
  signedIn = s.signedIn === true;
  saving = s.saving !== false;
  remember();
  attached?.skipper.check();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.enabled) enabled = changes.enabled.newValue !== false;
  if (changes.shorts) shorts = changes.shorts.newValue !== false;
  if (changes.wait) wait = changes.wait.newValue === true;
  if (changes.sponsors) sponsors = changes.sponsors.newValue === true;
  if (changes.guessSponsors) guessing = changes.guessSponsors.newValue === true;
  if (changes.saveSponsors) savingSponsors = changes.saveSponsors.newValue !== false;
  if (changes.signedIn) signedIn = changes.signedIn.newValue === true;
  if (changes.saving) saving = changes.saving.newValue !== false;
  remember();
  attached?.skipper.check();
});

const collecting = () => signedIn && saving;
const remember = () => keepMode(!enabled ? 'off' : wait ? 'wait' : collecting() ? 'save' : 'skip', shorts);

function send(msg: object) {
  try {
    chrome.runtime.sendMessage(msg).catch(() => undefined);
  } catch {
    // The extension was updated while this tab was open; saving resumes after a reload.
  }
}

document.addEventListener(SHORTS, e => { if (shorts) e.preventDefault(); });

document.addEventListener(REMOVE, e => {
  if (!enabled || wait || collecting()) return;
  e.preventDefault();
  notCollecting();
});
document.addEventListener(REMOVE_UNSAVEABLE, e => { if (enabled && !wait) e.preventDefault(); });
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
    skipper: createSkipper({ player, enabled: () => enabled, wait: () => wait, collect: collecting, onAd: (ad: CapturedAd) => send({ type: 'ad', ad }), onNotCollecting: notCollecting, now: Date.now, restart }),
  };
}
attach();
setInterval(attach, 500);

/** Asks captions.ts, in the page itself, what is said in a video. Null if it has no captions to read. */
const askCaptions = (video: string) => new Promise<Speech | null>((done, fail) => {
  const finish = () => { document.removeEventListener(CAPTIONS_ANSWER, hear); clearTimeout(late); };
  const hear = (e: Event) => {
    try {
      const answer = JSON.parse((e as CustomEvent).detail) as { video: string; text?: string | null };
      if (answer.video !== video) return;
      finish();
      if (answer.text === undefined) throw new Error('Too early');
      done(answer.text ? readCaptions(answer.text) : null);
    } catch (problem) { finish(); fail(problem); }
  };
  const late = setTimeout(() => { finish(); fail(new Error('No answer')); }, 15_000);
  document.addEventListener(CAPTIONS_ANSWER, hear);
  document.dispatchEvent(new CustomEvent(CAPTIONS, { detail: video }));
});
let heard: { video: string; speech: Speech | null } | undefined; // the last video's
async function captionsOf(video: string) {
  if (heard?.video !== video) heard = { video, speech: await askCaptions(video) };
  return heard.speech;
}
function descriptionOf(video: string): string {
  let description = '';
  const hear = (e: Event) => { description = String((e as CustomEvent).detail); };
  document.addEventListener(DESCRIPTION_ANSWER, hear);
  document.dispatchEvent(new CustomEvent(DESCRIPTION, { detail: video })); // answered before this returns
  document.removeEventListener(DESCRIPTION_ANSWER, hear);
  return description;
}

/** Saves the company behind a skipped part to My Ads, if it can be told. Which video it was is never kept. */
async function saveSponsor(video: string, part: Part) {
  if (!signedIn || !savingSponsors) return;
  const description = descriptionOf(video);
  if (!description) return;
  let companies = findCompanies(description);
  if (companies.length !== 1 && guessing) { // unclear, but what is said may settle it
    const speech = await captionsOf(video).catch(() => null);
    if (speech) companies = findCompanies(description, saidDuring(speech, part));
  }
  const [company] = companies;
  if (company) send({ type: 'ad', ad: sponsorAd(company.advertiser, company.link, Date.now()) });
}

const sponsorSkipper = createSponsorSkipper({
  page: document,
  on: () => sponsors || guessing,
  looking: () => sponsors,
  videoId: () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null),
  look: async video => {
    const answer = await chrome.runtime.sendMessage({ type: 'sponsors', video }) as { parts?: Part[] } | undefined;
    if (!answer?.parts) throw new Error('No answer');
    return answer.parts;
  },
  guess: async video => {
    const speech = await captionsOf(video);
    return speech ? guessParts(speech) : [];
  },
  guessing: () => guessing,
  onSkip: (video, part) => void saveSponsor(video, part),
  now: Date.now,
});
setInterval(sponsorSkipper.check, 500);

// Lets the background worker tell which YouTube tabs SkipStash is working in, and wakes it for its daily look for a newer version.
// Settings pages ask whether this tab still follows older settings, and refresh it if the person says so.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg === 'there?') reply(true);
  if (msg === 'refresh') refresh();
  if (msg !== 'changed?') return;
  chrome.storage.local.get(SETTINGS).then(s => reply(loadedWith !== undefined && loadedWith !== effect(s)));
  return true;
});
/** Reloads the page, with its video picking up where it was. */
function refresh() {
  const player = document.querySelector(PLAYER);
  const video = player?.querySelector<HTMLVideoElement>(VIDEO);
  const inAd = AD_PLAYING_CLASSES.some(c => player?.classList.contains(c));
  if (location.pathname !== '/watch' || !video || inAd || !Number.isFinite(video.duration) || video.ended || video.currentTime < 5) return location.reload();
  const url = new URL(location.href);
  url.searchParams.set('t', `${Math.floor(video.currentTime)}s`);
  url.hash = ''; // with one, only the hash might change and nothing would load
  if (url.href === location.href) location.reload();
  else location.replace(url);
}
if (window === window.top) chrome.storage.local.get(['oldTabs', 'updateCheckedAt']).then(s => { if (s.oldTabs || Date.now() - Number(s.updateCheckedAt ?? 0) > CHECK_EVERY) send({ type: 'started' }); });
