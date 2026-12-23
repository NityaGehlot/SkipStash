import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestPassword } from '../src/password.ts';

test('suggests long, mixed passwords that are easy to read', () => {
  for (let i = 0; i < 300; i++) {
    const p = suggestPassword();
    assert.match(p, /^[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){2}-[A-Za-z0-9]{5}$/);
    assert.match(p, /[a-z]/); assert.match(p, /[A-Z]/); assert.match(p, /[0-9]/);
    assert.doesNotMatch(p, /[0O1lI]/, 'no look-alike characters');
  }
});
test('never suggests the same one twice', () => assert.equal(new Set(Array.from({ length: 500 }, suggestPassword)).size, 500));
