// Talks to the SkipStash extension through src/bridge.ts.
import type { Update } from '../src/update.ts';

let next = 0;

/** Asks the extension; null means there was no answer in time. */
function send(msg: object, wait: number): Promise<any> {
  return new Promise(resolve => {
    const id = `page-${++next}`;
    const finish = (reply: unknown) => {
      clearTimeout(timer);
      window.removeEventListener('message', listen);
      resolve(reply);
    };
    const listen = (e: MessageEvent) => {
      if (e.source === window && e.origin === location.origin && e.data?.to === 'page' && e.data.id === id) finish(e.data.reply);
    };
    const timer = setTimeout(() => finish(null), wait);
    window.addEventListener('message', listen);
    window.postMessage({ skipstash: true, to: 'extension', id, msg }, location.origin);
  });
}

/** Whether someone is signed in, or null when the extension isn't there. */
export async function findExtension(): Promise<{ signedIn: boolean } | null> {
  for (let i = 0; i < 3; i++) {
    const reply = await send({ type: 'hello' }, 700);
    if (reply?.ok) return reply;
  }
  return null;
}

/** A newer version than the one installed, if there is one. Versions before 0.13.3 can't say. */
export async function findUpdate(): Promise<Update | null> {
  return (await send({ type: 'update' }, 10_000))?.update ?? null;
}

export async function tell(msg: object): Promise<void> {
  const reply = await send(msg, 30_000);
  if (!reply) throw new Error('SkipStash didn’t answer. Reload this page and try again.');
  if (reply.error) throw new Error(reply.error);
}
