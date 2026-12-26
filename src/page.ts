// Runs inside YouTube's own page, before anything else there. While SkipStash waits for the Skip button, nothing in the page is changed.
import { lastMode } from './mode.ts';

if (lastMode() !== 'wait') {
  void import('./reload.ts');
  void import('./shorts.ts');
}
