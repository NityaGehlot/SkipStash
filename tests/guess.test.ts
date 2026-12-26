import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guessParts, readCaptions } from '../src/youtube/guess.ts';

/** Captions as YouTube sends them: about 8 words a line, 2.5 words a second. '|' marks where the promotion should start and end. */
function speak(script: string, auto = false) {
  const marks: number[] = [];
  const words: string[] = [];
  for (const w of script.split(/\s+/).filter(Boolean)) w === '|' ? marks.push(words.length / 2.5) : words.push(auto ? w.toLowerCase().replace(/[,.?!]+$/, '') : w);
  const events: object[] = [{ tStartMs: 0, dDurationMs: 9e6, id: 1 }];
  for (let i = 0; i < words.length; i += 8) {
    events.push({ tStartMs: i * 400, dDurationMs: auto ? 6000 : 3200, segs: words.slice(i, i + 8).map((w, j) => ({ utf8: (j ? ' ' : '') + w })) });
    if (auto) events.push({ tStartMs: i * 400 + 3000, aAppend: 1, segs: [{ utf8: '\n' }] });
  }
  return { parts: guessParts(readCaptions(JSON.stringify({ events }))), marks };
}
const TALK = 'So the first thing we need to do is take the old engine apart and see what went wrong with it. The bolts were completely rusted, which took most of the afternoon. '.repeat(6);
const reads = {
  'a classic read': `| Before we go on, this video is sponsored by Acme VPN. I travel a lot, and hotel wifi is never something I trust. Acme encrypts everything with one click, on every device you own, and it is fast enough for video. I have been using it for about two years now. Right now you can get three months free, plus a 30 day money-back guarantee, if you go to acmevpn.com/engine or use the link in the description. | `,
  'thanks for sponsoring': `| Thanks to Brightmind for sponsoring this portion of today's video. Brightmind has thousands of short lessons on maths and science that you can do on your phone while waiting for a bus. I did the one on gears last night. Click the link in the description, and the first 500 people get 20% off a yearly plan. | `,
  'no sponsor named, but a deal': `| If you are hungry after all this, Boxmeal sends you everything you need to cook at home. Use code ENGINE at checkout and get 50% off your first box. Just go to boxmeal.com slash engine, the link is down below. | `,
};
for (const auto of [false, true]) for (const [name, read] of Object.entries(reads)) {
  test(`finds ${name}${auto ? ', in automatic captions' : ''}`, () => {
    const { parts, marks: [start, end] } = speak(TALK + read + TALK, auto);
    assert.equal(parts.length, 1, JSON.stringify(parts));
    assert.ok(Math.abs(parts[0].start - start) < (name.startsWith('no') ? 18 : 5), `starts ${parts[0].start}, not ${start}`);
    assert.ok(Math.abs(parts[0].end - end) < 7, `ends ${parts[0].end}, not ${end}`);
    assert.equal(parts[0].guess, true);
  });
}
test('goes on to where they say they are getting back to it', () => {
  const { parts, marks } = speak(`${TALK} | ${reads['thanks for sponsoring'].replaceAll('|', '')} I really do like it a lot. | Now let's get back to the video. ${TALK}`);
  assert.ok(Math.abs(parts[0].end - marks[1]) < 4, `${parts[0].end} ${marks[1]}`);
});
test('two promotions far apart are two', () => {
  assert.equal(speak(TALK + reads['a classic read'] + TALK.repeat(3) + reads['thanks for sponsoring'] + TALK).parts.length, 2);
});
const innocent = {
  'plain talk': TALK,
  'asking for likes': 'If you enjoyed this, hit the like button and subscribe. The parts list is in the link in the description. Follow the link for the plans, and see you next week.',
  'not being sponsored': 'Just so you know, this video is not sponsored by anyone, I bought it myself. The link is in the description if you want the same one.',
  'a teaser': 'This video is sponsored by Acme, more about them later. ',
  'programming': 'Here we use the code from last time. Go to github.com and open the file. You use code like this to sort a list, then click the link to run it.',
  'a price in a review': 'It was a hundred dollars off when I bought it, and it is not bad. The screen is good, the battery is fine, and I would buy it again.',
  'talking about sponsorship': 'The team changed their main sponsor in 1998, and the car was painted red. Nobody expected them to win the race that year.',
};
for (const [name, said] of Object.entries(innocent)) {
  test(`leaves ${name} alone`, () => { for (const auto of [false, true]) assert.deepEqual(speak(TALK + said + TALK, auto).parts, []); });
}
test('odd captions give nothing', () => {
  for (const odd of ['{}', '{"events":null}', '{"events":[null,{"segs":"x"},{"tStartMs":1,"segs":[{}]}]}']) assert.deepEqual(guessParts(readCaptions(odd)), []);
});
