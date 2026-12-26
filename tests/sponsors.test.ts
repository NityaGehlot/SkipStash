import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readParts, type Part } from '../src/sponsorTimes.ts';
import { createSponsorSkipper } from '../src/youtube/sponsors.ts';

const segment = (start: unknown, end: unknown, more = {}) => ({ segment: [start, end], category: 'sponsor', actionType: 'skip', videoDuration: 600, ...more });

test('only this video’s sponsored parts are used, in order, with touching ones joined', () => {
  const answer = [
    { videoID: 'other', segments: [segment(1, 50)] },
    { videoID: 'mine', segments: [segment(200, 230), segment(30, 60), segment(60.2, 90), segment(100, 120, { category: 'selfpromo' }), segment(130, 140, { actionType: 'mute' })] },
  ];
  assert.deepEqual(readParts(answer, 'mine'), [{ start: 30, end: 90, length: 600 }, { start: 200, end: 230, length: 600 }]);
});
test('unusable answers give nothing', () => {
  for (const bad of [null, {}, 'x', [null], [{ videoID: 'mine' }], [{ videoID: 'mine', segments: [null, segment('1', 9), segment(9, 1), segment(-5, 9), segment(1, 1.5), { category: 'sponsor' }] }]]) {
    assert.deepEqual(readParts(bad, 'mine'), []);
  }
});

function setup(parts: Part[], look?: () => Promise<Part[]>) {
  const page = new JSDOM('<div id="movie_player"><video></video></div>').window.document;
  const video = page.querySelector('video')!, player = page.querySelector('#movie_player')!;
  const media = { duration: 600, currentTime: 0, seeking: false };
  for (const k of ['duration', 'currentTime', 'seeking'] as const) Object.defineProperty(video, k, { get: () => media[k], set: v => ((media as any)[k] = v) });
  const s = { on: true, id: 'mine' as string | null, clock: 0, looks: 0 };
  const skipper = createSponsorSkipper({ page, on: () => s.on, videoId: () => s.id, look: () => { s.looks++; return look ? look() : Promise.resolve(parts); }, now: () => s.clock });
  const at = async (time: number, wait = 0) => { s.clock += wait; media.currentTime = time; skipper.check(); await Promise.resolve(); await Promise.resolve(); skipper.check(); return media.currentTime; };
  const notice = () => [...player.children].find(c => c.shadowRoot)?.shadowRoot;
  return { ...s, s, media, player, at, notice, skipper };
}
const PART = { start: 30, end: 75, length: 600 };

test('jumps past a sponsored part once, says so, and Undo goes back', async () => {
  const { at, notice, media, skipper } = setup([PART]);
  assert.equal(await at(10), 10);
  assert.equal(await at(30.1), 75);
  assert.equal(notice()!.querySelector('span')!.textContent, 'Skipped sponsor, 0:45');
  notice()!.querySelector('button')!.click();
  assert.equal(media.currentTime, 30.1);
  assert.equal(notice(), undefined);
  assert.equal(await at(40), 40, 'the person wants to watch it');
  skipper.stop();
});
test('leaves ads, changed videos, and everything while off alone', async () => {
  const t = setup([PART]);
  t.player.classList.add('ad-showing');
  assert.equal(await t.at(40), 40);
  t.player.classList.remove('ad-showing');
  t.media.duration = 500;
  assert.equal(await t.at(40), 40, 'the previous video, or one that was edited');
  t.media.duration = 600;
  t.s.on = false;
  assert.equal(await t.at(40), 40);
  t.s.on = true;
  assert.equal(await t.at(40), 75);
  t.skipper.stop();
});
test('nothing is looked up while off or away from a video', async () => {
  const t = setup([PART]);
  t.s.on = false; await t.at(40);
  t.s.on = true; t.s.id = null; await t.at(40);
  assert.equal(t.s.looks, 0);
  t.skipper.stop();
});
test('without a known length, a video just opened is given time to load', async () => {
  const t = setup([{ ...PART, length: 0 }]);
  assert.equal(await t.at(40), 40);
  assert.equal(await t.at(40, 3000), 75);
  t.skipper.stop();
});
test('a guess only offers to skip, and only for videos nobody has marked', async () => {
  const page = new JSDOM('<div id="movie_player"><video></video></div>').window.document;
  const video = page.querySelector('video')!, player = page.querySelector('#movie_player')!;
  const media = { duration: 600, currentTime: 0, seeking: false };
  for (const k of ['duration', 'currentTime', 'seeking'] as const) Object.defineProperty(video, k, { get: () => media[k], set: v => ((media as any)[k] = v) });
  let clock = 0, guesses = 0, marked: Part[] = [], guessing = true, id = 'a';
  const skipper = createSponsorSkipper({ page, on: () => true, videoId: () => id, look: async () => marked, guess: async () => { guesses++; return [{ start: 30, end: 75, length: 0, guess: true }]; }, guessing: () => guessing, now: () => clock });
  const at = async (time: number) => { clock += 4000; media.currentTime = time; for (let i = 0; i < 4; i++) { skipper.check(); await Promise.resolve(); await Promise.resolve(); } return media.currentTime; };
  const root = () => [...player.children].find(c => c.shadowRoot)?.shadowRoot;
  await at(10);
  assert.equal(await at(32), 32, 'nothing is skipped unasked');
  assert.equal(root()!.querySelector('span')!.textContent, 'This sounds like a sponsor');
  const skip = root()!.querySelector('button')!;
  assert.equal(skip.textContent, 'Skip 0:43');
  media.currentTime = 35;
  skip.click();
  assert.equal(media.currentTime, 75);
  assert.equal(root()!.querySelector('span')!.textContent, 'Skipped sponsor, 0:40');
  root()!.querySelector('button')!.click();
  assert.equal(media.currentTime, 35);
  id = 'b'; marked = [{ start: 200, end: 230, length: 600 }];
  await at(10); await at(32);
  assert.equal(guesses, 1);
  assert.equal(root(), undefined);
  id = 'c'; marked = []; guessing = false;
  await at(10); await at(32);
  assert.equal(guesses, 1);
  skipper.stop();
});
test('a failed lookup is tried again, but not endlessly', async () => {
  const t = setup([], () => Promise.reject(new Error('offline')));
  for (let i = 0; i < 20; i++) await t.at(40, 5000);
  assert.equal(t.s.looks, 3);
  t.skipper.stop();
});
