// Runs inside YouTube's own page, before anything else there. While SkipStash waits for the Skip button, ads are left in the page.
import { lastMode } from './mode.ts';
import './captions.ts';

const { mode, shorts } = lastMode();
if (mode !== 'wait') void import('./reload.ts');
if (mode !== 'wait' || shorts) void import('./shorts.ts');
