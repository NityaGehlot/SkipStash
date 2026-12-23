// Ads wait here until they are safely saved, so being offline loses nothing.
import type { CapturedAd } from './types.ts';

const KEY = 'queue';
const LIMIT = 100;
/** How often to try an ad that Firebase keeps refusing. Being offline doesn't count. */
const MAX_TRIES = 20;
const REFUSED = new Set(['permission-denied', 'invalid-argument', 'failed-precondition', 'out-of-range', 'not-found']);

type Item = { key: string; uid: string; ad: CapturedAd; tries?: number };
type Storage = { get(key: string): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void> };

/** Runs jobs one after another. */
export function line() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const result = last.then(job);
    last = result.catch(() => undefined);
    return result;
  };
}

export function createQueue(storage: Storage) {
  // Separate lines, so a slow save never delays storing a new ad.
  const storing = line();
  const sending = line();
  const load = async () => ((await storage.get(KEY))[KEY] as Item[] | undefined) ?? [];
  const change = (edit: (items: Item[]) => Item[]) => storing(async () => storage.set({ [KEY]: edit(await load()) }));

  return {
    enqueue: (uid: string, ad: CapturedAd) => change(items => [...items, { key: crypto.randomUUID(), uid, ad }].slice(-LIMIT)),

    clear: (uid: string) => change(items => items.filter(i => i.uid !== uid)),

    count: async (uid: string) => (await storing(load)).filter(i => i.uid === uid).length,

    /** Sends this account's waiting ads. Whatever fails stays for next time. */
    drain: (uid: string, save: (ad: CapturedAd) => Promise<unknown>) =>
      sending(async () => {
        for (const item of (await storing(load)).filter(i => i.uid === uid)) {
          let done = true;
          try {
            await save(item.ad);
          } catch (e) {
            if (!REFUSED.has((e as { code?: string })?.code ?? '')) return; // most likely offline
            done = (item.tries ?? 0) + 1 >= MAX_TRIES;
          }
          await change(items => items.flatMap(i => (i.key !== item.key ? [i] : done ? [] : [{ ...i, tries: (i.tries ?? 0) + 1 }])));
        }
      }),
  };
}
