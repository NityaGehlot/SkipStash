import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { history, newer, readFiles, readUpdate } from '../src/update.ts';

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
test('lists every version newest first, always with the installed one', () => {
  const change = [{ title: 'T', text: 'x' }];
  const own = readUpdate({ version: '0.9.0', releases: [{ version: '0.9.0', changes: change }, { version: '0.10.0', changes: 'odd' }, null, { version: '0.2.0', changes: [null] }] });
  assert.deepEqual(own?.releases, [{ version: '0.9.0', changes: change }, { version: '0.2.0', changes: [{ title: '', text: '' }] }]);
  assert.deepEqual(history({ version: '0.12.0', news: 'New.' }, own, '0.10.1').map(r => r.version), ['0.12.0', '0.10.1', '0.9.0', '0.2.0']);
  assert.deepEqual(history(null, null, '1.0'), [{ version: '1.0', changes: [] }]);
});
test('a list of files is refused if anything about it is odd', () => {
  const hash = 'a'.repeat(64), fine = { 'manifest.json': hash, 'fonts/x-1.woff2': hash };
  assert.deepEqual(readFiles({ version: '1.2', files: fine }), { version: '1.2', files: fine });
  for (const path of ['../x', '/etc/x', 'a/../b', 'a//b', '.git/x', 'C:\\x', '']) assert.equal(readFiles({ version: '1.2', files: { ...fine, [path]: hash } }), null, path);
  for (const odd of [null, { files: fine }, { version: '1.2' }, { version: '1.2', files: { 'a.js': hash } }, { version: '1.2', files: { ...fine, b: 'short' } }]) assert.equal(readFiles(odd), null);
});
test('every version is announced, and none that can’t be downloaded', () => {
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
  const announced = readUpdate(read('web/version.json'));
  assert.ok(announced?.news);
  assert.equal(announced.releases?.[0].version, announced.version, 'the list of versions starts with this one');
  assert.equal(announced.version, read('manifest.json').version);
  assert.equal(announced.version, read('package.json').version);
});
