# Privacy

**Signed out**, SkipStash stores only whether skipping is on. It doesn't read ad details.

**Signed in**, it stores in the Firebase project it was built with:

- your email address and login, handled by Firebase Authentication. With Google, that also includes your Google
  name and profile picture address
- whether saving skipped ads is on
- your interests, keywords and the advertisers you leave out
- each skipped video ad's advertiser, title, picture address, link, when it was first and last seen, and how often

When a sponsored part of a video is skipped, the company's name and its link from the video's description are saved in the same way. The video isn't. The link is the one the creator
gives out, so it can hint at whose video it was. **Save video sponsors** in Settings turns this off.

The sign-up page (hosted on GitHub Pages) passes your login to the extension and keeps nothing itself. If you let your
browser save your password, that is between you and your browser. While saving is off, ad details aren't read.

Ads waiting to be saved, and a copy of your interests, are also kept on your computer.

Ads in Shorts, and video ads that aren't being saved, are removed inside your browser, and nothing about them is stored.
YouTube's own page storage keeps one word, `skip`, `save` or `wait`, so that the first video knows right away what to do.

SkipStash does **not** record which videos or Shorts you watch. Matching ads to interests happens on your computer.
Only you can read your stash through SkipStash; whoever owns the Firebase project can also see its data in the
Firebase console. Pictures in My Ads load from wherever the advertiser or YouTube hosts them.

**Skipping sponsored parts** is off until you turn it on. While it's on, each video you open is looked up on
[SponsorBlock](https://sponsor.ajay.app). It gets the first 4 characters of a scrambled code of the video, which many videos share, so it isn't told which one you're
watching. It can see your IP address, as with any website. SkipStash doesn't store these lookups.
**Look for unmarked sponsors** finds sponsors in a video's captions, when the list has nothing on it or isn't used. That happens on your computer, and nothing about it is stored or sent to anyone. The captions themselves come from YouTube, as when you turn them on.

**Company pictures** are off until you turn them on, and your browser asks you first. While they're on, opening My Ads
makes your computer visit the web pages of your saved ads to find a picture, without cookies. Those companies can see that visit
and your IP address, as with any website, but not who you are or that it came from a saved ad. SkipStash uses the permission for
nothing else. The picture addresses are kept only on your computer, and turning pictures off removes them and the permission.

So that pages open quickly, your computer also keeps a copy of your saved ads, interests and email address. Signing out removes
your saved ads and email address from it.

Once a day, and whenever you open its popup, pages or website, SkipStash looks at a small public file on its website to see whether there is a newer version. Nothing about you
or your ads is sent. When you update, SkipStash downloads its new files from
there and writes them only into the folder you pick. The website is hosted by GitHub, which can see your IP address, as with any website.

You can delete single ads in My Ads. In Settings you can download or delete all of them, and delete your whole account.
