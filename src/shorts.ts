// Runs inside YouTube's own page. Shorts arrive in batches, first with the page and then while scrolling.
// Ads are taken out of each batch before YouTube shows it, so they never appear.
import { SHORTS, SHORTS_BATCH, SHORTS_FIRST_BATCH } from './youtube/selectors.ts';
import { withoutAds } from './youtube/shorts.ts';

/** Asks content.ts whether skipping is on. It says yes by cancelling the event. */
const skipping = () => !document.dispatchEvent(new CustomEvent(SHORTS, { cancelable: true }));

// Looked at when YouTube reads it rather than when the page sets it, since the setting may not be loaded before then.
let first: unknown;
let checked = false;
Object.defineProperty(window, SHORTS_FIRST_BATCH, {
  configurable: true,
  enumerable: true,
  set(value) {
    first = value;
    checked = false;
  },
  get() {
    if (!checked && typeof first === 'object' && first && skipping()) {
      first = withoutAds(first);
      checked = true;
    }
    return first;
  },
});

const realFetch = window.fetch;
window.fetch = async function (...args: Parameters<typeof fetch>) {
  const response = await realFetch.apply(this, args);
  try {
    const url = args[0] instanceof Request ? args[0].url : String(args[0]);
    if (!url.includes(SHORTS_BATCH) || !response.ok || !skipping()) return response;
    const batch = await response.clone().json();
    const kept = withoutAds(batch);
    if (kept === batch) return response;
    const { status, statusText, headers } = response;
    return Object.defineProperty(new Response(JSON.stringify(kept), { status, statusText, headers }), 'url', { value: response.url });
  } catch {
    return response; // Shorts must keep working whatever happens here
  }
};
