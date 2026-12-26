// Everything SkipStash knows about how YouTube's page is built lives here.
// If skipping or saving stops working after a YouTube update, this is the file to fix:
// right-click the thing on a playing ad, choose Inspect, and add its class name to the matching list.

export const PLAYER = '#movie_player';
/** The event content.ts sends to reload.ts. */
export const RELOAD = 'skipstash:reload';
/** The events reload.ts sends to content.ts, to ask whether to take ads out: when none are being saved, and when they can't be. */
export const REMOVE = 'skipstash:remove';
export const REMOVE_UNSAVEABLE = 'skipstash:remove-unsaveable';
/** Where YouTube gets the description of a video, ads included, and where it keeps the first one. */
export const VIDEO_DESCRIPTION = /\/youtubei\/v1\/(player|get_watch)\b/;
export const VIDEO_FIRST_DESCRIPTION = 'ytInitialPlayerResponse';
/** The event shorts.ts sends to content.ts. */
export const SHORTS = 'skipstash:shorts';
/** Where YouTube gets the next Shorts from, and where it keeps the first ones. */
export const SHORTS_BATCH = '/youtubei/v1/reel/reel_watch_sequence';
export const SHORTS_FIRST_BATCH = 'ytInitialReelWatchSequenceResponse';
/** The events content.ts and captions.ts send each other. */
export const CAPTIONS = 'skipstash:captions';
export const CAPTIONS_ANSWER = 'skipstash:captions-answer';
/** The same, for a video's description. */
export const DESCRIPTION = 'skipstash:description';
export const DESCRIPTION_ANSWER = 'skipstash:description-answer';
/** Where YouTube's player gets captions from, and what it shows them in. */
export const CAPTION_TEXT = '/api/timedtext';
export const CAPTIONS_SHOWN = '.ytp-caption-window-container';
export const VIDEO = 'video';

/** The player has one of these classes while an ad is playing. */
export const AD_PLAYING_CLASSES = ['ad-showing', 'ad-interrupting'];

/** Used when none of the names below match: a button that says just this. */
export const SKIP_WORDS = /^skip( ads?)?$/i;
export const SKIP_BUTTON = ['.ytp-skip-ad-button', '.ytp-ad-skip-button-modern', '.ytp-ad-skip-button'].join(',');

/** Any part of the full-screen card that can follow an ad. Its class names are long and change, so match a piece. */
const CARD = '[class*="ytp-video-interstitial"]';

export const ADVERTISER = ['.ytp-ad-avatar-lockup-card__advertiser-name', '.ytp-ad-advertiser-name'];
export const TITLE = ['.ytp-ad-avatar-lockup-card__headline', '.ytp-flyout-cta-headline', '.ytp-ad-overlay-title', `${CARD}[class*="headline"]`, '[class*="ytp-ad-"][class*="headline"]'];
export const IMAGE = ['.ytp-ad-avatar__image', '.ytp-ad-avatar img', '.ytp-flyout-cta-icon', '.ytp-ad-overlay-image img', `${CARD} img`];
/** Buttons or text that show or point to the advertiser's site. */
export const LINK = [
  '.ytp-visit-advertiser-link',
  '.ytp-ad-visit-advertiser-button',
  '.ytp-ad-avatar-lockup-card__description',
  '.ytp-flyout-cta-description',
  '.ytp-ad-overlay-link',
  `${CARD}[class*="details"]`,
  '[class*="ytp-ad-details-line"]',
];
