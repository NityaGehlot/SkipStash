// Runs inside YouTube's own page, before anything else there. While SkipStash waits for the Skip button, ads are left in the page.
import { lastMode } from './mode.ts';
import './captions.ts';

if (lastMode() !== 'wait') {
  void import('./reload.ts');
  void import('./shorts.ts');
}
