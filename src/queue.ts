// Ads wait here until they are safely saved, so being offline loses nothing.
import type { CapturedAd } from './types.ts';

const KEY = 'queue';
const LIMIT = 100;

type Item = { key: string; uid: string; ad: CapturedAd };
type Storage = { get(key: string): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void> };

export function createQueue(storage: Storage) {
  let last: Promise<unknown> = Promise.resolve();
  /** One change at a time, so two can't overwrite each other. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = last.then(work);
    last = result.catch(() => undefined);
    return result;
  }
  const load = async () => ((await storage.get(KEY))[KEY] as Item[] | undefined) ?? [];
  const write = (items: Item[]) => storage.set({ [KEY]: items });

  return {
    enqueue: (uid: string, ad: CapturedAd) =>
      inTurn(async () => write([...(await load()), { key: crypto.randomUUID(), uid, ad }].slice(-LIMIT))),

    clear: (uid: string) => inTurn(async () => write((await load()).filter(i => i.uid !== uid))),

    /** Sends this account's waiting ads. Whatever fails stays for next time. */
    drain: (uid: string, save: (ad: CapturedAd) => Promise<unknown>) =>
      inTurn(async () => {
        for (const item of (await load()).filter(i => i.uid === uid)) {
          try {
            await save(item.ad);
          } catch (e) {
            if ((e as { code?: string })?.code === 'permission-denied') continue;
            return; // most likely offline
          }
          await write((await load()).filter(i => i.key !== item.key));
        }
      }),
  };
}
