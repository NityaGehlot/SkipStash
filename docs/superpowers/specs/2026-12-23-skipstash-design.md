# SkipStash: skip YouTube ads, keep the ones worth seeing

Date: 2026-12-23.

## Intent
Ads interrupt videos, but some are worth a look later. SkipStash skips YouTube ads automatically and,
for people with an account, keeps a private collection of the skipped ads, sorted by their interests.
That collection is what separates it from existing ad skippers. It is for the owner and other people.

## Goals
- Skipping works in Chrome, Edge and Brave without an account, with an on/off switch in the popup.
- Email and password account. The collection follows the user between computers.
- Interests: 15 topics, own keywords, blocked advertisers.
- **Every ad is kept** (user's decision). Matches appear under "For you", the rest under "Everything else".
- Its own GitHub repository, editable in Visual Studio Code (user's decision).

## Non-goals
Firefox and Safari, phones, YouTube apps, banner and feed ads, AI matching, Chrome Web Store listing.

## Anti-goals
- Skipping, muting or speeding up the actual video.
- Opening an ad link the user did not click.
- Recording which videos someone watches, or saving anything while signed out.

## Constraints
- YouTube's terms prohibit bypassing ads and it changes its player often. All YouTube-specific
  selectors live in one file so repairs are small.
- Some ads expose only an advertiser name or a link. Missing fields are left out, never invented.
- YouTube is not reachable from the build environment. Automated tests use an imitation page; a check
  on real YouTube by the user is required before calling skipping proven.

## Approaches
| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Let the ad start, read its details, then skip it | An ad may flash briefly; its details can be saved |
| B | Block ad requests before they load | No flash, but there is nothing to save, and YouTube detects it more readily |
| C | A, with saved ads only on this computer | No login service, but no account and no syncing |

The user approved A as part of the overall design.

## Behavior
**Skipping.** While an ad plays: mute, read its details, press Skip if available, otherwise jump to the
end. Afterwards restore the user's own mute setting. Two ads in a row are two ads. If reading details
fails, skipping still happens.

**Saved ad.** Advertiser, title, picture, link, first seen, last seen, times seen, favorite. Repeats
combine into one entry. Links are the real destination with tracking removed when it can be found.
Only http and https links are kept.

**Interests.** Tech, Gaming, Fitness, Food, Travel, Fashion, Beauty, Finance, Education, Home, Cars,
Entertainment, Health, Pets, Business. Matching is whole-word keyword matching done on the computer.
It runs when the list is shown, so changing interests re-sorts older ads. Ads from blocked
advertisers are still skipped but not saved.

**My Ads page.** Tabs For you, Everything else, Favorites; search; topic filter; Visit, Favorite, Delete.

**Privacy.** Only the owner can read their ads. The user can delete all ads, or the whole account.

**Offline.** Up to 100 ads wait on the computer and are sent later, only to the account that saw them.

## Builder's calls
- TypeScript with esbuild, and Firebase for accounts and storage, as in the user's existing extension.
- A new Firebase project, separate from the fantasy football app. The user creates it (free plan).
- Installed by loading the built folder in the browser's extensions page.
