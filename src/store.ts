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
  return { topics: cleanList(raw?.topics).filter(t => known.has(t)), keywords: cleanList(raw?.keywords), blocked: cleanList(raw?.blocked) };
}

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password don’t match an account.',
  'auth/wrong-password': 'That email and password don’t match an account.',
  'auth/user-not-found': 'That email and password don’t match an account.',
  'auth/invalid-email': 'That doesn’t look like an email address.',
  'auth/missing-email': 'Enter your email address first.',
  'auth/missing-password': 'Enter your password.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'Can’t connect. Check your internet and try again.',
  'auth/operation-not-allowed': 'Email sign-in isn’t turned on in Firebase yet. See the README.',
  'permission-denied': 'Firebase refused that. Check that firestore.rules is published (see the README).',
  unavailable: 'Can’t connect. Check your internet and try again.',
  'account-changed': 'A different account is signed in now. Reload this page.',
  'signed-out': 'You’re signed out. Sign in and try again.',
};

export function friendlyError(e: unknown): string {
  return MESSAGES[(e as { code?: string })?.code ?? ''] ?? 'Something went wrong. Please try again.';
}
