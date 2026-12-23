import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../src/queue.ts';

function memory() {
  let data: Record<string, unknown> = {};
  return { get: async (k: string) => structuredClone({ [k]: data[k] }), set: async (o: object) => { data = { ...data, ...structuredClone(o) }; } };
}
const ad = (n: number) => ({ title: `ad ${n}`, seenAt: n });

test('sends waiting ads once, oldest first', async () => {
  const q = createQueue(memory());
  const sent: number[] = [];
  await q.enqueue('alice', ad(1)); await q.enqueue('alice', ad(2));
  const save = async (a: { seenAt: number }) => { sent.push(a.seenAt); };
  await q.drain('alice', save); await q.drain('alice', save);
  assert.deepEqual(sent, [1, 2]);
});
test('never sends one person’s ads to another account', async () => {
  const q = createQueue(memory());
  const sent: number[] = [];
  await q.enqueue('alice', ad(1));
  await q.drain('bob', async a => { sent.push(a.seenAt); });
  assert.equal(sent.length, 0);
  await q.drain('alice', async a => { sent.push(a.seenAt); });
  assert.deepEqual(sent, [1]);
});
test('a failed save stays waiting', async () => {
  const q = createQueue(memory());
  const sent: number[] = [];
  await q.enqueue('alice', ad(1));
  await q.drain('alice', async () => { throw new Error('offline'); });
  await q.drain('alice', async a => { sent.push(a.seenAt); });
  assert.deepEqual(sent, [1]);
});
test('one refused ad does not hold up the rest', async () => {
  const q = createQueue(memory());
  const sent: number[] = [];
  await q.enqueue('alice', ad(1)); await q.enqueue('alice', ad(2));
  await q.drain('alice', async a => { if (a.seenAt === 1) throw Object.assign(new Error('no'), { code: 'permission-denied' }); sent.push(a.seenAt); });
  assert.deepEqual(sent, [2]);
});
test('keeps the newest 100', async () => {
  const q = createQueue(memory());
  const sent: number[] = [];
  await Promise.all(Array.from({ length: 105 }, (_, i) => q.enqueue('alice', ad(i))));
  await q.drain('alice', async a => { sent.push(a.seenAt); });
  assert.equal(sent.length, 100);
  assert.equal(sent[0], 5);
});
test('clear forgets one person’s waiting ads', async () => {
  const q = createQueue(memory());
  const sent: number[] = [];
  await q.enqueue('alice', ad(1)); await q.enqueue('bob', ad(2));
  await q.clear('alice');
  for (const who of ['alice', 'bob']) await q.drain(who, async a => { sent.push(a.seenAt); });
  assert.deepEqual(sent, [2]);
});
test('an ad seen while a save hangs is stored right away', async () => {
  const store = memory();
  const q = createQueue(store);
  await q.enqueue('alice', ad(1));
  void q.drain('alice', () => new Promise(() => {}));
  await new Promise(r => setTimeout(r, 20));
  await Promise.race([q.enqueue('alice', ad(2)), new Promise((_, no) => setTimeout(() => no(new Error('stuck')), 300))]);
  assert.equal(((await store.get('queue')).queue as unknown[]).length, 2);
});
test('an ad that can never be saved is given up on, without holding up others', async () => {
  const q = createQueue(memory());
  let tries = 0;
  const sent: number[] = [];
  await q.enqueue('alice', ad(1)); await q.enqueue('alice', ad(2));
  for (let i = 0; i < 30; i++) await q.drain('alice', async a => {
    if (a.seenAt === 1) { tries++; throw Object.assign(new Error('bad'), { code: 'invalid-argument' }); }
    sent.push(a.seenAt);
  });
  assert.deepEqual(sent, [2]);
  assert.equal(tries, 20);
});
test('being offline never uses up tries', async () => {
  const q = createQueue(memory());
  const sent: number[] = [];
  await q.enqueue('alice', ad(1));
  for (let i = 0; i < 30; i++) await q.drain('alice', async () => { throw Object.assign(new Error('x'), { code: 'unavailable' }); });
  await q.drain('alice', async a => { sent.push(a.seenAt); });
  assert.deepEqual(sent, [1]);
});
