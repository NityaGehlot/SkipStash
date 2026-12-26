// Opens a real browser with the test build of SkipStash loaded.
import { chromium, type BrowserContext, type Page, type Route } from 'playwright';
import { readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';

export const SITE = 'http://127.0.0.1:5050/SkipStash/';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };

export async function openBrowser({ route, dir = resolve('dist-test') }: { /** Where to load SkipStash from. */ dir?: string; /** Answers the daily look for a newer version. */ route?: (r: Route) => Promise<void> } = {}) {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--autoplay-policy=no-user-gesture-required',
      '--disable-features=LocalNetworkAccessChecks'],
  });
  context.setDefaultTimeout(8000);
  await context.route(`${SITE}**`, r => {
    const file = new URL(r.request().url()).pathname.replace('/SkipStash/', '') || 'index.html';
    return r.fulfill({ contentType: TYPES[extname(file)], body: readFileSync(resolve('site-test', file)) });
  });
  if (route) await context.route(`${SITE}version.json`, route);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const base = new URL('/', worker.url()).href;
  // Installing opens the welcome page.
  const welcome = context.pages().find(p => p.url().endsWith('welcome.html')) ?? (await context.waitForEvent('page', p => p.url().endsWith('welcome.html') || p.url() === 'about:blank'));
  await welcome.waitForURL('**/welcome.html');
  await welcome.getByText('YouTube ads will be skipped from now on').waitFor();
  await welcome.close();
  const open = async (name: string) => { const page = await context.newPage(); await page.goto(base + name); return page; };
  return { context, worker, base, open };
}

/** Restarts the extension, as updating does, and waits until it answers again. */
export async function restart(b: Awaited<ReturnType<typeof openBrowser>>) {
  // Without Developer mode, Chrome turns extensions loaded from a folder off when they restart.
  const settings = await b.context.newPage();
  await settings.goto('chrome://extensions');
  await settings.evaluate(() => (globalThis as any).chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  await settings.close();
  await b.worker.evaluate(() => { setTimeout(() => (globalThis as any).chrome.runtime.reload(), 50); });
  await new Promise(r => setTimeout(r, 700));
  for (let i = 0; i < 20; i++) {
    const page = await b.context.newPage();
    const up = await page.goto(`${b.base}popup.html`).then(() => true, () => false);
    await page.close();
    if (up) return;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('SkipStash did not come back');
}

/** Presses something that opens a new tab, and returns that tab. */
export async function newTab(context: BrowserContext, press: () => Promise<unknown>): Promise<Page> {
  const [page] = await Promise.all([context.waitForEvent('page'), press()]);
  await page.waitForLoadState();
  return page;
}

/** Creates an account the way a person would: from the popup, then in the tab it opens. */
export async function signUp(open: (n: string) => Promise<Page>, email = `u${Date.now()}${Math.random().toString(36).slice(2)}@example.com`) {
  const popup = await open('popup.html');
  const page = await newTab(popup.context(), () => popup.getByRole('link', { name: 'Create account' }).click());
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('secret123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Choose my interests' }).click();
  await page.getByRole('heading', { name: 'What are you into?' }).waitFor();
  await popup.reload();
  await popup.getByText(email).waitFor();
  return { popup, page, email };
}

/** Asks the background worker something, as one of our own pages would. */
export const ask = (page: Page, msg: object) => page.evaluate(m => (globalThis as any).chrome.runtime.sendMessage(m), msg) as Promise<any>;

export type FakeAd = { title: string; site: string; skippable?: boolean; /** Milliseconds until its Skip button shows. */ after?: number };

/**
 * An imitation of YouTube's player, using silent audio. As on YouTube, ads come from the description of the video that is
 * sent with the page and again with each reload, an ad that reaches its end holds up a closing card for 5 seconds, and
 * Skip buttons ignore presses made by scripts.
 */
export async function fakeYouTube(context: BrowserContext, ads: FakeAd[], { videoFirst = false, url = 'watch?v=SECRETVIDEO', inserted = 0, again = [{ title: 'Third Ad', site: 'third.example.com' }] as FakeAd[], /** What is said, as [second, words]. */ said = null as [number, string][] | null, description = '' } = {}) {
  const page = await context.newPage();
  const describe = (list: FakeAd[]) => JSON.stringify({ videoDetails: { videoId: 'SECRETVIDEO' }, ...(list.length && { adPlacements: list, adSlots: [1], playerAds: [1] }) });
  await page.route('https://www.youtube.com/**', r => r.request().url().includes('/api/timedtext')
    ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ events: (said ?? []).map(([at, words]) => ({ tStartMs: at * 1000, dDurationMs: 4000, segs: [{ utf8: words }] })) }) })
    : r.request().url().includes('/youtubei/v1/player')
    ? r.fulfill({ contentType: 'application/json', body: describe(again) })
    : r.fulfill({ contentType: 'text/html', body: `<!doctype html>
<div id="movie_player"><video></video><div id="overlay"></div></div>
<script>var ytInitialPlayerResponse = ${describe(ads)};</script>
<script>
const silence = s => { const n = 8000 * s, b = new DataView(new ArrayBuffer(44 + n)), t = (o, x) => [...x].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  t(0,'RIFF'); b.setUint32(4,36+n,true); t(8,'WAVEfmt '); b.setUint32(16,16,true); b.setUint16(20,1,true); b.setUint16(22,1,true);
  b.setUint32(24,8000,true); b.setUint32(28,8000,true); b.setUint16(32,1,true); b.setUint16(34,8,true); t(36,'data'); b.setUint32(40,n,true);
  for (let i = 44; i < 44 + n; i++) b.setUint8(i, 128); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); };
const player = document.querySelector('#movie_player'), video = document.querySelector('video'), overlay = document.querySelector('#overlay');
window.log = []; window.starts = [];
let queue = window.ytInitialPlayerResponse.adPlacements ?? [], playing = null, spot = 0, inserted = ${inserted};
const playVideo = () => { playing = null; player.classList.remove('ad-showing'); overlay.innerHTML = ''; video.src = silence(100); video.currentTime = spot; video.play(); window.log.push('video'); };
player.getVideoData = () => ({ video_id: 'SECRETVIDEO', isLive: false });
player.getCurrentTime = () => playing ? spot : video.currentTime;
player.getPlayerState = () => video.paused ? 2 : 1;
// Captions, like YouTube's: a choice made through 'track' is remembered, and each track is fetched when it is chosen.
const TRACKS = ${JSON.stringify(said ? [{ languageCode: 'de' }, { languageCode: 'en', kind: 'asr' }] : [])};
let captions = { loaded: false, track: null }; window.captionLog = [];
player.getPlayerResponse = () => ({ videoDetails: { videoId: 'SECRETVIDEO', shortDescription: ${JSON.stringify(description)} }, captions: { playerCaptionsTracklistRenderer: { captionTracks: TRACKS } } });
player.isSubtitlesOn = () => captions.loaded && !!captions.track;
player.loadModule = () => { setTimeout(() => { captions.loaded = true; }, 200); };
player.getOption = (m, name) => name === 'tracklist' ? (captions.loaded ? TRACKS : []) : captions.track ?? {};
player.setOption = (m, name, value) => {
  if (name === 'track') { captions.track = value.languageCode ? value : null; localStorage.setItem('yt-player-sticky-caption', String(!!captions.track)); }
  window.captionLog.push(captions.track?.languageCode ?? 'off');
  if (!captions.track) return;
  const box = document.querySelector('.ytp-caption-window-container') ?? player.appendChild(Object.assign(document.createElement('div'), { className: 'ytp-caption-window-container', textContent: 'caption' }));
  window.captionSeen ||= getComputedStyle(box).visibility === 'visible';
  const x = new XMLHttpRequest(); x.open('GET', '/api/timedtext?v=SECRETVIDEO&lang=' + captions.track.languageCode + '&fmt=json3'); x.send();
};
player.seekTo = t => { video.currentTime = t; };
player.loadVideoById = async (id, at) => {
  window.log.push('reloaded'); window.starts.push(at);
  playing = null; player.classList.remove('ad-showing'); overlay.innerHTML = ''; video.src = silence(100); // for a moment, it says 0:00
  const r = await (await fetch('/youtubei/v1/player?prettyPrint=false', { method: 'POST', body: '{}' })).json();
  await new Promise(go => setTimeout(go, 600));
  queue = r.adPlacements ?? (inserted-- > 0 ? [{ title: 'Inserted', site: 'inserted.example.com' }] : []);
  spot = at ?? 5; // without a spot, YouTube goes by its own, older, memory
  next();
};
function next() {
  playing = queue.shift() ?? null;
  if (!playing) return playVideo();
  player.classList.add('ad-showing');
  overlay.innerHTML = '<div class="ytp-ad-avatar-lockup-card__headline"></div><button class="ytp-visit-advertiser-link"></button>';
  overlay.children[0].textContent = playing.title; overlay.children[1].textContent = playing.site;
  if (playing.skippable) { const b = document.createElement('button'); b.className = 'ytp-skip-ad-button'; b.onclick = e => e.isTrusted && next(); const ad = playing; if (ad.after) { b.style.display = 'none'; setTimeout(() => { if (playing === ad) { b.style.display = ''; window.log.push('skip offered'); } }, ad.after); } overlay.append(b); }
  window.log.push('ad ' + playing.title); video.src = silence(30); video.play();
}
video.onended = () => { if (!playing) return; window.log.push('card'); const ad = playing; setTimeout(() => playing === ad && next(), 5000); };
${videoFirst ? 'spot = 20; playVideo(); setTimeout(() => { spot = video.currentTime; next(); }, 3000);' : 'next();'}
</script>` }));
  await page.goto('https://www.youtube.com/' + url);
  return page;
}
