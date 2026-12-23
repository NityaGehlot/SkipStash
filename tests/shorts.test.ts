import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withoutAds } from '../src/youtube/shorts.ts';

const short = (videoId: string, extra = {}) => ({ command: { reelWatchEndpoint: { videoId, ...extra } } });
const AD = { adClientParams: { isAd: true } };

test('takes ads out of a batch of Shorts and leaves the rest as it was', () => {
  const batch = { entries: [short('a'), short('ad', AD), short('b')], continuationEndpoint: { token: 1 } };
  assert.deepEqual(withoutAds(batch), { entries: [short('a'), short('b')], continuationEndpoint: { token: 1 } });
  assert.equal(batch.entries.length, 3);
});
test('a batch without ads, or in a shape it does not know, comes back untouched', () => {
  for (const batch of [{ entries: [short('a'), {}, null] }, { entries: 'x' }, {}, null, 'text']) assert.equal(withoutAds(batch), batch);
});
