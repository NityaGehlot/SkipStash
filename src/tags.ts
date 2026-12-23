// A text box that turns each word or phrase into a tag you can remove.
import { el, icon } from './ui.ts';

export function tagInput(input: HTMLInputElement) {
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
      };
      input.before(tag);
    }
  }
  /** Takes whatever is typed, split at commas. */
  function take() {
    for (const word of input.value.split(',').map(w => w.trim())) {
      if (word && !words.some(w => w.toLowerCase() === word.toLowerCase())) words.push(word);
    }
    input.value = '';
    draw();
  }
  input.onkeydown = e => {
    if ((e.key === 'Enter' && input.value.trim()) || e.key === ',') {
      e.preventDefault();
      take();
    } else if (e.key === 'Enter') {
      e.preventDefault(); // an empty box shouldn't submit the form
    } else if (e.key === 'Backspace' && !input.value && words.length) {
      words.pop();
      draw();
    }
  };
  box.onclick = e => { if (e.target === box) input.focus(); };

  return {
    /** Includes anything typed but not yet entered. */
    get: () => { take(); return words; },
    set: (list: string[]) => { words = [...list]; draw(); },
  };
}
