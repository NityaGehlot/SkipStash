import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLink } from '../src/links.ts';

test('finds the real destination inside a Google ad link and drops tracking', () => {
  assert.equal(
    cleanLink('https://www.googleadservices.com/pagead/aclk?adurl=https%3A%2F%2Facme.com%2Fshoes%3Futm_source%3Dx%26size%3D9'),
    'https://acme.com/shoes?size=9'
  );
});
test('unwraps a YouTube redirect', () => {
  assert.equal(cleanLink('https://www.youtube.com/redirect?q=https%3A%2F%2Facme.com%2F&gclid=1'), 'https://acme.com/');
});
test('a Google ad link with no findable destination is dropped, so opening it never counts as an ad click', () => {
  assert.equal(cleanLink('https://www.googleadservices.com/pagead/aclk?sa=L&ai=abc'), undefined);
});
test('turns a bare domain into a link', () => assert.equal(cleanLink('acme.com'), 'https://acme.com/'));
test('refuses anything that is not a web link', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', '', 'Learn more', 'Shop now', 'Hello.'])
    assert.equal(cleanLink(bad), undefined, bad);
});
test('removes all known tracking parameters', () => {
  assert.equal(cleanLink('https://a.com/?gclid=1&gbraid=2&wbraid=3&fbclid=4&utm_campaign=5&id=6'), 'https://a.com/?id=6');
});
test('an ad tracker inside an ad link is not a destination', () => {
  assert.equal(cleanLink('https://www.googleadservices.com/pagead/aclk?adurl=https%3A%2F%2Fad.doubleclick.net%2Fddm%2Ftrackclk%2FN1'), undefined);
});
test('understands YouTube’s shortened redirect addresses', () => {
  assert.equal(cleanLink('/redirect?q=https%3A%2F%2Facme.com%2F'), 'https://acme.com/');
  assert.equal(cleanLink('//acme.com/x'), 'https://acme.com/x');
});
