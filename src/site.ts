// The public sign-up page (built from web/). It lives on a normal website because browsers
// only offer to save passwords there, never inside an extension.
declare const __EMULATOR__: boolean; // set by scripts/build.mjs

export const SITE = __EMULATOR__ ? 'http://127.0.0.1:5050/SkipStash/' : 'https://nityagehlot.github.io/SkipStash/';

/** Always the newest version of the extension. */
export const DOWNLOAD = 'https://github.com/NityaGehlot/SkipStash/releases/latest/download/SkipStash.zip';
