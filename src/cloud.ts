// Accounts and storage (Firebase). Only the background worker uses this.
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, getAuth, GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential, sendPasswordResetEmail, signInWithCredential, signInWithEmailAndPassword, signOut,
} from 'firebase/auth/web-extension';
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, orderBy, query, runTransaction,
  setDoc, updateDoc, writeBatch,
} from 'firebase/firestore/lite';
import { firebaseConfig } from './firebaseConfig.ts';
import { adId, cleanPrefs, mergeAd } from './store.ts';
import type { CapturedAd, Preferences, SavedAd } from './types.ts';

declare const __EMULATOR__: boolean; // set by scripts/build.mjs

export function connectCloud() {
  const config = __EMULATOR__ ? { apiKey: 'demo', projectId: 'demo-skipstash' } : firebaseConfig;
  if (!config.apiKey || !config.projectId) return null;

  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (__EMULATOR__) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  /** The sign-up page does the Google part and passes on its token. (The emulator only knows ID tokens.) */
  const googleCredential = (token: string) =>
    __EMULATOR__ ? GoogleAuthProvider.credential(token) : GoogleAuthProvider.credential(null, token);
  const adsOf = (uid: string) => collection(db, 'users', uid, 'ads');
  const adDoc = (uid: string, id: string) => doc(db, 'users', uid, 'ads', id);
  const userDoc = (uid: string) => doc(db, 'users', uid);

  async function deleteAllAds(uid: string) {
    const { docs } = await getDocs(adsOf(uid));
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  }

  return {
    onUser: (fn: (uid: string | null) => void) => onAuthStateChanged(auth, u => fn(u?.uid ?? null)),
    async user() {
      await auth.authStateReady();
      return auth.currentUser;
    },
    signUp: (email: string, password: string) => createUserWithEmailAndPassword(auth, email, password),
    signIn: (email: string, password: string) => signInWithEmailAndPassword(auth, email, password),
    signInGoogle: (token: string) => signInWithCredential(auth, googleCredential(token)),
    signOut: () => signOut(auth),
    resetPassword: (email: string) => sendPasswordResetEmail(auth, email),
    async confirmPassword(password: string) {
      const user = auth.currentUser!;
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password));
    },
    confirmGoogle: (token: string) => reauthenticateWithCredential(auth.currentUser!, googleCredential(token)),
    async deleteAccount() {
      const user = auth.currentUser!;
      await deleteAllAds(user.uid);
      await deleteDoc(userDoc(user.uid));
      await deleteUser(user);
    },
    async saveAd(uid: string, ad: CapturedAd) {
      const id = await adId(ad);
      return runTransaction(db, async t => {
        const old = await t.get(adDoc(uid, id));
        const saved = mergeAd(old.exists() ? (old.data() as SavedAd) : null, ad, id);
        t.set(adDoc(uid, id), saved);
        return saved;
      });
    },
    listAds: async (uid: string) => (await getDocs(query(adsOf(uid), orderBy('lastSeen', 'desc')))).docs.map(d => d.data() as SavedAd),
    setFavorite: (uid: string, id: string, favorite: boolean) => updateDoc(adDoc(uid, id), { favorite }),
    deleteAd: (uid: string, id: string) => deleteDoc(adDoc(uid, id)),
    restoreAd: (uid: string, ad: SavedAd) => setDoc(adDoc(uid, ad.id), ad),
    deleteAllAds,
    getPrefs: async (uid: string) => cleanPrefs((await getDoc(userDoc(uid))).data()),
    /** "Saving" is only written when off, since on is the default. */
    setPrefs: (uid: string, { saving, ...prefs }: Preferences) => setDoc(userDoc(uid), saving ? prefs : { ...prefs, saving }),
  };
}
