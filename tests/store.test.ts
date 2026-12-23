import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adId, cleanPrefs, friendlyError, mergeAd } from '../src/store.ts';

test('the same ad gets the same id whatever the case, link query or time', async () => {
  const a = await adId({ advertiser: 'Acme', title: 'Shoes', link: 'https://acme.com/a?x=1', seenAt: 1 });
  const b = await adId({ advertiser: 'ACME', title: 'shoes', link: 'https://acme.com/a?x=2', seenAt: 9 });
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, await adId({ advertiser: 'Acme', title: 'Hats', link: 'https://acme.com/a', seenAt: 1 }));
});
test('seeing an ad again counts it, and keeps first seen and favorite', () => {
  const first = mergeAd(null, { title: 'Shoes', seenAt: 10 }, 'x');
  assert.deepEqual(first, { id: 'x', title: 'Shoes', firstSeen: 10, lastSeen: 10, timesSeen: 1, favorite: false });
  const again = mergeAd({ ...first, favorite: true }, { title: 'Shoes', image: 'https://a.com/i.png', seenAt: 20 }, 'x');
  assert.deepEqual(again, { id: 'x', title: 'Shoes', image: 'https://a.com/i.png', firstSeen: 10, lastSeen: 20, timesSeen: 2, favorite: true });
});
test('an older sighting sent late does not move last seen backwards', () => {
  const m = mergeAd(mergeAd(null, { title: 'S', seenAt: 50 }, 'x'), { title: 'S', seenAt: 20 }, 'x');
  assert.equal(m.firstSeen, 20);
  assert.equal(m.lastSeen, 50);
});
test('preferences are tidied: unknown topics, blanks and repeats go', () => {
  assert.deepEqual(cleanPrefs({ topics: ['tech', 'nope'], keywords: [' lego ', 'LEGO', ''], blocked: 'x' }), { topics: ['tech'], keywords: ['lego'], blocked: [], saving: true });
  assert.deepEqual(cleanPrefs(undefined), { topics: [], keywords: [], blocked: [], saving: true });
  assert.equal(cleanPrefs({ saving: false }).saving, false);
});
test('errors read like plain English', () => {
  assert.equal(friendlyError({ code: 'auth/invalid-credential' }), 'That email and password don’t match an account. If you signed up with Google, use that button instead.');
  assert.equal(friendlyError({ code: 'auth/email-already-in-use' }), 'That email already has an account. Sign in instead, or continue with Google.');
  assert.match(friendlyError(new Error('???')), /Something went wrong/);
});
test('the same ad with and without its link is one entry', async () => {
  assert.equal(await adId({ title: 'Shoes', seenAt: 1 }), await adId({ title: 'Shoes', link: 'https://acme.com/', seenAt: 1 }));
  assert.notEqual(await adId({ link: 'https://a.com/', seenAt: 1 }), await adId({ link: 'https://b.com/', seenAt: 1 }));
});
