import { existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOPICS } from '../src/topics.ts';
import { isBlocked, matchAd } from '../src/match.ts';
import type { Preferences, SavedAd } from '../src/types.ts';

const ad = (over: Partial<SavedAd>): SavedAd => ({ id: '1', firstSeen: 1, lastSeen: 1, timesSeen: 1, favorite: false, ...over });
const prefs = (over: Partial<Preferences> = {}): Preferences => ({ topics: [], keywords: [], blocked: [], saving: true, ...over });

test('has the eighteen topics', () => {
  assert.deepEqual(TOPICS.map(t => t.label), ['Tech', 'AI', 'Gaming', 'Fitness', 'Wellness', 'Sports', 'Food', 'Travel', 'Fashion', 'Beauty', 'Finance',
    'Education', 'Home', 'Cars', 'Entertainment', 'Health', 'Pets', 'Business']);
});
test('a chosen topic puts the ad under For you', () => {
  const m = matchAd(ad({ title: 'Acme Running Shoes' }), prefs({ topics: ['fitness'] }));
  assert.equal(m.forYou, true);
  assert.ok(m.topics.includes('fitness'));
});
test('wellness ads count as Wellness', () => {
  for (const title of ['Calm: sleep and meditation', 'Yoga retreats', 'Daily self-care, delivered', 'Mindfulness made easy'])
    assert.ok(matchAd(ad({ title }), prefs({ topics: ['wellness'] })).forYou, title);
});
test('AI ads count as AI, but words and sites that only contain it do not', () => {
  for (const title of ['Meet your new AI assistant', 'A chatbot for your shop', 'AI-powered notes'])
    assert.ok(matchAd(ad({ title }), prefs({ topics: ['ai'] })).forYou, title);
  assert.ok(!matchAd(ad({ title: 'Fly with Air Maine', link: 'https://acme.ai/' }), prefs({ topics: ['ai'] })).forYou);
});
test('sports ads count as Sports', () => {
  for (const title of ['NFL Sunday tickets', 'New football boots', 'Watch the playoffs live'])
    assert.ok(matchAd(ad({ title }), prefs({ topics: ['sports'] })).forYou, title);
});
test('topics are still labeled when not chosen', () => {
  const m = matchAd(ad({ title: 'Acme Running Shoes' }), prefs());
  assert.equal(m.forYou, false);
  assert.ok(m.topics.includes('fitness'));
});
test('a word inside another word does not count', () => {
  assert.ok(!matchAd(ad({ title: 'Gentle skincare' }), prefs()).topics.includes('cars'));
});
test('own keywords match in any case, including symbols and accents', () => {
  const p = prefs({ keywords: ['mechanical keyboard', 'C++', 'café'] });
  assert.ok(matchAd(ad({ title: 'The Mechanical Keyboard sale' }), p).forYou);
  assert.ok(matchAd(ad({ title: 'Learn c++ today' }), p).forYou);
  assert.ok(matchAd(ad({ title: 'CAFÉ Roma' }), p).forYou);
  assert.ok(!matchAd(ad({ title: 'Piano keyboard' }), p).forYou);
});
test('blank keywords match nothing', () => assert.ok(!matchAd(ad({ title: 'Anything' }), prefs({ keywords: ['', ' '] })).forYou));
test('the website name counts', () => assert.ok(matchAd(ad({ link: 'https://travel.acme.com/x' }), prefs({ topics: ['travel'] })).forYou));
test('blocking covers the advertiser and its site, but not lookalikes', () => {
  assert.ok(isBlocked({ advertiser: 'Acme', seenAt: 1 }, ['acme']));
  assert.ok(isBlocked({ link: 'https://shop.acme.com/', seenAt: 1 }, ['acme']));
  assert.ok(isBlocked({ title: 'Acme', seenAt: 1 }, ['acme']), 'title stands in when no advertiser is shown');
  assert.ok(!isBlocked({ advertiser: 'Acmeville', title: 'Better than Acme', seenAt: 1 }, ['acme']));
});
test('website endings and app store addresses do not count as topics', () => {
  for (const link of ['https://apps.apple.com/x', 'https://acme.ai/', 'https://acme.tv/', 'https://play.google.com/store'])
    assert.deepEqual(matchAd(ad({ title: 'Acme', link }), prefs()).topics, [], link);
});
test('blocking works with a pasted address', () => {
  for (const b of ['https://www.acme.com/shop', 'www.acme.com', 'acme.com'])
    assert.ok(isBlocked({ title: 'Shoes', link: 'https://shop.acme.com/', seenAt: 1 }, [b]), b);
});
test('curly and straight apostrophes are the same, and "allergies" is "allergy"', () => {
  assert.ok(matchAd(ad({ title: 'McDonald’s menu' }), prefs({ keywords: ["McDonald's"] })).forYou);
  assert.ok(matchAd(ad({ title: 'Beat allergies' }), prefs({ topics: ['health'] })).forYou);
});

test('ads that name a brand, or whose site does, land under the right topics', () => {
  const cases: [string, string, string[]][] = [
    ['Switch to Galaxy Z Fold8', 'samsung.com', ['tech']],
    ['Launch your idea with Shopify Sidekick.', 'shopify.com', ['ai', 'business']],
    ['Reach College Coaches', 'ncsasports.org', ['sports', 'education']],
    ['15% Off WHOOP Memberships', 'join.whoop.com', ['fitness', 'wellness']],
    ['Wegovy® (semaglutide)', 'wegovy.com', ['health']],
    ['Vaping affects your thinking', 'cookcountypublichealth.org', ['health']],
    ["Raising Cane's", 'raisingcanes.com', ['food']],
    ['Try the new box combo', 'raisingcanes.com', ['food']],
    ['Raising Cane’s is here', 'example.com', ['food']],
    ['File for free', 'turbotax.intuit.com', ['finance']],
    ['Sign up for free student plan', 'one.google.com', ['education']],
  ];
  for (const [title, host, topics] of cases)
    assert.deepEqual(matchAd(ad({ title, link: `https://${host}/` }), prefs({})).topics, topics, title);
});
test('everyday words that are also brands only count when they are the advertiser or its site', () => {
  const topics = (a: object) => matchAd(ad(a), prefs({})).topics;
  assert.deepEqual(topics({ title: 'Fresh apple pie for every target' }), []);
  assert.deepEqual(topics({ title: 'Say hello', advertiser: 'Apple' }), ['tech']);
  assert.deepEqual(topics({ title: 'Say hello', link: 'https://www.apple.com/' }), ['tech']);
  assert.deepEqual(topics({ title: 'Say hello', link: 'https://citytransports.com/' }), []);
});
test('every interest has a picture', () => {
  for (const { id } of TOPICS) assert.ok(existsSync(`static/topics/${id}.webp`), id);
});
