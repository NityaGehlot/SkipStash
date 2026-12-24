import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCsv } from '../src/csv.ts';

test('ads become spreadsheet rows, and nothing in them runs as a formula', () => {
  const seen = { id: 'x', firstSeen: 0, lastSeen: 86_400_000, timesSeen: 2, favorite: true };
  const lines = toCsv([{ ...seen, title: 'Shoes, "fast"', advertiser: 'Acme', link: 'https://acme.com/' }, { ...seen, title: '=HYPERLINK("x")', favorite: false }]).split('\r\n');
  assert.deepEqual(lines, [
    '\uFEFFAd,Advertiser,Link,First seen,Last seen,Times seen,Favorite',
    '"Shoes, ""fast""",Acme,https://acme.com/,1970-01-01,1970-01-02,2,yes',
    '"\'=HYPERLINK(""x"")",,,1970-01-01,1970-01-02,2,no',
    '',
  ]);
});
