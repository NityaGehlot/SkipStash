import { TOPICS } from './topics.ts';
import type { Preferences } from './types.ts';
import { $, ask, el, linkToSite, openAccount, run, savingSwitch } from './ui.ts';

const keywords = $<HTMLTextAreaElement>('keywords');
const blocked = $<HTMLTextAreaElement>('blocked');
const boxes = TOPICS.map(t => el('input', { type: 'checkbox', value: t.id }));
$('topics').append(...TOPICS.map((t, i) => el('label', {}, boxes[i], t.label)));

// Straight after creating an account, this page is the second and last step.
const welcome = new URLSearchParams(location.search).has('welcome');
$('step').hidden = $('later').hidden = !welcome;
$('closeForm').hidden = welcome;
if (welcome) {
  $('title').textContent = 'What are you into?';
  $('save').textContent = 'Save and see my ads';
}

let deleting = false;

const lines = (text: string) => text.split(/[\n,]/);

async function load() {
  const { prefs } = await ask<{ prefs: Preferences }>({ type: 'getPrefs' });
  boxes.forEach(b => (b.checked = prefs.topics.includes(b.value)));
  keywords.value = prefs.keywords.join('\n');
  blocked.value = prefs.blocked.join('\n');
}

$('form').onsubmit = e => {
  e.preventDefault();
  void run($('save'), $('saved'), async () => {
    const prefs = { topics: boxes.filter(b => b.checked).map(b => b.value), keywords: lines(keywords.value), blocked: lines(blocked.value) };
    await ask({ type: 'setPrefs', prefs });
    if (welcome) return location.assign('ads.html');
    return 'Saved';
  });
};

$('closeForm').onsubmit = e => {
  e.preventDefault();
  if (!confirm('Delete your account and every stashed ad? This can’t be undone.')) return;
  void run($('close'), $('closeNote'), async () => {
    deleting = true; // stay here to confirm, rather than reloading as signed out
    try {
      await ask({ type: 'deleteAccount', password: $<HTMLInputElement>('password').value });
    } catch (e) {
      deleting = false;
      throw e;
    }
    $('signedIn').hidden = true;
    $('gone').hidden = false;
  });
};

void (async () => {
  linkToSite();
  const { email, hasPassword } = await openAccount(() => deleting);
  $('signedOut').hidden = email !== null;
  if (email === null) return;
  $('withPassword').hidden = !hasPassword;
  $('withGoogle').hidden = hasPassword;
  $('signedIn').hidden = false;
  void run(null, $('savingNote'), () => savingSwitch($('saving'), $('savingNote')));
  // The form appears only once loaded, so early edits or a failed load can't overwrite saved interests.
  await run(null, $('loading'), async () => {
    await load();
    $('form').hidden = false;
  });
})();
