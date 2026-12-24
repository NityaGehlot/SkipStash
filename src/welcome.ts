// Opens once, right after SkipStash is installed.
import { $, linkToSite, openAccount, run, watchOldTabs } from './ui.ts';

linkToSite();
void watchOldTabs($('note'), count => {
  $('title').textContent = count ? 'One last step' : 'You’re all set';
  $('ready').hidden = count > 0;
});
void run(null, $('note'), async () => {
  const { email } = await openAccount(); // also follows signing in from here
  $('offer').hidden = email !== null;
  $('toAds').hidden = email === null;
});
