import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { findPictures, publicPage } from '../src/pictures.ts';

const find = (head: string) => findPictures(new JSDOM(`<head>${head}</head>`).window.document, 'https://acme.com/shoes/');

test('the link preview picture comes first, then logos from big to small', () => {
  assert.deepEqual(find(`<link rel="icon" sizes="16x16" href="/tiny.png"><link rel="icon" sizes="192x192" href="/192.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/180.png"><meta name="twitter:image" content="//cdn.acme.com/t.jpg">
    <meta property="og:image" content="hero.jpg">`),
  ['https://acme.com/shoes/hero.jpg', 'https://cdn.acme.com/t.jpg', 'https://acme.com/192.png', 'https://acme.com/180.png']);
});
test('unusable picture addresses are left out', () => {
  assert.deepEqual(find(`<meta property="og:image" content=""><meta property="og:image" content="javascript:alert(1)">
    <meta property="og:image" content="data:image/png;base64,AA"><meta property="og:image" content="http://acme.com/a.jpg">
    <meta property="og:image" content="https://acme.com/a.jpg">`), ['https://acme.com/a.jpg']);
  assert.deepEqual(find(''), []);
});
test('only public websites are read', () => {
  assert.equal(publicPage('http://acme.com/x'), 'https://acme.com/x');
  for (const bad of ['https://192.168.0.1/', 'https://localhost/', 'https://[::1]/', 'https://nas.local/', 'https://acme.com:8443/', 'ftp://acme.com/', 'nope'])
    assert.equal(publicPage(bad), null, bad);
});
