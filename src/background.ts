// The background worker: accounts, saving ads, and answering the popup and pages.
import { APART, setApart } from './apart.ts';
import { connectCloud } from './cloud.ts';
import { isBlocked } from './match.ts';
import { createQueue, line } from './queue.ts';
import { SITE } from './site.ts';
import { isSponsor } from './sponsorAd.ts';
import { sponsorTimes } from './sponsorTimes.ts';
import { cleanPrefs, friendlyError } from './store.ts';
import { CHECK_EVERY, pendingUpdate, readUpdate } from './update.ts';
import type { CapturedAd, Preferences, SavedAd, Stash } from './types.ts';

const cloud = connectCloud();
const queue = createQueue(chrome.storage.local);
void chrome.storage.local.get(APART).then(s => { const now = setApart(s); if (now) void chrome.storage.local.set(now); });
let closing = false; // while an account is being deleted, save nothing

// The YouTube script reads this to know whether to collect ad details.
async function setSignedIn(signedIn: boolean) {
  await chrome.storage.local.set({ signedIn });
  if (!signedIn) await chrome.storage.local.remove(['account', 'stash']);
}
if (cloud) cloud.onUser(uid => { setSignedIn(uid !== null); if (uid) void sendWaiting(uid); });
else void setSignedIn(false);

/** Keeps a copy of the saved ads on this computer, so My Ads can show them at once. It follows every change made here. */
const stashLine = line();
const keepStash = (uid: string, change: (old: SavedAd[]) => SavedAd[]) => stashLine(async () => {
  const { stash } = await chrome.storage.local.get('stash') as { stash?: Stash };
  if (stash?.uid === uid) await chrome.storage.local.set({ stash: { uid, ads: change(stash.ads) } satisfies Stash });
});
const listAds = (uid: string) => stashLine(async () => {
  const ads = await cloud!.listAds(uid);
  const { signedIn } = await chrome.storage.local.get('signedIn');
  // Signed out while this was loading? Then keep nothing.
  if (signedIn) await chrome.storage.local.set({ stash: { uid, ads } satisfies Stash });
  return ads;
});
const newestFirst = (ads: SavedAd[]) => ads.sort((a, b) => b.lastSeen - a.lastSeen);
const putAd = (uid: string, ad: SavedAd) => keepStash(uid, old => newestFirst([ad, ...old.filter(a => a.id !== ad.id)]));

/** Reading and changing interests take turns, so an old answer can never overwrite a newer choice. */
const prefsLine = line();

/** Keeps a copy on this computer. `saving` is separate so the YouTube script and pages can follow it. */
const keepPrefs = (uid: string, prefs: Preferences) => chrome.storage.local.set({ prefs: { uid, ...prefs }, saving: prefs.saving });

const freshPrefs = (uid: string) => prefsLine(async () => {
  const prefs = await cloud!.getPrefs(uid);
  await keepPrefs(uid, prefs);
  return prefs;
});
/** Interests from the cloud, or the last copy on this computer when offline. */
async function prefsFor(uid: string): Promise<Preferences> {
  try {
    return await freshPrefs(uid);
  } catch {
    const { prefs } = await chrome.storage.local.get('prefs') as { prefs?: Preferences & { uid: string } };
    return cleanPrefs(prefs?.uid === uid ? prefs : undefined);
  }
}

/** Saves this account's waiting ads, leaving out blocked advertisers. */
async function sendWaiting(uid: string, known?: Preferences) {
  const prefs = known ?? (await prefsFor(uid));
  await queue.drain(uid, async ad => {
    if (closing) return;
    if (isBlocked(ad, prefs.blocked)) return;
    await putAd(uid, await cloud!.saveAd(uid, ad));
  });
}

async function adSeen(ad: CapturedAd) {
  const user = await cloud?.user();
  if (!user || closing) return;
  const prefs = await prefsFor(user.uid);
  const { saveSponsors } = await chrome.storage.local.get('saveSponsors');
  if (!(isSponsor(ad) ? saveSponsors !== false : prefs.saving)) return; // perhaps just switched off on another computer
  await queue.enqueue(user.uid, ad); // stored here first, so nothing is lost if the browser closes
  await sendWaiting(user.uid, prefs);
}

/** YouTube came to an ad believing nobody is signed in, or that saving is off. Corrects it if that's wrong. */
async function notCollecting() {
  const user = await cloud?.user();
  if (!user || closing) return;
  await freshPrefs(user.uid);
  await setSignedIn(true);
}

const changePrefs = (uid: string, change: (old: Preferences) => Preferences) => prefsLine(async () => {
  const prefs = change(await cloud!.getPrefs(uid));
  await cloud!.setPrefs(uid, prefs);
  await keepPrefs(uid, prefs);
  return {};
});

async function closeAccount(uid: string) {
  closing = true;
  try {
    await queue.clear(uid);
    await cloud!.deleteAccount();
    await chrome.storage.local.remove(['prefs', 'pictures']);
  } finally {
    closing = false;
  }
}

/** YouTube tabs that were open before SkipStash was installed or updated. It can't work in them until they're refreshed. */
async function oldTabs(): Promise<number[]> {
  const tabs = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
  const old = await Promise.all(tabs.map(async t => {
    if (t.id === undefined || t.discarded) return []; // discarded tabs load afresh when opened
    return chrome.tabs.sendMessage(t.id, 'there?', { frameId: 0 }).then(() => [], () => [t.id!]);
  }));
  const ids = old.flat();
  await chrome.storage.local.set({ oldTabs: ids.length }); // the popup and welcome page follow this
  await showMark();
  return ids;
}
/** YouTube tabs still following settings from before the last change. */
async function changedTabs(): Promise<number[]> {
  const tabs = await chrome.tabs.query({ url: 'https://www.youtube.com/*' });
  const changed = await Promise.all(tabs.map(async t => {
    if (t.id === undefined || t.discarded) return [];
    return chrome.tabs.sendMessage(t.id, 'changed?', { frameId: 0 }).then(yes => (yes === true ? [t.id!] : []), () => []);
  }));
  return changed.flat();
}
/** The mark on the icon: the popup has something to say. */
async function showMark() {
  const { oldTabs } = await chrome.storage.local.get('oldTabs');
  await chrome.action.setBadgeBackgroundColor({ color: '#ffc933' });
  await chrome.action.setBadgeText({ text: oldTabs || (await pendingUpdate()) ? '!' : '' });
}

/** Looks on SkipStash's site for a newer version: once a day, and whenever the popup, a page or the website is opened. */
async function checkForUpdate(now = false) {
  const { updateCheckedAt = 0 } = await chrome.storage.local.get('updateCheckedAt') as { updateCheckedAt?: number };
  if (!now && Date.now() - updateCheckedAt < CHECK_EVERY) return;
  await chrome.storage.local.set({ updateCheckedAt: Date.now() - CHECK_EVERY + 3_600_000 }); // if this fails, try again in an hour
  const response = await fetch(`${SITE}version.json`, { cache: 'no-cache', credentials: 'omit' });
  const latest = response.ok && readUpdate(await response.json());
  if (!latest) throw new Error('No announcement found');
  await chrome.storage.local.set({ latest, updateCheckedAt: Date.now() }); // the popup and Settings follow this
  await showMark();
}
const checkQuietly = () => void checkForUpdate().catch(() => undefined);
chrome.runtime.onStartup.addListener(checkQuietly);
checkQuietly();
chrome.runtime.onInstalled.addListener(({ reason }) => {
  void oldTabs();
  void chrome.storage.local.remove('events'); // the log earlier versions kept for problem reports
  void chrome.storage.local.get('updatedFrom').then(s => { if (s.updatedFrom) void chrome.tabs.create({ url: 'update.html' }); }); // it says how that went
  if (reason === 'install') void chrome.tabs.create({ url: 'welcome.html' });
});

async function answer(msg: any): Promise<object> {
  if (msg.type === 'oldTabs') return { count: (await oldTabs()).length };
  if (msg.type === 'checkForUpdate') {
    await checkForUpdate(true).catch(() => { throw { code: 'no-update-check' }; });
    return {};
  }
  if (msg.type === 'refreshTabs') {
    await Promise.all((await oldTabs()).map(id => chrome.tabs.reload(id)));
    return {}; // each tab says 'started' once it is back
  }
  if (msg.type === 'changedTabs') return { count: (await changedTabs()).length };
  if (msg.type === 'refreshChanged') {
    await Promise.all((await changedTabs()).map(id => chrome.tabs.sendMessage(id, 'refresh', { frameId: 0 }).catch(() => undefined)));
    return {};
  }
  if (msg.type === 'status') {
    const user = await cloud?.user();
    const hasPassword = user?.providerData.some(p => p.providerId === 'password') ?? false;
    if (user) {
      await setSignedIn(true); // YouTube must agree with what the popup and pages show
      await chrome.storage.local.set({ account: { email: user.email, hasPassword } }); // for pages to show at once next time
    }
    return { configured: cloud !== null, email: user?.email ?? null, uid: user?.uid ?? null, hasPassword };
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
    case 'signOut': await cloud.signOut(); await chrome.storage.local.remove('pictures'); await setSignedIn(false); return {};
    case 'restoreAd': await cloud.restoreAd(uid, msg.ad as SavedAd); await putAd(uid, msg.ad as SavedAd); return {};
    case 'listAds': return { ads: await listAds(uid) };
    case 'setFavorite':
      await cloud.setFavorite(uid, String(msg.id), msg.favorite === true);
      await keepStash(uid, old => old.map(a => (a.id === msg.id ? { ...a, favorite: msg.favorite === true } : a)));
      return {};
    case 'deleteAd': await cloud.deleteAd(uid, String(msg.id)); await keepStash(uid, old => old.filter(a => a.id !== msg.id)); return {};
    case 'deleteAll': await queue.clear(uid); await cloud.deleteAllAds(uid); await keepStash(uid, () => []); return {};
    case 'getPrefs': return { prefs: await freshPrefs(uid) };
    case 'setPrefs': return changePrefs(uid, old => ({ ...cleanPrefs(msg.prefs), saving: old.saving }));
    case 'setSaving': return changePrefs(uid, old => ({ ...old, saving: msg.saving === true }));
    case 'sendWaiting': if (await queue.count(uid)) await sendWaiting(uid); return { waiting: await queue.count(uid) };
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
  if (msg?.type === 'sponsors') {
    if (!sender.url?.startsWith('https://www.youtube.com/') || !/^[\w-]{11}$/.test(String(msg.video))) return;
    chrome.storage.local.get('sponsors').then(s => (s.sponsors === true ? sponsorTimes(String(msg.video)) : [])).then(parts => reply({ parts }), () => reply({}));
    return true;
  }
  if (msg?.type === 'started') {
    checkQuietly();
    return void oldTabs();
  }
  if (msg?.type === 'notCollecting') {
    if (!sender.url?.startsWith('https://www.youtube.com/')) return;
    notCollecting().catch(() => undefined).then(() => reply({ ok: true }));
    return true;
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
  if (msg.type === 'update') { // is there a newer version than the one installed?
    await checkForUpdate(true).catch(() => undefined);
    return { update: await pendingUpdate() };
  }
  if (msg.type === 'openUpdate') {
    await chrome.tabs.create({ url: 'update.html' }); // web pages can't open it themselves
    return {};
  }
  if (msg.type === 'continue') {
    await chrome.tabs.update(tabId, { url: chrome.runtime.getURL(msg.to === 'interests' ? 'interests.html?welcome' : 'ads.html') });
    return {};
  }
  if (!SITE_MAY.has(msg.type)) throw new Error('not allowed');
  return answer(msg);
}
