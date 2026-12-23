// Turns whatever an ad shows as its link into a clean, safe web address.

const TRACKING = /^(utm_.*|gclid|gbraid|wbraid|fbclid)$/i;
const TRACKER = /(^|\.)(googleadservices\.com|doubleclick\.net)$/;
const AD_REDIRECT = /(^|\.)(googleadservices\.com|doubleclick\.net|youtube\.com|google\.com)$/;
const BARE_DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:[/?#]\S*)?$/i;

export function cleanLink(raw: string, depth = 0): string | undefined {
  const text = raw.trim();
  if (!text || depth > 3) return undefined;
  let url: URL;
  try {
    url = text.startsWith('/') ? new URL(text, 'https://www.youtube.com') : new URL(BARE_DOMAIN.test(text) ? `https://${text}` : text);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;

  if (AD_REDIRECT.test(url.hostname)) {
    const target = url.searchParams.get('adurl') || url.searchParams.get('q');
    if (target) return cleanLink(target, depth + 1);
    // A tracking hop we can't see through: opening it would count as clicking the ad.
    if (TRACKER.test(url.hostname) || /\/(aclk|pcs\/click|redirect)/.test(url.pathname)) return undefined;
  }
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  return url.href;
}
