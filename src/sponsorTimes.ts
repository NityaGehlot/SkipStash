// Looks up which parts of a video are paid promotions, on SponsorBlock's public list (https://sponsor.ajay.app, CC BY-NC-SA 4.0).
const LIST = 'https://sponsor.ajay.app/api/skipSegments/';

/** A sponsored part, in seconds. `length` is how long the video was when it was marked, or 0 if that isn't known. */
export type Part = { start: number; end: number; length: number; /** Worked out from captions, so ask before skipping. */ guess?: boolean };

/** Picks one video's parts out of the answer, which covers every video whose code starts the same. */
export function readParts(answer: unknown, video: string): Part[] {
  if (!Array.isArray(answer)) return [];
  const segments = answer.find(v => v?.videoID === video)?.segments;
  if (!Array.isArray(segments)) return [];
  const parts = segments.flatMap((s: any): Part[] => {
    const [start, end] = Array.isArray(s?.segment) ? s.segment : [];
    if (s?.category !== 'sponsor' || (s.actionType ?? 'skip') !== 'skip') return [];
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 1) return [];
    return [{ start, end, length: Number.isFinite(s.videoDuration) ? s.videoDuration : 0 }];
  }).sort((a, b) => a.start - b.start);
  // Parts that touch become one, so there is one jump and one notice.
  return parts.reduce<Part[]>((all, p) => {
    const last = all.at(-1);
    if (last && p.start <= last.end + 0.5) last.end = Math.max(last.end, p.end);
    else all.push({ ...p });
    return all;
  }, []);
}

const known = new Map<string, Part[]>(); // only until the browser puts the worker to sleep

/** Only the first 4 characters of the video's code are sent. Many videos share them, so the list isn't told which one it is. */
export async function sponsorTimes(video: string): Promise<Part[]> {
  const kept = known.get(video);
  if (kept) return kept;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(video)));
  const code = [...digest.slice(0, 2)].map(b => b.toString(16).padStart(2, '0')).join('');
  const response = await fetch(`${LIST}${code}?category=sponsor&actionType=skip`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
  if (!response.ok && response.status !== 404) throw new Error(`SponsorBlock answered ${response.status}`);
  const parts = response.ok ? readParts(await response.json(), video) : []; // 404: none of those videos has any
  if (known.size > 50) known.clear();
  known.set(video, parts);
  return parts;
}
