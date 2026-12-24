import { TOPICS } from './topics.ts';
import type { CapturedAd, Preferences, SavedAd } from './types.ts';

/** The same ad always gets the same id, so repeats land on one entry. */
export async function adId(ad: CapturedAd): Promise<string> {
  // The link can load late, so it only identifies ads that have no words.
  let place = '';
  if (ad.link && !ad.title && !ad.advertiser) {
    const url = new URL(ad.link);
    place = url.host + url.pathname;
  }
  const identity = JSON.stringify([ad.advertiser ?? '', ad.title ?? '', place]).toLowerCase();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function mergeAd(old: SavedAd | null, ad: CapturedAd, id: string): SavedAd {
  const { seenAt, ...details } = ad;
  return {
    ...old,
    ...details,
    id,
    firstSeen: Math.min(old?.firstSeen ?? seenAt, seenAt),
    lastSeen: Math.max(old?.lastSeen ?? seenAt, seenAt),
    timesSeen: (old?.timesSeen ?? 0) + 1,
    favorite: old?.favorite ?? false,
  };
}

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const byKey = new Map<string, string>();
  for (const v of value) {
    const word = String(v).trim().slice(0, 100);
    if (word && !byKey.has(word.toLowerCase())) byKey.set(word.toLowerCase(), word);
  }
  return [...byKey.values()].slice(0, 200);
}

export function cleanPrefs(raw: any): Preferences {
  const known = new Set(TOPICS.map(t => t.id));
  return { topics: cleanList(raw?.topics).filter(t => known.has(t)), keywords: cleanList(raw?.keywords), blocked: cleanList(raw?.blocked), saving: raw?.saving !== false };
}

const MESSAGES: Record<string, string> = {
  'no-update-check': 'Couldn’t check for a newer version. Please try again later.',
  'auth/invalid-credential': 'That email and password don’t match an account. If you signed up with Google, use that button instead.',
  'auth/wrong-password': 'That email and password don’t match an account. If you signed up with Google, use that button instead.',
  'auth/user-not-found': 'That email and password don’t match an account. If you signed up with Google, use that button instead.',
  'auth/invalid-email': 'That doesn’t look like an email address.',
  'auth/missing-email': 'Enter your email address first.',
  'auth/missing-password': 'Enter your password.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead, or continue with Google.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/popup-blocked': 'Your browser blocked Google’s window. Allow pop-ups for this page and try again.',
  'auth/popup-closed-by-user': 'Google’s window was closed before you finished. Try again when you’re ready.',
  'auth/cancelled-popup-request': 'Google’s window is already open.',
  'auth/unauthorized-domain': 'Google sign-in isn’t fully set up yet. Use an email and password for now.',
  'auth/user-mismatch': 'That’s a different Google account. Choose the one you signed up with.',
  'auth/network-request-failed': 'Can’t connect. Check your internet and try again.',
  'auth/operation-not-allowed': 'Accounts aren’t fully set up yet. Please try again later.',
  'permission-denied': 'Your stash couldn’t be opened. Please try again later.',
  unavailable: 'Can’t connect. Check your internet and try again.',
  'not-configured': 'Accounts aren’t connected in this copy of SkipStash.',
  'account-changed': 'A different account is signed in now. Reload this page.',
  'signed-out': 'You’re signed out. Sign in and try again.',
};

export function friendlyError(e: unknown): string {
  return MESSAGES[(e as { code?: string })?.code ?? ''] ?? 'Something went wrong. Please try again.';
}
