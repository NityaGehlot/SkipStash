# SkipStash

A browser extension that skips YouTube ads for you, and stashes the ones worth seeing later.

- **Skips ads** in Chrome, Edge and Brave. No account needed.
- **Stashes skipped ads** when you're signed in: title, picture, link and how often you've seen each one.
- **Sorts them by your interests** into "For you" and "Everything else".

> SkipStash skips ads by operating YouTube's own player. YouTube's terms don't allow bypassing ads, and
> YouTube changes its player often, so skipping can stop working until SkipStash is updated.

## Install it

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

Then add it to your browser:

1. Go to `chrome://extensions` (Edge: `edge://extensions`, Brave: `brave://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and pick the `dist` folder inside `SkipStash`.
4. Reload any YouTube tabs that are already open.

Skipping works right away. Stashing ads needs the next section.

## Turn on accounts

Accounts and stashed ads live in a Firebase project that you own. The free Spark plan is enough to start.

1. In the [Firebase console](https://console.firebase.google.com), create a project.
2. **Authentication** > Get started > Sign-in method > turn on **Email/Password**.
3. **Firestore Database** > Create database (production mode).
4. In Firestore's **Rules** tab, paste in everything from [`firestore.rules`](firestore.rules) and press **Publish**.
   This is what keeps each person's stash private, so don't skip it.
5. **Project settings** > Your apps > add a **Web app**, and copy the settings it shows into
   [`src/firebaseConfig.ts`](src/firebaseConfig.ts). They are safe to commit.
6. Run `npm run build` again, and press the reload arrow on SkipStash in the extensions page.

## Change the code

Run this while you work. It rebuilds whenever you save a file in `src`:

```bash
npm run watch
```

After a change, press the reload arrow on SkipStash in the extensions page, then reload YouTube. Changes to
`static` or `manifest.json` need `npm run build`.

| Where | What |
|---|---|
| `src/youtube/selectors.ts` | How SkipStash recognizes ads on YouTube's page |
| `src/youtube/skipper.ts` | Muting, skipping and giving the sound back |
| `src/topics.ts` | The interests and the words behind them |
| `src/background.ts`, `src/cloud.ts` | Accounts and saving |
| `src/popup.ts`, `src/interests.ts`, `src/ads.ts` | The popup and pages (their HTML and CSS are in `static`) |

### If ads stop being skipped or saved

YouTube has probably renamed something. While an ad plays, right-click the part SkipStash misses (such as the
Skip button), choose **Inspect**, and add its class name to the matching list in `src/youtube/selectors.ts`.

### Tests

```bash
npm test
```

The full set also tests the database rules and the extension in a real browser. It needs Java 21 or newer and,
the first time, `npx playwright install chromium`:

```bash
npm run test:all
```

These use an imitation of YouTube's player, so check a few real ads too after changing how skipping works.

See [PRIVACY.md](PRIVACY.md) for what is stored.
