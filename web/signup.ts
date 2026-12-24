// The public sign-up page. ?signin shows signing in, ?delete closes a Google account.
import { suggestPassword } from '../src/password.ts';
import { poster } from '../src/poster.ts';
import { $, el, run, updateAlert } from '../src/ui.ts';
import { findExtension, findUpdate, tell } from './extension.ts';
import { askGoogle } from './google.ts';

const options = new URLSearchParams(location.search);
const signingIn = options.has('signin');
const email = $<HTMLInputElement>('email');
const password = $<HTMLInputElement>('password');
const note = $('note');

const SECTIONS = ['missing', 'account', 'done', 'delete', 'gone'];
const showOnly = (id: string) => SECTIONS.forEach(s => ($(s).hidden = s !== id));

$('title').textContent = signingIn ? 'Welcome back' : 'Create your account';
$('intro').textContent = signingIn
  ? 'Sign in to see the ads you’ve stashed.'
  : 'SkipStash will keep the video ads it skips, so you can look at the good ones later.';
$('submit').textContent = signingIn ? 'Sign in' : 'Create account';
$('step').hidden = $('rule').hidden = $('suggest').hidden = signingIn;
$('forgot').hidden = !signingIn;
password.autocomplete = signingIn ? 'current-password' : 'new-password';
$('otherText').textContent = signingIn ? 'New here?' : 'Already have an account?';
$('other').textContent = signingIn ? 'Create account' : 'Sign in';
$<HTMLAnchorElement>('other').href = signingIn ? './' : './?signin';

function reveal(visible: boolean) {
  password.type = visible ? 'text' : 'password';
  $('show').textContent = visible ? 'Hide' : 'Show';
}
$('show').onclick = () => reveal(password.type === 'password');
$('suggest').onclick = () => {
  password.value = suggestPassword();
  reveal(true);
  $('rule').textContent = 'Your browser will offer to save this when you create your account.';
};

// Made-up ads, to show what a stash looks like. Each column holds its ads twice, so it can scroll round without a gap.
const WALL = [
  [['Socks that stay up', 'fashion'], ['Pasta night, sorted', 'food'], ['Trail shoes for muddy people', 'fitness'], ['A quieter keyboard', 'tech'], ['Hoop', 'sports'], ['The two-minute budget', 'finance']],
  [['Kayak', 'travel'], ['Lipstick that lasts lunch', 'beauty'], ['Burger night, every Friday', 'food'], ['Rex', 'pets'], ['Movie night, delivered', 'entertainment'], ['A sofa worth napping on', 'home']],
  [['Learn guitar in 30 days', 'education'], ['Stack', 'food'], ['Moss', 'wellness'], ['Weekend flights from $49', 'travel'], ['Small cars, big trips', 'cars'], ['One more level', 'gaming']],
];
$('wall').append(...WALL.map(ads => el('div', {}, ...[...ads, ...ads].map(([title, topic]) => {
  const card = poster(title, title);
  card.append(el('img', { src: `topics/${topic}.webp`, alt: '' }));
  return card;
}))));

const goOn = (to: 'interests' | 'ads') => tell({ type: 'continue', to });

function finished(to: 'interests' | 'ads', text: string) {
  $('doneText').textContent = text;
  $('continue').textContent = to === 'interests' ? 'Choose my interests' : 'See my ads';
  $('continue').onclick = () => run($('continue'), note, () => goOn(to));
  showOnly('done');
}

/** Asks the browser to show its "save password?" prompt. */
function offerToSave(id: string, secret: string) {
  const Credential = (window as any).PasswordCredential;
  if (!Credential || !navigator.credentials) return;
  navigator.credentials.store(new Credential({ id, password: secret })).catch(() => undefined);
}

$('form').onsubmit = e => {
  e.preventDefault();
  const login = { email: email.value.trim(), password: password.value };
  reveal(false); // password managers look for a hidden field
  void run($('submit'), note, async () => {
    await tell({ type: signingIn ? 'signIn' : 'signUp', ...login });
    if (signingIn) return goOn('ads');
    offerToSave(login.email, login.password);
    // Stay on this page, because the save prompt disappears when the tab moves on.
    finished('interests', 'If your browser offers to save your password, choose Save so you don’t have to remember it.');
  });
};
$('google').onclick = () =>
  run($('google'), note, async () => {
    const { token, isNew } = await askGoogle();
    await tell({ type: 'signInGoogle', token });
    await goOn(isNew ? 'interests' : 'ads');
  });
$('forgot').onclick = () =>
  run($('forgot'), note, async () => {
    await tell({ type: 'resetPassword', email: email.value });
    return 'If that email has an account, a password reset link is on its way. Check your spam folder too.';
  });
$('confirmDelete').onclick = () =>
  run($('confirmDelete'), note, async () => {
    const { token } = await askGoogle(true);
    await tell({ type: 'deleteGoogleAccount', token });
    showOnly('gone');
  });

void findExtension().then(found => {
  if (!found) return showOnly('missing');
  void findUpdate().then(update => updateAlert(update, () => run(null, note, () => tell({ type: 'openUpdate' }))));
  if (options.has('delete') && found.signedIn) return showOnly('delete');
  if (found.signedIn) {
    $('signOut').hidden = false;
    $('signOut').onclick = () => run($('signOut'), note, async () => { await tell({ type: 'signOut' }); location.reload(); });
    return finished('ads', 'You’re already signed in to SkipStash.');
  }
  showOnly('account');
  email.focus();
});
