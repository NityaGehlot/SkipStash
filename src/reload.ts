// Runs inside YouTube's own page, where the player's functions can be reached.
// Reloads the video at the same spot to get past an ad's closing card, which ignores Skip presses made by extensions.
import { AD_PLAYING_CLASSES, PLAYER, RELOAD } from './youtube/selectors.ts';

type Player = HTMLElement & {
  getVideoData?: () => { video_id?: string; isLive?: boolean };
  getCurrentTime?: () => number;
  loadVideoById?: (id: string, startSeconds?: number) => void;
};
const findPlayer = () => document.querySelector<Player>(PLAYER);

let seen: { id?: string; time: number; live: boolean } | null = null; // the video, as last seen without an ad
setInterval(() => {
  const player = findPlayer();
  if (!player?.getVideoData || !player.getCurrentTime || AD_PLAYING_CLASSES.some(c => player.classList.contains(c))) return;
  const { video_id: id, isLive } = player.getVideoData();
  seen = { id, time: player.getCurrentTime(), live: isLive === true };
}, 250);

/** Reads a link's start time: 90, 90s or 1m30s. */
function linkTime(t: string | null): number | undefined {
  const m = t?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : undefined;
}

document.addEventListener(RELOAD, e => {
  const player = findPlayer();
  const page = new URLSearchParams(location.search);
  const id = page.get('v');
  const known = seen?.id === id ? seen : null;
  // Reloading would lose a playlist's place, or a live stream's.
  if (!player?.loadVideoById || location.pathname !== '/watch' || !id || page.has('list') || known?.live) return;
  player.loadVideoById(id, known && known.time > 1 ? known.time : linkTime(page.get('t')));
  e.preventDefault(); // tells content.ts it was done
});
