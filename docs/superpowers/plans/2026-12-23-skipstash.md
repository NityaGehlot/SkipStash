# SkipStash Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome/Edge/Brave extension that skips YouTube ads and saves them to a private, interest-sorted collection.

**Architecture:** A content script on YouTube detects an ad, reads its details and skips it. It messages the background worker, which saves to Firestore if signed in. The popup and My Ads page are extension pages; matching is a pure function run at display time.

**Tech Stack:** Manifest V3, TypeScript, esbuild, Firebase 12 (Auth, Firestore lite), node:test with tsx, jsdom, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-skipstash-design.md`

## Global Constraints
- `minimum_chrome_version` 111; permissions `storage` only; hosts: `https://www.youtube.com/*` and the three Firebase hosts (`firestore`, `identitytoolkit`, `securetoken` under `googleapis.com`).
- No remote code. Ad text is rendered with `textContent`, never `innerHTML`.
- Never store the watched video's id, title or URL. Never save while signed out.
- Never touch playback unless the player shows an ad. Never open a link without a click.
- YouTube selectors appear only in `src/youtube/selectors.ts`.

## Review Focus
1. Ad ends while being skipped: the real video is never jumped or left muted. (Task 2)
2. User had already muted the video: it stays muted after the ad. (Task 2)
3. Ad with no title, link or picture: skipped, and saved only if it has an advertiser, title or link. (Tasks 1, 2)
4. Account switched while ads are queued: queued ads never reach the other account. (Task 4)
5. Keyword inside another word ("car" in "skincare"): no match. (Task 3)

## Shared types (`src/types.ts`, Task 1)
```ts
export type CapturedAd = { advertiser?: string; title?: string; image?: string; link?: string; seenAt: number };
export type SavedAd = Omit<CapturedAd, 'seenAt'> & { id: string; firstSeen: number; lastSeen: number; timesSeen: number; favorite: boolean };
export type Preferences = { topics: string[]; keywords: string[]; blocked: string[] };
```

### Task 1: Project setup and reading ad details
**Files:** Create `package.json`, `tsconfig.json`, `.gitignore`, `scripts/build.mjs`, `manifest.json`, `src/types.ts`, `src/youtube/selectors.ts`, `src/youtube/readAd.ts`, `src/links.ts`; Test `tests/readAd.test.ts`, `tests/links.test.ts`
**Interfaces (produces):** `readAd(player: Element, now: number): CapturedAd | null`; `cleanLink(raw: string): string | undefined`; scripts `npm test`, `npm run typecheck`, `npm run build` (writes `dist/`).

- [ ] Write failing tests: `cleanLink('https://www.googleadservices.com/pagead/aclk?adurl=https%3A%2F%2Facme.com%2Fshoes%3Futm_source%3Dx%26size%3D9')` is `https://acme.com/shoes?size=9`; `cleanLink('javascript:alert(1)')` is `undefined`; bare `acme.com` becomes `https://acme.com/`. `readAd` on a full fixture returns all fields; on an advertiser-only fixture omits the others; on an empty one returns `null`.
- [ ] Run `npm test`; expect failures for missing modules.
- [ ] Implement. Remove `utm_*`, `gclid`, `gbraid`, `wbraid`, `fbclid`. Pictures must be https.
- [ ] Run `npm test && npm run typecheck && npm run build`; expect all to pass. Commit.

### Task 2: Skipping
**Files:** Create `src/youtube/skipper.ts`, `src/content.ts`; Test `tests/skipper.test.ts`, `tests/e2e/skip.test.ts`
**Interfaces:** consumes `readAd`; produces `createSkipper(opts: { player: HTMLElement; enabled: () => boolean; onAd: (ad: CapturedAd) => void; now: () => number }): { check(): void; stop(): void }`; message `{ type: 'ad', ad: CapturedAd }`; `storage.local.enabled` (default true).

- [ ] Write failing tests: Skip button clicked when present; otherwise `currentTime` equals `duration`; nothing changes without an ad, when disabled, or when `duration` is `NaN`; previous mute state restored for both muted and unmuted; one `onAd` per ad across repeated checks and two for back-to-back ads; an exception in `readAd` still skips.
- [ ] Run; expect failures. Implement with a class observer on the player plus a 250 ms check while an ad shows. Retry the jump if Skip has no effect by the next check.
- [ ] Handle YouTube moving between videos without a page load: attach once to each player element.
- [ ] Playwright test: load `dist/` with `https://www.youtube.com/watch` answered by an imitation page; the ad ends, the main video's time is not jumped and mute is restored. Commit.

### Task 3: Interest matching
**Files:** Create `src/topics.ts`, `src/match.ts`; Test `tests/match.test.ts`
**Interfaces (produces):** `TOPICS: { id: string; label: string; words: string[] }[]` (the spec's 15); `matchAd(ad: SavedAd, prefs: Preferences): { forYou: boolean; topics: string[] }`; `isBlocked(ad: CapturedAd, blocked: string[]): boolean`.

- [ ] Write failing tests: "Acme Running Shoes" matches Fitness; "skincare" does not match Cars; own keyword "mechanical keyboard" matches ignoring case; no preferences means `forYou` false; blocking `acme` blocks advertiser "Acme" and link `shop.acme.com`, but not "Acmeville".
- [ ] Run; expect failures. Implement with whole-word, case-insensitive matching over advertiser, title and link host. Run; expect pass. Commit.

### Task 4: Accounts and saving
**Files:** Create `src/firebaseConfig.ts`, `src/store.ts`, `src/queue.ts`, `src/background.ts`, `firestore.rules`; Test `tests/store.test.ts`, `tests/queue.test.ts`, `tests/rules.test.ts`
**Interfaces (produces):** `adId(ad: CapturedAd): Promise<string>` (SHA-256 of lowercased advertiser, title and link host+path); `mergeAd(old: SavedAd | null, ad: CapturedAd, id: string): SavedAd`; `enqueue(uid: string, ad: CapturedAd)`, `drain(uid: string, save)`; messages `signUp`, `signIn`, `signOut`, `resetPassword`, `deleteAccount`, `status`, `listAds`, `setFavorite`, `deleteAd`, `deleteAll`, `getPrefs`, `setPrefs`. Replies are `{ ok: true, ... } | { error: string }` with plain-English errors.

- [ ] Write failing tests: same ad twice gives one entry with `timesSeen` 2, unchanged `firstSeen` and favorite kept; the queue drops the oldest past 100; `drain('bob')` leaves Alice's ads alone; a failed save stays queued.
- [ ] Write failing rules tests (Firebase emulator): owner can use `users/{uid}` and `users/{uid}/ads/{id}`; another user and a signed-out visitor cannot; unknown fields and non-http links are refused.
- [ ] Run; expect failures. Implement saving in a transaction; drain at startup, sign-in and after each successful save. Accept `ad` only from `https://www.youtube.com/`, everything else only from the extension's own pages.
- [ ] `deleteAccount` asks for the password again, deletes ads and preferences, then the login. Run all tests; expect pass. Commit.

### Task 5: Popup and interests
**Files:** Create `src/popup.html`, `src/popup.ts`, `src/interests.html`, `src/interests.ts`, `src/ui.css`; Test `tests/e2e/popup.test.ts`
**Interfaces:** consumes Task 4 messages, `TOPICS` and `storage.local.enabled`.

- [ ] Write failing Playwright tests: the switch works and persists signed out; signed out shows sign-up, sign-in and "Forgot password"; a wrong password shows a readable error; signed in shows My Ads and Interests; chosen topics, keywords and blocked advertisers survive a reload. Use the emulator.
- [ ] Implement; new accounts go straight to Interests. Run; expect pass. Commit.

### Task 6: My Ads page
**Files:** Create `src/ads.html`, `src/ads.ts`; Test `tests/e2e/ads.test.ts`
**Interfaces:** consumes `listAds`, `setFavorite`, `deleteAd`, `deleteAll`, `getPrefs`, `matchAd`.

- [ ] Write failing Playwright tests: each ad is under the right tab; changing interests re-sorts; search, topic filter, favorite and delete work; Visit opens the stored link with `noopener`; an ad titled `<img onerror=...>` shows as text; no picture shows a placeholder; no ads shows a helpful empty message; Delete all asks first.
- [ ] Implement, newest first. Run; expect pass. Commit.

### Task 7: Setup guide and real-YouTube check
**Files:** Create `README.md`, `PRIVACY.md`, `.vscode/extensions.json`; Modify `src/firebaseConfig.ts`

- [ ] README: clone, open in VS Code, `npm install`, `npm run build`, load `dist/` in the browser, reload after edits; create the Firebase project, turn on email sign-in, publish `firestore.rules`, paste in the config; how to repair `selectors.ts`.
- [ ] Follow the README from a fresh clone; expect a working build. Commit and push.
- [ ] The user checks real YouTube: a skippable ad, an unskippable ad, two in a row, sound afterwards, and the ads appearing in My Ads. Fix selectors as needed.
