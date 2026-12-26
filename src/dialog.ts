// SkipStash's own questions, in place of the browser's plain boxes.
import { allowPictures } from './pictures.ts';
import { el } from './ui.ts';

/** Asks a question. `go` runs straight from the click, and its result is passed on; null means Cancel. */
function question<T>(title: string, body: Node[], yes: { label: string; danger?: boolean }, go: () => T): Promise<T | null> {
  return new Promise(done => {
    let answer: T | null = null;
    const accept = el('button', { type: 'button', className: yes.danger ? 'primary bad' : 'primary', textContent: yes.label });
    const cancel = el('button', { type: 'button', textContent: 'Cancel', autofocus: true }); // so Enter never deletes by surprise
    const box = el('dialog', { className: 'question' }, el('h2', { id: 'question', textContent: title }), ...body, el('div', { className: 'pairs' }, accept, cancel));
    box.setAttribute('aria-labelledby', 'question');
    accept.onclick = () => { answer = go(); box.close(); };
    cancel.onclick = () => box.close();
    box.onclick = e => { // a press outside the box cancels
      const { left, right, top, bottom } = box.getBoundingClientRect();
      if (e.target === box && (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom)) box.close();
    };
    box.onclose = () => { box.remove(); done(answer); };
    document.body.append(box);
    box.showModal();
  });
}

/** Makes sure about something that can't be undone. */
export const confirmDelete = async (title: string, detail: string, label: string) =>
  (await question(title, [el('p', { textContent: detail })], { label, danger: true }, () => true)) === true;

/** Explains where sponsor times come from, before anything is asked of anyone. */
export const explainSponsors = async (guess: boolean, save: boolean) => (await question('Skip sponsored parts?', [
  el('p', { textContent: 'SkipStash can jump past paid promotions inside videos. It uses SponsorBlock, a free list where viewers mark when they start and end.' }),
  el('ul', {},
    el('li', { textContent: 'For each video you open, SponsorBlock gets a short code that many videos share, not the video itself' }),
    el('li', { textContent: 'It can see your internet address, as any website can' }),
    ...(save ? [el('li', { textContent: 'If you’re signed in, the sponsor’s name and link are saved to My Ads' })] : []),
    ...(guess ? [el('li', { textContent: 'If nobody has marked a video, SkipStash checks its captions on your computer, and asks before skipping' })] : [])),
  el('p', { className: 'hint', textContent: 'Promotions help pay the people who make videos. You can press Undo to watch one, or turn this off in Settings.' }),
], { label: 'Turn on' }, () => true)) === true;

/** Turns company pictures on, after explaining the browser's own question, whose words no extension can change. */
export async function explainPictures(): Promise<'on' | 'refused' | 'cancelled'> {
  const answer = await question('Your browser will ask you to confirm', [
    el('p', { textContent: 'It will say SkipStash could “read and change all your data on all websites”. Browsers use that same sentence for every extension that needs to load something from any website.' }),
    el('p', { textContent: 'What SkipStash does with it:' }),
    el('ul', {},
      el('li', { textContent: 'Opens the web pages of your saved ads to find a picture' }),
      el('li', { textContent: 'Never looks at the websites you visit' }),
      el('li', { textContent: 'Never changes anything on them' })),
    el('p', { className: 'hint', textContent: 'Turning pictures off in Settings takes the permission away again.' }),
  ], { label: 'Continue' }, allowPictures);
  return answer === null ? 'cancelled' : answer ? 'on' : 'refused';
}
