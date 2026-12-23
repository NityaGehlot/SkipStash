import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readAd } from '../src/youtube/readAd.ts';

const player = (html: string) =>
  new JSDOM(`<div id="movie_player" class="ad-showing">${html}</div>`, { url: 'https://www.youtube.com/watch?v=SECRET' })
    .window.document.querySelector('#movie_player')!;

test('reads every detail that is on screen', () => {
  const ad = readAd(player(`
    <span class="ytp-ad-avatar-lockup-card__advertiser-name">Acme</span>
    <img class="ytp-ad-avatar__image" src="https://yt3.ggpht.com/acme.png">
    <div class="ytp-ad-avatar-lockup-card__headline"> Acme  Running Shoes </div>
    <button class="ytp-visit-advertiser-link">acme.com</button>`), 5);
  assert.deepEqual(ad, {
    advertiser: 'Acme', title: 'Acme Running Shoes', image: 'https://yt3.ggpht.com/acme.png', link: 'https://acme.com/', seenAt: 5,
  });
});
test('leaves out details that are not there', () => {
  assert.deepEqual(readAd(player('<span class="ytp-ad-avatar-lockup-card__advertiser-name">Acme</span>'), 5), { advertiser: 'Acme', seenAt: 5 });
});
test('nothing readable, or only a picture, is no ad', () => {
  assert.equal(readAd(player(''), 5), null);
  assert.equal(readAd(player('<img class="ytp-ad-avatar__image" src="https://a.com/x.png">'), 5), null);
});
test('refuses pictures that are not https', () => {
  assert.deepEqual(readAd(player('<div class="ytp-ad-avatar-lockup-card__headline">Hi</div><img class="ytp-ad-avatar__image" src="data:image/png;base64,AA">'), 5), { title: 'Hi', seenAt: 5 });
});
test('button wording is not mistaken for a link, and an anchor address is used', () => {
  assert.deepEqual(
    readAd(player('<a class="ytp-visit-advertiser-link" href="https://www.googleadservices.com/pagead/aclk?adurl=https%3A%2F%2Facme.com%2Fa">Learn more</a>'), 5),
    { link: 'https://acme.com/a', seenAt: 5 });
});
test('cutting a long title never leaves half an emoji', () => {
  const title = readAd(player(`<div class="ytp-ad-avatar-lockup-card__headline">${'x'.repeat(199)}😀😀</div>`), 5)!.title!;
  assert.equal(title, 'x'.repeat(199));
});
test('reads the full-screen closing card', () => {
  const c = 'ytp-video-interstitial-buttoned-centered-layout__content__lockup__';
  const ad = readAd(player(`<div class="ytp-video-interstitial-buttoned-centered-layout"><div class="${c}avatar-container"><img src="https://yt3.ggpht.com/m.png"></div>
    <div class="${c}headline-container"><span>First Month of Ultimate: $3</span></div>
    <div class="${c}details-line-container"><div><span>4.5</span><span>marvelcomicsapp.com</span></div></div>
    <button>Visit site</button></div>`), 5);
  assert.deepEqual(ad, { title: 'First Month of Ultimate: $3', image: 'https://yt3.ggpht.com/m.png', link: 'https://marvelcomicsapp.com/', seenAt: 5 });
});
test('never reads the title of the video being watched', () => {
  assert.equal(readAd(player('<div class="ytp-title"><a class="ytp-title-link" href="https://www.youtube.com/watch?v=SECRET">example.com</a></div>'), 5), null);
});
