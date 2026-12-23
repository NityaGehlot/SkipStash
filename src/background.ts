// The background worker: accounts, saving ads, and answering the popup and pages.
import { connectCloud } from './cloud.ts';
import { isBlocked } from './match.ts';
import { createQueue } from './queue.ts';
import { SITE } from './site.ts';
import { cleanPrefs, friendlyError } from './store.ts';
import type { CapturedAd, Preferences, SavedAd } from './types.ts';

const cloud = connectCloud();
const queue = createQueue(chrome.storage.local);
let closing = false; // while an account is being deleted, save nothing

// The YouTube script reads this to know whether to collect ad details.
const setSignedIn = (signedIn: boolean) => chrome.storage.local.set({ signedIn });
if (cloud) cloud.onUser(uid => { setSignedIn(uid !== null); if (uid) void sendWaiting(uid); });
else void setSignedIn(false);

/** Keeps a copy on this computer. `saving` is separate so the YouTube script and pages can follow it. */
const keepPrefs = (uid: string, prefs: Preferences) => chrome.storage.local.set({ prefs: { uid, ...prefs }, saving: prefs.saving });

/** Interests from the cloud, or the last copy on this computer when offline. */
async function prefsFor(uid: string): Promise<Preferences> {
  try {
    const prefs = await cloud!.getPrefs(uid);
    await keepPrefs(uid, prefs);
    return prefs;
  } catch {
    const { prefs } = await chrome.storage.local.get('prefs') as { prefs?: Preferences & { uid: string } };
    return cleanPrefs(prefs?.uid === uid ? prefs : undefined);
  }
}

/** Saves this account's waiting ads, leaving out blocked advertisers. */
async function sendWaiting(uid: string, known?: Preferences) {
  const prefs = known ?? (await prefsFor(uid));
  await queue.drain(uid, async ad => {
    if (!closing && !isBlocked(ad, prefs.blocked)) await cloud!.saveAd(uid, ad);
  });
}

async function adSeen(ad: CapturedAd) {
  const user = await cloud?.user();
  if (!user || closing) return;
  const prefs = await prefsFor(user.uid);
  if (!prefs.saving) return; // perhaps just switched off on another computer
  await queue.enqueue(user.uid, ad); // stored here first, so nothing is lost if the browser closes
  await sendWaiting(user.uid, prefs);
}

async function changePrefs(uid: string, change: (old: Preferences) => Preferences) {
  const prefs = change(await cloud!.getPrefs(uid));
  await cloud!.setPrefs(uid, prefs);
  await keepPrefs(uid, prefs);
  return {};
}

async function closeAccount(uid: string) {
  closing = true;
  try {
    await queue.clear(uid);
    await cloud!.deleteAccount();
    await chrome.storage.local.remove('prefs');
  } finally {
    closing = false;
  }
}

async function answer(msg: any): Promise<object> {
  if (msg.type === 'status') {
    const user = await cloud?.user();
    return { configured: cloud !== null, email: user?.email ?? null, uid: user?.uid ?? null, hasPassword: user?.providerData.some(p => p.providerId === 'password') ?? false };
  }
  if (!cloud) throw { code: 'not-configured' };
  const email = String(msg.email ?? '').trim();
  const password = String(msg.password ?? '');
  switch (msg.type) {
    case 'signUp': await cloud.signUp(email, password); await setSignedIn(true); return {};
    case 'signIn': await cloud.signIn(email, password); await setSignedIn(true); return {};
    case 'signInGoogle': await cloud.signInGoogle(String(msg.token)); await setSignedIn(true); return {};
    case 'resetPassword': await cloud.resetPassword(email); return {};
  }

  const uid = (await cloud.user())?.uid;
  if (!uid) throw { code: 'signed-out' };
  // A tab opened under another account must not change this one.
  if (msg.uid !== undefined && msg.uid !== uid) throw { code: 'account-changed' };
  switch (msg.type) {
    case 'signOut': await cloud.signOut(); await setSignedIn(false); return {};
    case 'restoreAd': await cloud.restoreAd(uid, msg.ad as SavedAd); return {};
    case 'listAds': return { ads: await cloud.listAds(uid) };
    case 'setFavorite': await cloud.setFavorite(uid, String(msg.id), msg.favorite === true); return {};
    case 'deleteAd': await cloud.deleteAd(uid, String(msg.id)); return {};
    case 'deleteAll': await queue.clear(uid); await cloud.deleteAllAds(uid); return {};
    case 'getPrefs': return { prefs: await cloud.getPrefs(uid) };
    case 'setPrefs': return changePrefs(uid, old => ({ ...cleanPrefs(msg.prefs), saving: old.saving }));
    case 'setSaving': return changePrefs(uid, old => ({ ...old, saving: msg.saving === true }));
    case 'sendWaiting': await sendWaiting(uid); return {};
    case 'deleteAccount': await cloud.confirmPassword(password); await closeAccount(uid); return {};
    case 'deleteGoogleAccount': await cloud.confirmGoogle(String(msg.token)); await closeAccount(uid); return {};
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
  const fromSite = sender.url?.startsWith(SITE) && sender.frameId === 0;
  if (!fromSite && !sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  const work = fromSite ? answerSite(msg ?? {}, sender.tab!.id!) : answer(msg ?? {});
  work.then(r => reply({ ok: true, ...r }), e => reply({ error: friendlyError(e) }));
  return true;
});

/** The sign-up page gets only what it needs: it can never read or change a stash. */
const SITE_MAY = new Set(['signUp', 'signIn', 'signInGoogle', 'signOut', 'resetPassword', 'deleteGoogleAccount']);

async function answerSite(msg: any, tabId: number): Promise<object> {
  if (msg.type === 'hello') return { signedIn: Boolean(await cloud?.user()) };
  if (msg.type === 'continue') {
    await chrome.tabs.update(tabId, { url: chrome.runtime.getURL(msg.to === 'interests' ? 'interests.html?welcome' : 'ads.html') });
    return {};
  }
  if (!SITE_MAY.has(msg.type)) throw new Error('not allowed');
  return answer(msg);
}
