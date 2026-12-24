// A text box that turns each word or phrase into a tag you can remove.
import { el, icon } from './ui.ts';

export function tagInput(input: HTMLInputElement, changed: () => void) {
  const box = input.parentElement!;
  let words: string[] = [];

  function draw() {
    box.querySelectorAll('button').forEach(b => b.remove());
    for (const word of words) {
      const tag = el('button', { type: 'button', ariaLabel: `Remove ${word}` }, word, icon('remove'));
      tag.onclick = () => {
        words = words.filter(w => w !== word);
        draw();
        input.focus();
        changed();
      };
      input.before(tag);
    }
  }
  /** Takes whatever is typed, split at commas. */
  function take() {
    const before = words.length;
    for (const word of input.value.split(',').map(w => w.trim())) {
      if (word && !words.some(w => w.toLowerCase() === word.toLowerCase())) words.push(word);
    }
    input.value = '';
    draw();
    if (words.length > before) changed();
  }
  input.onkeydown = e => {
    if ((e.key === 'Enter' && input.value.trim()) || e.key === ',') {
      e.preventDefault();
      take();
    } else if (e.key === 'Enter') {
      e.preventDefault(); // an empty box has nothing to add
    } else if (e.key === 'Backspace' && !input.value && words.length) {
      words.pop();
      draw();
      changed();
    }
  };
  // A word typed without Enter isn't lost. Not when a tag is pressed, since redrawing the tags would swallow the press.
  input.onblur = e => { if (input.value.trim() && !box.contains(e.relatedTarget as Node | null)) take(); };
  box.onclick = e => { if (e.target === box) input.focus(); };

  return {
    get: () => words,
    set: (list: string[]) => { words = [...list]; draw(); },
  };
}
