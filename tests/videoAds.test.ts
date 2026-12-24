import { test } from 'node:test';
import assert from 'node:assert/strict';
import { about, hasAds, removeAds } from '../src/youtube/videoAds.ts';

const video = () => ({ videoDetails: { videoId: 'v', isLive: false }, playerConfig: { playbackStartConfig: { startSeconds: 40 } }, streamingData: { x: 1 } });
const ads = () => ({ adPlacements: [1], adSlots: [2], playerAds: [3], adBreakHeartbeatParams: 'z' });

test('takes ads out wherever YouTube puts them, and nothing else', () => {
  const shapes: ((v: object) => unknown)[] = [v => v, v => ({ playerResponse: v, other: 1 }), v => [{ playerResponse: v }, { response: { a: 1 } }]];
  for (const shape of shapes) {
    const sent = shape({ ...video(), ...ads() });
    assert.equal(hasAds(sent), true);
    removeAds(sent);
    assert.deepEqual(sent, shape(video()));
    assert.equal(hasAds(sent), false);
    assert.deepEqual(about(sent), { id: 'v', live: false, startsAt: 40 });
  }
});
test('copes with anything unfamiliar', () => {
  for (const odd of [null, undefined, 'text', 5, [], [null], {}, { playerResponse: '{}' }]) {
    removeAds(odd);
    assert.equal(hasAds(odd), false);
    assert.equal(about(odd).id, undefined);
  }
});
