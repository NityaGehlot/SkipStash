// Opens once, right after SkipStash is installed.
import { $, linkToSite, watchOldTabs } from './ui.ts';

linkToSite();
void watchOldTabs($('note'), count => {
  $('title').textContent = count ? 'One last step' : 'You’re all set';
  $('ready').hidden = count > 0;
});
