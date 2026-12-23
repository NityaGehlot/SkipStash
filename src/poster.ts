// Each ad is shown as a small billboard: its headline set large, in a color that stays the same for that advertiser.
import { el } from './ui.ts';

export const COLORS = [
  ['#0b8043', '#fff1b3'], ['#ff8a66', '#3a120a'], ['#a9d8ff', '#0b2c4d'], ['#d3c4ff', '#2f1a5e'],
  ['#ffc933', '#3d2a00'], ['#b9e58a', '#1c3a06'], ['#25407a', '#dbe7ff'], ['#ffb9cf', '#5a0f2c'],
];

type Shown = { src: string; logo: boolean };
const shown = new Map<string, Shown>(); // so redrawing the list doesn't flicker

function put(box: HTMLElement, img: HTMLImageElement, logo: boolean) {
  box.querySelector('img')?.remove();
  box.classList.add('photo');
  box.classList.toggle('logo', logo);
  box.prepend(img);
}
const photo = (src: string) => el('img', { src, alt: '', referrerPolicy: 'no-referrer' });

/** Shows a picture already found since the page opened. */
export function showKnown(box: HTMLElement, link: string): boolean {
  const known = shown.get(link);
  if (known) put(box, photo(known.src), known.logo);
  return known !== undefined;
}

/** Puts the company's picture at the top of a poster: the first one that loads. The color stays if none does. */
export async function showPicture(box: HTMLElement, link: string, find: (link: string) => Promise<string[]>) {
  for (const src of await find(link)) {
    const img = photo(src);
    if (!(await img.decode().then(() => true, () => false))) continue;
    const { naturalWidth: w, naturalHeight: h } = img;
    if (w < 32 || h < 32) continue; // a tracking dot, or too small to look good
    const logo = w < 300 || h < 150;
    shown.set(link, { src, logo });
    return put(box, img, logo);
  }
}

export function poster(title: string, from: string, image?: string): HTMLElement {
  let n = 0;
  for (const c of from.toLowerCase()) n = (n * 31 + c.codePointAt(0)!) >>> 0;
  const [bg, fg] = COLORS[n % COLORS.length];
  const size = title.length <= 10 ? ' short' : title.length > 44 ? ' long' : '';
  const box = el('div', { className: `poster${size}` });
  box.style.setProperty('--bg', bg);
  box.style.setProperty('--fg', fg);
  if (image) {
    const img = el('img', { src: image, alt: '', referrerPolicy: 'no-referrer', loading: 'lazy' });
    img.onerror = () => img.remove();
    box.append(img);
  }
  box.append(el('h2', { textContent: title }));
  return box;
}
