# Privacy

**Signed out**, SkipStash stores only whether skipping is on. It doesn't read ad details.

**Signed in**, it stores in the Firebase project it was built with:

- your email address and login, handled by Firebase Authentication. With Google, that also includes your Google
  name and profile picture address
- whether saving skipped ads is on
- your interests, keywords and the advertisers you leave out
- each skipped video ad's advertiser, title, picture address, link, when it was first and last seen, and how often

The sign-up page (hosted on GitHub Pages) passes your login to the extension and keeps nothing itself. If you let your
browser save your password, that is between you and your browser. While saving is off, ad details aren't read.

For problem reports, SkipStash keeps on your computer what became of the last 20 ads (such as saved or failed) and the names
of the page parts it couldn't read, never an ad's words or your videos. It is only shared if you copy it from My Ads and send it.

Ads waiting to be saved, and a copy of your interests, are also kept on your computer.

Ads in Shorts are removed inside your browser, and nothing about them is stored.

SkipStash does **not** record which videos or Shorts you watch. Matching ads to interests happens on your computer.
Only you can read your stash through SkipStash; whoever owns the Firebase project can also see its data in the
Firebase console. Pictures in My Ads load from wherever the advertiser or YouTube hosts them.

You can delete single ads or all of them in My Ads, and your whole account at the bottom of Interests.
