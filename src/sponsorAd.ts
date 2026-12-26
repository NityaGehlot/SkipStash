// A video's sponsor is saved as an ad whose title says so, since that is all a saved ad has room for.
import type { CapturedAd } from './types.ts';

const MARK = 'Sponsor: ';
export const sponsorAd = (advertiser: string, link: string, seenAt: number): CapturedAd => ({ advertiser, title: MARK + advertiser, link, seenAt });
export const isSponsor = (ad: { advertiser?: string; title?: string }) => ad.advertiser !== undefined && ad.title === MARK + ad.advertiser;
