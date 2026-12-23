# Connecting Firebase (project owner only)

Do this once. It gives SkipStash a place to keep accounts and stashed ads. People who install SkipStash never see
any of this: they press **Create account** in the extension.

1. Go to the [Firebase console](https://console.firebase.google.com) and create a project named `SkipStash`.
   Google Analytics isn't needed.
2. Open **Authentication** > **Get started** > **Sign-in method** > **Email/Password**. Turn on the first switch
   and save. Leave "Email link" off. Then add **Google** as a second provider and turn it on.
3. Open **Firestore Database** > **Create database**. Pick the Standard edition, a location near you (it can't be
   changed later) and **production mode**.
4. In Firestore's **Rules** tab, replace everything with the contents of [`firestore.rules`](../firestore.rules)
   and press **Publish**. This is what keeps each person's stash private.
5. Open **Project settings** (the gear) > **General** > **Your apps**, press the web icon `</>`, name it
   `SkipStash` and register it. Hosting isn't needed.
6. Copy `apiKey`, `authDomain`, `projectId` and `appId` into [`src/firebaseConfig.ts`](../src/firebaseConfig.ts).
   These are safe to publish. Never commit a "service account" key.
7. In the repository on GitHub, open **Settings** > **Pages** and set **Source** to **GitHub Actions**. This hosts the
   sign-up page.
8. Back in Firebase, open **Authentication** > **Settings** > **Authorized domains** and add `nityagehlot.github.io`.
   Google sign-in is refused without it.
9. Push to `main`. The sign-up page and the download rebuild themselves in a few minutes.

Whenever `firestore.rules` changes in the repository, publish it again as in step 4.

For a copy under another GitHub account, change the page's address in `src/site.ts`, `manifest.json` and step 8.

## If something doesn't work

| What you see | Check |
|---|---|
| "Accounts aren't connected in this copy" | Step 6, then download SkipStash again |
| "Google sign-in isn't fully set up yet" | Step 8 |
| The sign-up page isn't found | Step 7 |
| "Accounts aren't fully set up yet" | Step 2 |
| "Your stash couldn't be opened", or the save switch won't turn off | Step 4 |
| No password reset email | The spam folder; it comes from `noreply@` your project's address |

The free Spark plan has daily limits. Usage is shown in the Firebase console.
