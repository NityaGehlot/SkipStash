// Needs the Firebase emulator: npm run test:all
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, setLogLevel } from 'firebase/firestore';

setLogLevel('silent');
let env: RulesTestEnvironment;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { rules: readFileSync('firestore.rules', 'utf8') } }); });
beforeEach(() => env.clearFirestore());
after(() => env.cleanup());

const as = (uid: string) => env.authenticatedContext(uid).firestore();
const ad = (over = {}) => ({ id: 'a1', title: 'Shoes', link: 'https://acme.com/', firstSeen: 1, lastSeen: 1, timesSeen: 1, favorite: false, ...over });
const prefs = { topics: ['tech'], keywords: [], blocked: [] };

test('you can use your own stash and interests', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), prefs));
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), { ...prefs, saving: false }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { ...prefs, saving: 'no' }));
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/ads/a1'), ad()));
  await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/ads')));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'users/alice/ads/a1')));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'users/alice')));
});
test('a deleted ad can be put back', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/ads/a1'), ad({ timesSeen: 4, favorite: true })));
});
test('nobody else can', async () => {
  for (const db of [as('bob'), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, 'users/alice')));
    await assertFails(setDoc(doc(db, 'users/alice'), prefs));
    await assertFails(getDocs(collection(db, 'users/alice/ads')));
    await assertFails(setDoc(doc(db, 'users/alice/ads/a1'), ad()));
    await assertFails(deleteDoc(doc(db, 'users/alice/ads/a1')));
  }
});
test('odd data is refused', async () => {
  const save = (d: object) => setDoc(doc(as('alice'), 'users/alice/ads/a1'), d);
  await assertFails(save(ad({ video: 'abc' })));
  await assertFails(save(ad({ link: 'javascript:alert(1)' })));
  await assertFails(save(ad({ id: 'other' })));
  await assertFails(save(ad({ title: 'x'.repeat(201) })));
  await assertFails(save(ad({ timesSeen: 'lots' })));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { ...prefs, extra: 1 }));
});
