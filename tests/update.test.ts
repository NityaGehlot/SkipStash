import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newer, readUpdate } from '../src/update.ts';

test('tells which version is newer', () => {
  for (const [a, b] of [['0.12.0', '0.11.9'], ['0.10.0', '0.9.9'], ['1.0', '0.99.99'], ['0.12.0.1', '0.12.0']]) {
    assert.equal(newer(a, b), true, `${a} > ${b}`);
    assert.equal(newer(b, a), false);
  }
  assert.equal(newer('0.12.0', '0.12'), false);
});
test('ignores anything that is not an announcement', () => {
  for (const odd of [null, undefined, 'x', {}, { version: 5 }, { version: '1.x' }, { version: '<b>1</b>' }]) assert.equal(readUpdate(odd), null);
  assert.deepEqual(readUpdate({ version: '1.2.3', extra: 1 }), { version: '1.2.3', news: '' });
});
test('every version is announced, and none that can’t be downloaded', () => {
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
  const announced = readUpdate(read('web/version.json'));
  assert.ok(announced?.news);
  assert.equal(announced.version, read('manifest.json').version);
  assert.equal(announced.version, read('package.json').version);
});
