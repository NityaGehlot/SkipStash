// Each ad is shown as a small billboard: its headline set large, in a color that stays the same for that advertiser.
import { el } from './ui.ts';

export const COLORS = [
  ['#0b8043', '#fff1b3'], ['#ff8a66', '#3a120a'], ['#a9d8ff', '#0b2c4d'], ['#d3c4ff', '#2f1a5e'],
  ['#ffc933', '#3d2a00'], ['#b9e58a', '#1c3a06'], ['#25407a', '#dbe7ff'], ['#ffb9cf', '#5a0f2c'],
];

/** How a picture sits in its box: a small logo gets room around it, and an unusually tall or wide picture is shown whole. */
type Fit = 'logo' | 'whole' | 'fill';
type Shown = { src: string; fit: Fit };
const BOX = 1200 / 630; // the shape companies are asked to make these pictures in, and that of the box in ui.css
function fitOf(w: number, h: number): Fit {
  if (w < 300 || h < 150) return 'logo';
  return Math.abs(w / h / BOX - 1) < 0.08 ? 'fill' : 'whole';
}
const shown = new Map<string, Shown>(); // so redrawing the list doesn't flicker

function put(box: HTMLElement, img: HTMLImageElement, fit: Fit) {
  box.querySelector('img')?.remove();
  box.classList.add('photo');
  for (const f of ['logo', 'whole']) box.classList.toggle(f, f === fit);
  box.prepend(img);
}
const photo = (src: string) => el('img', { src, alt: '', referrerPolicy: 'no-referrer' });

/** Shows a picture already found since the page opened. */
export function showKnown(box: HTMLElement, link: string): boolean {
  const known = shown.get(link);
  if (known) put(box, photo(known.src), known.fit);
  return known !== undefined;
}

/** Puts the company's picture at the top of a poster: the first one that loads. The color stays if none does. */
export async function showPicture(box: HTMLElement, link: string, find: (link: string) => Promise<string[]>) {
  for (const src of await find(link)) {
    const img = photo(src);
    if (!(await img.decode().then(() => true, () => false))) continue;
    const { naturalWidth: w, naturalHeight: h } = img;
    if (w < 32 || h < 32) continue; // a tracking dot, or too small to look good
    const fit = fitOf(w, h);
    shown.set(link, { src, fit });
    return put(box, img, fit);
  }
}

/** Widths of the lettering, from wide to narrow: the largest each is set, and the smallest before trying the next. In % of the poster's width. */
const WIDTHS = [
  { stretch: 125, name: 'expanded', most: 15, least: 11 }, { stretch: 87.5, name: 'semi-condensed', most: 10.5, least: 8.6 },
  { stretch: 75, name: 'condensed', most: 9, least: 7.4 }, { stretch: 62.5, name: 'extra-condensed', most: 8, least: 6.4 },
] as const;
const ROOM = 98;
const FONT = '850 100px Anybody';
const pen = document.createElement('canvas').getContext('2d')!;
let fontReady = false;
const font = document.fonts.load(FONT).then(() => { fontReady = true; });

/** Sets a headline as large as fits on one line. One too long to read that way takes more lines, broken only between words. */
function fitLine(h2: HTMLElement, title: string) {
  const set = ({ stretch, name, most }: (typeof WIDTHS)[number], text: string[]) => {
    pen.font = FONT;
    pen.fontStretch = name;
    const size = Math.min(most, (ROOM * 100) / Math.max(...text.map(t => pen.measureText(t).width)));
    h2.style.setProperty('--size', `${size.toFixed(2)}cqi`);
    h2.style.setProperty('--stretch', `${stretch}%`);
    return size;
  };
  if (WIDTHS.some(w => set(w, [title]) >= w.least)) return h2.classList.add('line');
  set({ ...WIDTHS[2], most: 7.6 } as unknown as (typeof WIDTHS)[number], title.split(/\s+/));
}

export function poster(title: string, from: string, image?: string): HTMLElement {
  let n = 0;
  for (const c of from.toLowerCase()) n = (n * 31 + c.codePointAt(0)!) >>> 0;
  const [bg, fg] = COLORS[n % COLORS.length];
  const box = el('div', { className: 'poster' });
  box.style.setProperty('--bg', bg);
  box.style.setProperty('--fg', fg);
  if (image) {
    const img = el('img', { src: image, alt: '', referrerPolicy: 'no-referrer', loading: 'lazy' });
    img.onerror = () => img.remove();
    box.append(img);
  }
  const h2 = el('h2', { textContent: title });
  if (fontReady) fitLine(h2, title);
  else void font.then(() => fitLine(h2, title));
  box.append(h2);
  return box;
}
