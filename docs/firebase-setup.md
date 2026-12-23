# Connecting Firebase (project owner only)

Do this once. It gives SkipStash a place to keep accounts and stashed ads. People who install SkipStash never see
any of this: they press **Create account** in the extension.

1. Go to the [Firebase console](https://console.firebase.google.com) and create a project named `SkipStash`.
   Google Analytics isn't needed.
2. Open **Authentication** > **Get started** > **Sign-in method** > **Email/Password**. Turn on the first switch
   and save. Leave "Email link" off.
3. Open **Firestore Database** > **Create database**. Pick the Standard edition, a location near you (it can't be
   changed later) and **production mode**.
4. In Firestore's **Rules** tab, replace everything with the contents of [`firestore.rules`](../firestore.rules)
   and press **Publish**. This is what keeps each person's stash private.
5. Open **Project settings** (the gear) > **General** > **Your apps**, press the web icon `</>`, name it
   `SkipStash` and register it. Hosting isn't needed.
6. Copy `apiKey`, `authDomain`, `projectId` and `appId` into [`src/firebaseConfig.ts`](../src/firebaseConfig.ts).
   These are safe to publish. Never commit a "service account" key.
7. Push to `main`. The download rebuilds itself in a few minutes, now with accounts.

## If something doesn't work

| What you see | Check |
|---|---|
| "Accounts are coming soon" | Step 6, then download SkipStash again |
| "Accounts aren't fully set up yet" | Step 2 |
| "Your stash couldn't be opened" | Step 4 |
| No password reset email | The spam folder; it comes from `noreply@` your project's address |

The free Spark plan has daily limits. Usage is shown in the Firebase console.
