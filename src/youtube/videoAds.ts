/** Where YouTube lists the ads to show with a video. */
const AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];

type Description = { [key: string]: any };
const isObject = (x: unknown): x is Description => typeof x === 'object' && x !== null && !Array.isArray(x);

/** The descriptions of videos in what YouTube sent: by itself, inside something larger, or several in a list. */
function descriptions(sent: unknown): Description[] {
  if (Array.isArray(sent)) return sent.flatMap(descriptions);
  if (!isObject(sent)) return [];
  return isObject(sent.playerResponse) ? [sent, sent.playerResponse] : [sent];
}

/** What a description says about its video. */
export function about(sent: unknown): { id?: string; live: boolean; startsAt?: number } {
  const all = descriptions(sent);
  const details = all.find(d => isObject(d.videoDetails))?.videoDetails;
  const startsAt = all.map(d => d.playerConfig?.playbackStartConfig?.startSeconds).find(t => typeof t === 'number');
  return { id: details?.videoId, live: details?.isLive === true, startsAt };
}

export const hasAds = (sent: unknown) => descriptions(sent).some(d => AD_KEYS.some(k => k in d));

/** Takes the ads out, changing nothing else. */
export function removeAds(sent: unknown) {
  for (const d of descriptions(sent)) for (const k of AD_KEYS) delete d[k];
}
