// The background worker: accounts, saving ads, and answering the popup and pages.
import { connectCloud } from './cloud.ts';
import { isBlocked } from './match.ts';
import { createQueue } from './queue.ts';
import { cleanPrefs, friendlyError } from './store.ts';
import type { CapturedAd, Preferences } from './types.ts';

const cloud = connectCloud();
const queue = createQueue(chrome.storage.local);
let closing = false; // while an account is being deleted, save nothing

// The YouTube script reads this to know whether to collect ad details.
const setSignedIn = (signedIn: boolean) => chrome.storage.local.set({ signedIn });
if (cloud) cloud.onUser(uid => { setSignedIn(uid !== null); if (uid) void sendWaiting(uid); });
else void setSignedIn(false);

/** Interests from the cloud, or the last copy on this computer when offline. */
async function prefsFor(uid: string): Promise<Preferences> {
  try {
    const prefs = await cloud!.getPrefs(uid);
    await chrome.storage.local.set({ prefs: { uid, ...prefs } });
    return prefs;
  } catch {
    const { prefs } = await chrome.storage.local.get('prefs') as { prefs?: Preferences & { uid: string } };
    return cleanPrefs(prefs?.uid === uid ? prefs : undefined);
  }
}

/** Saves this account's waiting ads, leaving out blocked advertisers. */
async function sendWaiting(uid: string) {
  const prefs = await prefsFor(uid);
  await queue.drain(uid, async ad => {
    if (!closing && !isBlocked(ad, prefs.blocked)) await cloud!.saveAd(uid, ad);
  });
}

async function adSeen(ad: CapturedAd) {
  const user = await cloud?.user();
  if (!user || closing) return;
  await queue.enqueue(user.uid, ad); // first, so nothing is lost if the browser closes
  await sendWaiting(user.uid);
}

async function answer(msg: any): Promise<object> {
  if (msg.type === 'status') {
    const user = await cloud?.user();
    return { configured: cloud !== null, email: user?.email ?? null, uid: user?.uid ?? null };
  }
  if (!cloud) throw { code: 'signed-out' };
  const email = String(msg.email ?? '').trim();
  const password = String(msg.password ?? '');
  switch (msg.type) {
    case 'signUp': await cloud.signUp(email, password); await setSignedIn(true); return {};
    case 'signIn': await cloud.signIn(email, password); await setSignedIn(true); return {};
    case 'resetPassword': await cloud.resetPassword(email); return {};
  }

  const uid = (await cloud.user())?.uid;
  if (!uid) throw { code: 'signed-out' };
  // A tab opened under another account must not change this one.
  if (msg.uid !== undefined && msg.uid !== uid) throw { code: 'account-changed' };
  switch (msg.type) {
    case 'signOut': await cloud.signOut(); return {};
    case 'listAds': return { ads: await cloud.listAds(uid) };
    case 'setFavorite': await cloud.setFavorite(uid, String(msg.id), msg.favorite === true); return {};
    case 'deleteAd': await cloud.deleteAd(uid, String(msg.id)); return {};
    case 'deleteAll': await queue.clear(uid); await cloud.deleteAllAds(uid); return {};
    case 'getPrefs': return { prefs: await cloud.getPrefs(uid) };
    case 'setPrefs': await cloud.setPrefs(uid, cleanPrefs(msg.prefs)); return {};
    case 'sendWaiting': await sendWaiting(uid); return {};
    case 'deleteAccount':
      await cloud.confirmPassword(password);
      closing = true;
      try {
        await queue.clear(uid);
        await cloud.deleteAccount();
        await chrome.storage.local.remove('prefs');
      } finally {
        closing = false;
      }
      return {};
  }
  throw new Error('unknown message');
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (msg?.type === 'ad') {
    if (!sender.url?.startsWith('https://www.youtube.com/')) return;
    adSeen(msg.ad).catch(() => undefined).then(() => reply({ ok: true }));
    return true; // keeps the worker awake until the ad is saved
  }
  // Everything else must come from SkipStash's own pages.
  if (!sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  answer(msg ?? {}).then(r => reply({ ok: true, ...r }), e => reply({ error: friendlyError(e) }));
  return true;
});
