// Guesses which part of a video is a paid promotion from what is said in it. English only.
import type { Part } from '../sponsorTimes.ts';

/** Says outright that someone is paying. */
export const SPONSOR = [
  /\b(?:sponsored|brought to you) by\b/,
  /\bsponsors? (?:of|for) (?:today'?s|this|the) (?:video|episode|show|podcast|portion|section|segment)/,
  /\b(?:today'?s|this video'?s|this episode'?s|our|my) (?:video |episode )?sponsors?\b/,
  /\bfor sponsoring\b/,
  /\b(?:is|are|kindly|proudly|generously) sponsoring\b/,
  /\bpartner(?:ed|ing) (?:up )?with\b/,
  /\bpaid (?:partnership|promotion)\b/,
  /\bsupport for (?:this|today'?s) \w+ comes from\b/,
];
/** What is said to get people to buy. `deal` ones are rarely said about anything else. */
export const OFFER: { deal?: true; words: RegExp }[] = [
  { deal: true, words: /\b(?:use|using|enter|with) (?:my |our |the |promo |discount |offer |coupon )*code\b(?! (?:like|from|to|that|which|in|for|and|with|as|is)\b)/ },
  { deal: true, words: /(?:\b\d+ ?%|\b\d+ percent|\bdollars?|\$\d+) (?:\w+ )?off\b/ },
  { deal: true, words: /\bat checkout\b/ },
  { deal: true, words: /\bfirst (?:\d[\d,]*|hundred|thousand|\w+ hundred) (?:people|of you|viewers|users|subscribers)\b/ },
  { deal: true, words: /\bmoney.back guarantee\b/ },
  { deal: true, words: /\bfree (?:trial|for (?:\d+|a|seven|thirty) (?:full )?(?:days?|weeks?|months?))\b|\b(?:\d+|seven|thirty).day (?:free )?trial\b/ },
  { words: /\b(?:link|links) (?:is |are |will be )?(?:down |right )?(?:in|below in) (?:the|my) (?:video )?description\b|\blink (?:is )?(?:down )?below\b/ },
  { words: /\b(?:click|hit|tap|use|follow) (?:on )?(?:the|my|that) link\b/ },
  { words: /\b(?:go|head|check them out|visit|over)(?: on)?(?: over)?(?: to| at)? (?:[\w-]+\.)+(?:com|org|net|io|co|gg|tv|ai|app)\b/ },
  { words: /\b(?:com|org|net|io|co|gg|tv|ai|app) ?(?:\/|slash )/ },
  { words: /\bscan (?:the|this|my) qr code\b/ },
  { words: /\bsign up (?:today|now|for|at|using)\b/ },
];
export const NOT_SPONSORED = /\b(?:not|isn'?t|wasn'?t|never|no|aren'?t|without)\b[^.?!]{0,30}$/;
const BACK = /\b(?:(?:now )?(?:let'?s |we can |we'?ll )?(?:get |jump |go |move )?back to (?:the|this|today'?s|our) (?:video|show|episode|story|build|topic)|with that (?:out of the way|said|being said)|on with the (?:video|show)|anyways?,? (?:back|let'?s))\b/;

/** Longest quiet stretch, in seconds, within one promotion. */
const GAP = 75;
const SHORTEST = 8;
const LONGEST = 240;

type Line = { from: number; at: number; until: number };
/** Everything said, as one text, with when each line of it is said. */
export type Speech = { text: string; lines: Line[] };

/** Reads captions in the form YouTube's player gets them. */
export function readCaptions(raw: string): Speech {
  const events = (JSON.parse(raw) as { events?: any[] }).events;
  let text = '';
  const lines: Line[] = [];
  for (const e of Array.isArray(events) ? events : []) {
    if (!Array.isArray(e?.segs) || !Number.isFinite(e.tStartMs)) continue;
    const said = e.segs.map((s: any) => String(s?.utf8 ?? '')).join('')
      .toLowerCase().replace(/[‘’]/g, "'").replace(/\[[^\]]*\]|♪/g, ' ').replace(/\s+/g, ' ').trim();
    if (!said) continue;
    lines.push({ from: text.length, at: e.tStartMs / 1000, until: (e.tStartMs + (Number(e.dDurationMs) || 0)) / 1000 });
    text += `${said} `;
  }
  // Automatic captions stay up after the next line starts.
  lines.forEach((l, i) => { if (lines[i + 1]) l.until = Math.max(l.at, Math.min(l.until, lines[i + 1].at)); });
  return { text, lines };
}

type Cue = { from: number; to: number; at: number; kind: number; sponsor: boolean; deal: boolean };

/** What is said during a part. */
export const saidDuring = ({ text, lines }: Speech, { start, end }: { start: number; end: number }) =>
  lines.map((l, i) => (l.until > start && l.at < end ? text.slice(l.from, lines[i + 1]?.from) : '')).join('');

export function guessParts({ text, lines }: Speech): Part[] {
  const lineAt = (from: number) => {
    let low = 0, high = lines.length - 1;
    while (low < high) { const mid = Math.ceil((low + high) / 2); if (lines[mid].from <= from) low = mid; else high = mid - 1; }
    return low;
  };
  const cues: Cue[] = [];
  const collect = (words: RegExp, kind: number, sponsor: boolean, deal: boolean) => {
    for (const m of text.matchAll(new RegExp(words, 'g'))) {
      if (sponsor && NOT_SPONSORED.test(text.slice(Math.max(0, m.index - 45), m.index))) continue;
      cues.push({ from: m.index, to: m.index + m[0].length, at: lines[lineAt(m.index)].at, kind, sponsor, deal });
    }
  };
  if (!lines.length) return [];
  SPONSOR.forEach((words, i) => collect(words, -1 - i, true, false));
  OFFER.forEach(({ words, deal }, i) => collect(words, i, false, deal === true));
  cues.sort((a, b) => a.from - b.from);

  const groups: Cue[][] = [];
  for (const c of cues) {
    const last = groups.at(-1);
    if (last && c.at - last.at(-1)!.at <= GAP && c.at - last[0].at <= LONGEST) last.push(c);
    else groups.push([c]);
  }
  return groups.flatMap((group): Part[] => {
    // It starts where the sponsor is named, unless an offer comes just before that.
    const named = group.findIndex(c => c.sponsor);
    const offers = new Set(group.filter(c => !c.sponsor).map(c => c.kind));
    const deals = new Set(group.filter(c => c.deal).map(c => c.kind));
    if (named >= 0 ? !offers.size : !(deals.size >= 2 && offers.size >= 3)) return [];
    const first = named > 0 && group[named].at - group[0].at > 20 ? group[named] : group[0];
    const last = group.filter(c => !c.sponsor || c === first).at(-1)!;

    // Back to the start of the sentence, if captions have sentences.
    let from = first.from;
    const sentence = Math.max(...['. ', '? ', '! '].map(p => text.lastIndexOf(p, first.from - 1)));
    if (sentence >= 0 && first.at - lines[lineAt(sentence + 2)].at <= 10) from = sentence + 2;
    const start = lines[lineAt(from)].at;

    // On to the end of the sentence, or to where they say they're getting back to it.
    let end = lines[lineAt(last.to)].until;
    const after = text.slice(last.to);
    const stop = after.search(/[.?!] /);
    if (stop >= 0) { const l = lines[lineAt(last.to + stop)]; if (l.until - end <= 10) end = Math.max(end, l.until); }
    const back = after.match(BACK);
    if (back) { const l = lines[lineAt(last.to + back.index!)]; if (l.at - end <= 20) end = Math.max(end, l.at); }
    return end - start >= SHORTEST && end - start <= LONGEST + 30 ? [{ start, end, length: 0, guess: true }] : [];
  });
}
