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
