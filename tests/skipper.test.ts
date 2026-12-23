import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createSkipper } from '../src/youtube/skipper.ts';
import type { CapturedAd } from '../src/types.ts';

const HEADLINE = (t: string) => `<div class="ytp-ad-avatar-lockup-card__headline">${t}</div>`;
const LINK = (t: string) => `<button class="ytp-visit-advertiser-link">${t.toLowerCase()}.com</button>`;
/** An ad with all its details on screen. */
const TITLE = (t: string) => HEADLINE(t) + LINK(t);
const SKIP = '<button class="ytp-skip-ad-button">Skip</button>';

function setup(over: { enabled?: () => boolean; collect?: () => boolean; restart?: () => boolean; onUnread?: (names: string[]) => void; readFor?: number } = {}) {
  const doc = new JSDOM('<div id="movie_player"><video></video><div id="overlay"></div></div>').window.document;
  const player = doc.querySelector<HTMLElement>('#movie_player')!;
  const overlay = doc.querySelector('#overlay')!;
  const video = doc.querySelector('video')!;
  const media = { duration: 600, currentTime: 42, currentSrc: 'main' };
  for (const k of ['duration', 'currentSrc'] as const) Object.defineProperty(video, k, { get: () => media[k] });
  Object.defineProperty(video, 'currentTime', { get: () => media.currentTime, set: v => (media.currentTime = v) });
  const ads: CapturedAd[] = [];
  let clock = 0;
  const skipper = createSkipper({ player, enabled: () => true, collect: () => true, onAd: a => ads.push(a), now: () => clock, readFor: 0, ...over });
  const startAd = (src: string, html = '', duration = 15) => {
    Object.assign(media, { currentSrc: src, duration, currentTime: 0 });
    overlay.innerHTML = html;
    player.classList.add('ad-showing');
  };
  const endAd = () => {
    Object.assign(media, { currentSrc: 'main', duration: 600, currentTime: 42 });
    player.classList.remove('ad-showing');
  };
  const tick = (n = 1) => { while (n--) { clock += 250; skipper.check(); } };
  return { video, media, ads, overlay, startAd, endAd, tick, skipper };
}
const run = (name: string, over: Parameters<typeof setup>[0], fn: (s: ReturnType<typeof setup>) => void) =>
  test(name, () => { const s = setup(over); try { fn(s); } finally { s.skipper.stop(); } });

run('leaves the real video alone', {}, s => {
  s.tick(10);
  assert.equal(s.media.currentTime, 42);
  assert.equal(s.video.muted, false);
});
run('mutes and jumps to the end of an ad with no skip button', {}, s => {
  s.startAd('ad1', TITLE('Acme'));
  s.tick(2);
  assert.equal(s.video.muted, true);
  assert.equal(s.media.currentTime, 15);
});
run('presses Skip when it is there, and jumps if that did nothing', {}, s => {
  s.startAd('ad1', TITLE('Acme') + '<button class="ytp-skip-ad-button">Skip</button>');
  let clicks = 0;
  s.overlay.querySelector('.ytp-skip-ad-button')!.addEventListener('click', () => clicks++);
  s.tick(2);
  assert.equal(clicks, 1);
  assert.equal(s.media.currentTime, 0);
  s.tick();
  assert.equal(s.media.currentTime, 15);
});
run('gives the sound back after the ad', {}, s => {
  s.startAd('ad1', TITLE('Acme')); s.tick(2); s.endAd(); s.tick();
  assert.equal(s.video.muted, false);
  assert.equal(s.media.currentTime, 42);
});
run('stays muted afterwards if the person had muted it', {}, s => {
  s.video.muted = true;
  s.startAd('ad1', TITLE('Acme')); s.tick(2); s.endAd(); s.tick();
  assert.equal(s.video.muted, true);
});
run('does nothing when switched off', { enabled: () => false }, s => {
  s.startAd('ad1', TITLE('Acme')); s.tick(10);
  assert.equal(s.media.currentTime, 0);
  assert.equal(s.video.muted, false);
  assert.equal(s.ads.length, 0);
});
test('switching off in the middle of an ad gives the sound back', () => {
  let on = true;
  const s = setup({ enabled: () => on });
  s.startAd('ad1', TITLE('Acme')); s.tick(1); on = false; s.tick(1);
  assert.equal(s.video.muted, false);
  s.skipper.stop();
});
run('waits when the ad has not loaded yet', {}, s => {
  s.startAd('ad1', TITLE('Acme'), NaN); s.tick(10);
  assert.equal(s.media.currentTime, 0);
});
run('reports one ad once, and two ads in a row as two', {}, s => {
  s.startAd('ad1', TITLE('Acme')); s.tick(8);
  s.startAd('ad2', TITLE('Bolt')); s.tick(8);
  assert.equal(s.media.currentTime, 15);
  assert.deepEqual(s.ads.map(a => a.title), ['Acme', 'Bolt']);
});
run('details left over from the previous ad are not saved again', {}, s => {
  s.startAd('ad1', TITLE('Acme')); s.tick(4);
  s.startAd('ad2', TITLE('Acme')); s.tick(2);
  s.overlay.innerHTML = TITLE('Bolt'); s.tick(4);
  assert.deepEqual(s.ads.map(a => a.title), ['Acme', 'Bolt']);
});
run('waits a moment for details to finish appearing', {}, s => {
  s.startAd('ad1'); s.tick(2);
  s.overlay.innerHTML = HEADLINE('Acme'); s.tick(2);
  s.overlay.innerHTML += LINK('Acme'); s.tick(3);
  assert.equal(s.ads.length, 1);
  assert.equal(s.ads[0].link, 'https://acme.com/');
});
run('an ad with no details is still skipped after about a second', {}, s => {
  s.startAd('ad1'); s.tick(6);
  assert.equal(s.media.currentTime, 15);
  assert.equal(s.ads.length, 0);
});
run('still skips when reading details breaks', {}, s => {
  s.startAd('ad1');
  s.overlay.querySelector = () => { throw new Error('boom'); };
  s.overlay.parentElement!.querySelector = ((q: string) => { if (q === 'video') return s.video; if (q.includes('skip')) return null; throw new Error('boom'); }) as any;
  s.tick(6);
  assert.equal(s.media.currentTime, 15);
});
run('collects nothing, and does not wait for details, when signed out', { collect: () => false }, s => {
  s.startAd('ad1', TITLE('Acme')); s.tick(2);
  assert.equal(s.media.currentTime, 15);
  assert.equal(s.ads.length, 0);
});
run('never jumps something as long as a real video without a skip button', {}, s => {
  s.startAd('main', '', 600); s.tick(20);
  assert.equal(s.media.currentTime, 0);
});

for (const collect of [true, false]) {
  const who = collect ? 'signed in' : 'signed out';
  run(`short video that starts just before YouTube says the ad is over is not jumped, ${who}`, { collect: () => collect }, s => {
    s.startAd('ad1', TITLE('Acme')); s.tick(6);
    Object.assign(s.media, { currentSrc: 'main', duration: 120, currentTime: 0 });
    s.tick(3);
    assert.equal(s.media.currentTime, 0);
    s.endAd(); s.media.duration = 120; s.media.currentTime = 1; s.tick(3);
    assert.equal(s.media.currentTime, 1);
    assert.equal(s.video.muted, false);
  });
  run(`video still loaded when a mid-roll ad is announced is not jumped, ${who}`, { collect: () => collect }, s => {
    s.media.duration = 120;
    s.tick(10); // watching for a while
    s.startAd('main', SKIP, 120); s.media.currentTime = 42;
    s.tick(20);
    assert.equal(s.media.currentTime, 42);
    s.startAd('ad1', TITLE('Acme')); s.tick(8);
    assert.equal(s.media.currentTime, 15);
  });
  run(`a hidden Skip button does not allow jumping a long video, ${who}`, { collect: () => collect }, s => {
    s.startAd('main', SKIP.replace('<button', '<button style="display:none"'), 600);
    let clicks = 0;
    s.overlay.querySelector('button')!.addEventListener('click', () => clicks++);
    s.tick(20);
    assert.equal(clicks, 0);
    assert.equal(s.media.currentTime, 0);
  });
}
run('an ad whose length loads late is saved once, with its link', {}, s => {
  s.startAd('ad1', HEADLINE('Acme'), NaN); s.tick(5);
  s.overlay.innerHTML += LINK('Acme'); s.media.duration = 15; s.tick(8);
  assert.equal(s.ads.length, 1);
  assert.equal(s.media.currentTime, 15);
});

run('keeps pressing Skip on an ad’s closing card until it goes away', {}, s => {
  s.startAd('ad1', TITLE('Acme')); s.tick(3);
  assert.equal(s.media.currentTime, 15, 'jumped to the end, where the closing card appears');
  s.overlay.innerHTML += SKIP;
  let clicks = 0;
  s.overlay.querySelector('.ytp-skip-ad-button')!.addEventListener('click', () => { if (++clicks === 4) s.endAd(); });
  s.tick(12);
  assert.equal(clicks, 4);
  assert.equal(s.video.muted, false);
  assert.equal(s.media.currentTime, 42);
});
run('finds a Skip button YouTube has renamed, but not other buttons', {}, s => {
  s.startAd('ad1', TITLE('Acme') + '<button class="a">Visit site</button><button class="b">Skipper hats</button><button class="new-name"><span>Skip</span></button>');
  const pressed: string[] = [];
  s.overlay.querySelectorAll('button').forEach(b => b.addEventListener('click', () => pressed.push(b.className)));
  s.tick(2);
  assert.deepEqual(pressed, ['new-name']);
});

test('restarts the video when an ad’s closing card stays up, only once in a while', () => {
  let restarts = 0;
  const s = setup({ restart: () => { restarts++; return true; } });
  s.startAd('ad1', TITLE('Acme')); s.tick(3);
  assert.equal(s.media.currentTime, 15);
  assert.equal(restarts, 0, 'gives the ad a moment to end by itself');
  s.tick(4);
  assert.equal(restarts, 1);
  s.endAd(); s.tick(4);
  s.startAd('ad2', TITLE('Bolt')); s.tick(30);
  assert.equal(restarts, 1, 'a second card right after is waited out');
  s.endAd(); s.tick(300);
  s.startAd('ad3', TITLE('Cove')); s.tick(10);
  assert.equal(restarts, 2, 'a later ad break gets its own try');
  s.skipper.stop();
});
test('does not restart when the next ad or the video follows by itself', () => {
  let restarts = 0;
  const s = setup({ restart: () => { restarts++; return true; } });
  for (const ad of ['ad1', 'ad2', 'ad3']) { s.startAd(ad, TITLE(ad)); s.tick(3); s.media.currentTime = 15; }
  s.endAd(); s.tick(20);
  assert.equal(restarts, 0);
  s.skipper.stop();
});
test('a short video restarted before YouTube says the ad is over is not jumped', () => {
  const s = setup({ restart: () => { Object.assign(s.media, { currentSrc: 'again', duration: 90, currentTime: 0 }); return true; } });
  s.startAd('ad1', TITLE('Acme')); s.tick(17);
  assert.equal(s.media.currentTime, 0);
  s.skipper.stop();
});

run('an ad whose details only appear on its closing card is still saved', {}, s => {
  s.startAd('ad1'); s.tick(6);
  assert.equal(s.media.currentTime, 15);
  s.overlay.innerHTML = TITLE('Marvel'); s.tick(2);
  assert.deepEqual(s.ads.map(a => a.title), ['Marvel']);
  s.tick(5);
  assert.equal(s.ads.length, 1);
});
test('an ad that could not be read is reported by class names only', () => {
  const missed: string[][] = [];
  const s = setup({ onUnread: names => missed.push(names) });
  s.startAd('ad1', '<div class="ytp-ad-new other"><b class="ytp-ad-name">Secret Co</b></div>'); s.tick(8);
  assert.equal(missed.length, 0, 'still trying');
  s.endAd(); s.tick();
  assert.deepEqual(missed, [['ytp-ad-name', 'ytp-ad-new']]);
  s.startAd('ad2', TITLE('Bolt')); s.tick(8); s.endAd(); s.tick();
  assert.equal(missed.length, 1);
  s.skipper.stop();
});

run('while saving, holds each ad long enough to read it, then skips', { readFor: 1500 }, s => {
  s.startAd('ad1', TITLE('Acme') + SKIP);
  let clicks = 0;
  s.overlay.querySelector('.ytp-skip-ad-button')!.addEventListener('click', () => clicks++);
  s.tick(5);
  assert.equal(s.ads.length, 1, 'saved as soon as it is read');
  assert.equal(clicks, 0);
  assert.equal(s.media.currentTime, 0);
  s.tick(4);
  assert.ok(clicks > 0);
  assert.equal(s.media.currentTime, 15);
});
run('with saving off, does not hold ads', { readFor: 1500, collect: () => false }, s => {
  s.startAd('ad1', TITLE('Acme')); s.tick(2);
  assert.equal(s.media.currentTime, 15);
});
