# SkipStash

A browser extension that skips YouTube ads for you, on videos and in Shorts, and stashes the ones worth seeing later.

- **Skips ads on videos** in Chrome, Edge and Brave. No account needed.
- **Skips ads in YouTube Shorts** too, by removing them from the feed, so they never come up while you scroll.
- **Skips sponsored parts** inside videos, if you turn that on.
- **Stashes skipped video ads** when you're signed in: title, picture, link and how often you've seen each one.
- **Sorts them by your interests** into "For you" and "Everything else".

> SkipStash skips ads by operating YouTube's own player and taking ads out of videos and the Shorts feed. YouTube's terms don't allow bypassing ads, and
> YouTube changes its player often, so skipping can stop working until SkipStash is updated.

## Install it

### [⬇ Download SkipStash](https://github.com/NityaGehlot/SkipStash/releases/latest/download/SkipStash.zip)

1. Unzip the download and move the `SkipStash` folder somewhere it can stay, such as Documents. The extension
   stops working if the folder is moved or deleted.
2. Go to `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
3. Turn on **Developer mode**.
4. Choose **Load unpacked** and pick the `SkipStash` folder.
5. SkipStash opens a welcome page. If YouTube was already open, press **Refresh YouTube** there.

**To update**: when a new version is ready, SkipStash's icon shows a yellow **!**. Press it and choose **Update now**. The first time, pick your
`SkipStash` folder; SkipStash then replaces its own files there and restarts. After that, one press does it, though your browser may ask you to confirm.
Brave doesn't allow this, so the update page explains how to do it by hand there. If YouTube was open, press **Refresh YouTube** afterwards.

SkipStash looks for new versions once a day and whenever you open its popup, pages or website, and says so if there is one. Also, **Settings** → **About** has **Check for updates**.

Skipping works right away, on videos and in Shorts, with no account.

### Skip sponsored parts

Turn on **Settings** → **Skipping** → **Skip sponsored parts** to jump past paid promotions inside videos. A note says how much was skipped, with **Undo**. Each part is
skipped once, so you can go back to it. The times come from viewers, through [SponsorBlock](https://sponsor.ajay.app), and SkipStash jumps past them by itself.

If nobody has marked a video, SkipStash looks for a sponsor in its English captions. That's a guess, so it only shows a **Skip** button and leaves the choice to you. To read the captions, it
has YouTube's player load them for a moment, out of sight, then puts them back as they were. **Look for unmarked sponsors** in Settings turns this off, and also works on its own, without SponsorBlock.

### If YouTube warns you about ad blockers

Turn on **Settings** → **Skipping** → **Wait for the Skip button**, then press **Refresh YouTube** if SkipStash offers it. SkipStash then leaves ads in YouTube's page, instead of taking them out. Ads play as
normal until YouTube's own Skip button appears, and SkipStash moves them to their end. Ads without a Skip button play in full, and
an ad's closing card may show for a few seconds. With an account, ads can still be saved. YouTube can still notice that ads are cut short, so this makes a warning less likely, not impossible.
Ads in Shorts are still taken out. If the warnings go on, turn off **Skip ads in Shorts** too.

## Save the ads you skip

Press the SkipStash button in your browser's toolbar (it may be under the puzzle-piece icon), then:

1. **Create account** opens SkipStash's sign-up page. Continue with Google, or use your email. **Suggest a strong
   password** fills one in for you, and your browser will offer to save it.
2. Choose whether to save skipped ads, and pick what you're into: topics, your own keywords, and any advertisers to
   leave out.
3. Watch YouTube as usual. The first ad of a video shows for a moment so it can be saved, then the video carries on without
   the rest. In playlists and live streams, ads are removed without being saved. Shorts ads aren't saved either, because they're removed
   before their details load.

To look through them, press the SkipStash button and choose **My Ads**. Ads that match your interests are under
**For you**, the rest are under **Everything else**, and you can star, search, visit or delete any of them. **Show pictures** puts a picture from
each company's website on its ads instead of a color. SkipStash explains the permission it needs, then your browser asks for it, and you
can turn it off again in **Settings**. **Refresh** brings in ads
skipped since you opened the page.
Change what counts as a match under **Interests** at any time.

The **Save skipped ads** switch, in the SkipStash button's menu, at the top of **My Ads** and in **Settings**, turns saving off and on whenever
you like. When it's off, video ads are removed before they show, as in Shorts, and ads you've already saved stay in My Ads. Sign in on another computer to see the same ads there.

**My Ads** and **Interests** are at the top of every page, with **Settings** (the gear) beside your account button. **Settings** has the rest: skipping on videos and in Shorts, light or dark colors, company pictures, downloading
or deleting your ads, and your account, including signing out.

If YouTube is open when you change how ads are skipped or saved, SkipStash offers to refresh those tabs. Videos pick up where they were, and nothing is refreshed unless you press the button.

**Video sponsors** are saved too, when SkipStash skips a sponsored part. The company and its link come from the video's description, so nothing is saved if the description doesn't
make clear who it is. Which video it was isn't saved. **Save video sponsors** in Settings turns this off.

At the top of **My Ads**, choose **All**, **YouTube ads** or **Video sponsors**.

Every switch in **Settings** works by itself. The big switch in the SkipStash button's menu turns all skipping off, and back on as it was.

## Change the code

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) (the current LTS version).

```bash
git clone https://github.com/NityaGehlot/SkipStash.git
```

Open the `SkipStash` folder in Visual Studio Code, then in its terminal run:

```bash
npm install
```

```bash
npm run build
```

That makes a `dist` folder. Load it in your browser with the install steps above, picking `dist` instead of the
download. Remove the downloaded copy first, so two aren't running at once.

Run this while you work. It rebuilds whenever you save a file in `src` or `web`:

```bash
npm run watch
```

After a change, press the reload arrow on SkipStash in the extensions page, then reload YouTube. Changes to
`static` or `manifest.json` need `npm run build`. Pushing to `main` also refreshes the download and the sign-up page.

| Where | What |
|---|---|
| `src/youtube/selectors.ts` | How SkipStash recognizes ads on YouTube's page |
| `src/page.ts` | Decides whether anything runs inside YouTube's own page |
| `src/youtube/skipper.ts` | Muting, skipping and giving the sound back |
| `src/sponsorTimes.ts`, `src/youtube/sponsors.ts` | Looking up sponsored parts, and jumping past them |
| `src/captions.ts`, `src/youtube/guess.ts` | Reading a video's captions, and the phrases that give a sponsor away |
| `src/youtube/company.ts` | Telling who the sponsor is from the video's description |
| `src/pictures.ts` | Finds a company's picture on its website, once that's allowed |
| `src/dialog.ts` | The questions SkipStash asks before deleting, or before turning on pictures |
| `src/topics.ts`, `src/brands.ts` | The interests, and the words and brands behind them |
| `src/background.ts`, `src/cloud.ts` | Accounts and saving |
| `web/` | The sign-up page, published at <https://nityagehlot.github.io/SkipStash/> |
| `src/poster.ts` | The colored posters that saved ads are shown as |
| `src/bridge.ts` | Passes messages between the sign-up page and the extension |
| `src/popup.ts`, `src/interests.ts`, `src/ads.ts`, `src/settings.ts` | The popup and pages (their HTML, CSS, fonts and pictures are in `static`) |

Running your own copy? [Connect Firebase](docs/firebase-setup.md) once to turn on accounts.

### Announcing a new version

Raise the version in `manifest.json`, `package.json` and `web/version.json`, and put a line on what's new in the last one.
Also add the version at the top of its `releases`, which the update page shows as a timeline: for each change, a short title and a line on what people will notice. Everyone with an
older version is then told within about a day. The tests, and so publishing, fail if the versions differ.

### If ads stop being skipped or saved

YouTube has probably renamed something. While an ad plays, right-click the part SkipStash misses (such as the
Skip button), choose **Inspect**, and add its class name to the matching list in `src/youtube/selectors.ts`.
For Shorts, how ads are recognized is in `src/youtube/shorts.ts`, and for ads removed from videos, in `src/youtube/videoAds.ts`.

### Tests

```bash
npm test
```

The full set also tests the database rules and the extension in a real browser. It needs Java 21 or newer and,
the first time, `npx playwright install chromium`:

```bash
npm run test:all
```

These use an imitation of YouTube's player, so check a few real ads, and some Shorts, too after changing how skipping works.

See [PRIVACY.md](PRIVACY.md) for what is stored.

## Credits

Sponsor times come from [SponsorBlock](https://sponsor.ajay.app), used under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
That license doesn't allow commercial use, so selling SkipStash would need SponsorBlock's permission or this feature removed.
