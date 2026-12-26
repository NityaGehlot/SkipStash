import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setApart, skips, switchAll } from '../src/apart.ts';

const after = (s: object) => { const all = { ...s, ...setApart({ ...s }) } as any; return { ...skips(all), saveSponsors: all.saveSponsors !== false }; };
const NEW = { enabled: true, shorts: true, sponsors: false, guessSponsors: false, saveSponsors: true };

test('updating leaves everything working as it did', () => {
  assert.deepEqual(after({}), NEW);
  assert.deepEqual(after({ sponsors: true }), { ...NEW, sponsors: true, guessSponsors: true });
  assert.deepEqual(after({ sponsors: true, guessSponsors: false }), { ...NEW, sponsors: true });
  assert.deepEqual(after({ sponsors: false, guessSponsors: true }), NEW);
  assert.deepEqual(after({ wait: true }), { ...NEW, shorts: false });
  assert.deepEqual(after({ saving: false, sponsors: true }), { ...NEW, sponsors: true, guessSponsors: true, saveSponsors: false });
  assert.deepEqual(after({ enabled: false, sponsors: true }), { ...NEW, enabled: false, shorts: false });
  assert.equal(setApart({ apart: true, enabled: false }), null);
});

test('the big switch turns everything off, and back on as it was', () => {
  const mine = { enabled: false, shorts: true, sponsors: true, guessSponsors: false };
  const off = { ...mine, ...switchAll(mine, false) };
  assert.deepEqual(skips(off), { enabled: false, shorts: false, sponsors: false, guessSponsors: false });
  assert.deepEqual(skips({ ...off, ...switchAll(off, true) }), mine);
  assert.deepEqual(switchAll({ enabled: false, shorts: false }, true), { enabled: true, shorts: true });
  const updated = { enabled: false, sponsors: true, ...setApart({ enabled: false, sponsors: true }) };
  assert.deepEqual(skips(switchAll(updated, true)), { enabled: true, shorts: true, sponsors: true, guessSponsors: true });
});
