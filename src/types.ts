/** What we could read about an ad while it was on screen. Missing details are left out. */
export type CapturedAd = { advertiser?: string; title?: string; image?: string; link?: string; seenAt: number };

/** An ad in someone's stash. */
export type SavedAd = Omit<CapturedAd, 'seenAt'> & {
  id: string;
  firstSeen: number;
  lastSeen: number;
  timesSeen: number;
  favorite: boolean;
};

/** The copy of the saved ads kept on this computer. */
export type Stash = { uid: string; ads: SavedAd[] };

export type Preferences = { topics: string[]; keywords: string[]; blocked: string[]; /** Whether skipped ads are saved. */ saving: boolean };
