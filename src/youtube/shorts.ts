/** A batch of Shorts as YouTube describes them, minus the ones it marks as ads. Anything unfamiliar comes back as it was. */
export function withoutAds<T>(batch: T): T {
  const entries = (batch as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(entries)) return batch;
  const kept = entries.filter(e => e?.command?.reelWatchEndpoint?.adClientParams?.isAd !== true);
  return kept.length === entries.length ? batch : { ...batch, entries: kept };
}
