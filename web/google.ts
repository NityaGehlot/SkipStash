// Google's sign-in window. The page keeps nobody signed in: it hands the result to the extension.
import { initializeApp } from 'firebase/app';
import {
  browserPopupRedirectResolver, connectAuthEmulator, getAdditionalUserInfo, GoogleAuthProvider, initializeAuth,
  inMemoryPersistence, signInWithCredential, signInWithPopup, signOut,
} from 'firebase/auth';
import { firebaseConfig } from '../src/firebaseConfig.ts';
import { friendlyError } from '../src/store.ts';

declare const __EMULATOR__: boolean; // set by scripts/build.mjs

const app = initializeApp(__EMULATOR__ ? { apiKey: 'demo', projectId: 'demo-skipstash' } : firebaseConfig);
const auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
if (__EMULATOR__) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

/** `confirming`: the person should already have an account, so don't leave a new one behind. */
export async function askGoogle(confirming = false): Promise<{ token: string; isNew: boolean }> {
  try {
    // Tests can't click through Google's own window, so they supply its answer.
    const fake = __EMULATOR__ ? JSON.stringify((window as any).testGoogle) : '';
    const result = __EMULATOR__
      ? await signInWithCredential(auth, GoogleAuthProvider.credential(fake))
      : await signInWithPopup(auth, provider);
    const token = __EMULATOR__ ? fake : GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    const isNew = getAdditionalUserInfo(result)?.isNewUser === true;
    if (confirming && isNew) {
      await result.user.delete();
      throw { code: 'auth/user-mismatch' };
    }
    await signOut(auth);
    if (!token) throw new Error('no token');
    return { token, isNew };
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}
