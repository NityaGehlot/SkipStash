import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSponsor, sponsorAd } from '../src/sponsorAd.ts';
import { findCompany } from '../src/youtube/company.ts';

const SOCIAL = `\n\nSubscribe: https://www.youtube.com/@me\nInstagram: https://instagram.com/me\nMy gear: https://amzn.to/3xyz\nMerch: https://mystore.com/shirts\nMusic by https://www.epidemicsound.com/me\n`;
const is = (name: string, description: string, advertiser: string | null, link?: string, said?: string) => test(name, () => {
  const found = findCompany(description, said);
  assert.deepEqual(found, advertiser === null ? null : { advertiser, link });
});
is('the usual thank-you with a link beside it', `We rebuilt an engine.\n\nThanks to Brilliant for sponsoring this video!\nGo to https://brilliant.org/engine to get 20% off.${SOCIAL}`, 'Brilliant', 'https://brilliant.org/engine');
is('everything on one line, with tracking left out', `This video is sponsored by NordVPN: https://nordvpn.com/engine?utm_source=yt${SOCIAL}`, 'NordVPN', 'https://nordvpn.com/engine');
is('a deal without the word sponsor', `Use code ENGINE at checkout for 50% off your first box: https://www.hellofresh.com/engine\nHelloFresh is great.${SOCIAL}`, 'HelloFresh', 'https://www.hellofresh.com/engine');
is('a link without https', `Sponsored by Skill Share, sign up at skillshare.com/engine for a free trial.${SOCIAL}`, 'Skill Share', 'https://skillshare.com/engine');
is('a short link, named by the words beside it', `Thanks to Acme Tools for sponsoring! https://bit.ly/3abc${SOCIAL}`, 'Acme Tools', 'https://bit.ly/3abc');
is('a link that names the company first', `Sponsor: https://ridge.sjv.io/abc${SOCIAL}`, 'Ridge', 'https://ridge.sjv.io/abc');
is('a made-up address around the name', `Thank you to Basis for sponsoring. Start at https://trybasis.com/me.${SOCIAL}`, 'Basis', 'https://trybasis.com/me');
is('a country ending', `Today's sponsor is Gymbox! https://www.gymbox.co.uk/me${SOCIAL}`, 'Gymbox', 'https://www.gymbox.co.uk/me');
is('nobody', `Just a video about engines.${SOCIAL}`, null);
is('nobody, when it says so', `This video is not sponsored. I bought it here: https://shop.example.com/thing${SOCIAL}`, null);
is('nobody, when a thank-you has no link', `Thanks to Brilliant for sponsoring this video!${SOCIAL}`, null);
is('nobody, for a short link nothing names', `Sponsored! https://bit.ly/3abc${SOCIAL}`, null);
is('nobody, for an empty description', '', null);
const UNCLEAR = `Links:\nhttps://toolworld.com/me\nhttps://fastparts.com/me${SOCIAL}`;
is('unclear on its own', UNCLEAR, null);
is('unclear, until it is heard', UNCLEAR, 'Fastparts', 'https://fastparts.com/me', "i get all of mine from fast parts and they're great");
is('of two sponsors, the one being talked about', `Thanks to Acme for sponsoring: https://acme.com/me\n\nThanks to Bolt Bank for sponsoring: https://boltbank.com/me`, 'Bolt Bank', 'https://boltbank.com/me', 'open an account with bolt bank today');

test('a saved sponsor can be told from an ad', () => {
  assert.equal(isSponsor(sponsorAd('Acme', 'https://acme.com/', 1)), true);
  assert.equal(isSponsor({ advertiser: 'Acme', title: 'Sponsor: Bolt' }), false);
  assert.equal(isSponsor({ title: 'Sponsor: undefined' }), false);
});
