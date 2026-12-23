// Creating an account or signing in, in a tab of its own. ?signin shows the sign-in version.
import { $, ask, run, type Status } from './ui.ts';

const signingIn = new URLSearchParams(location.search).has('signin');
const email = $<HTMLInputElement>('email');
const password = $<HTMLInputElement>('password');

$('title').textContent = signingIn ? 'Welcome back' : 'Create your account';
$('intro').textContent = signingIn
  ? 'Sign in to see the ads you’ve stashed.'
  : 'SkipStash will keep the ads it skips, so you can look at the good ones later.';
$('submit').textContent = signingIn ? 'Sign in' : 'Create account';
$('step').hidden = $('rule').hidden = signingIn;
$('forgot').hidden = !signingIn;
password.autocomplete = signingIn ? 'current-password' : 'new-password';
$('otherText').textContent = signingIn ? 'New here?' : 'Already have an account?';
$('other').textContent = signingIn ? 'Create account' : 'Sign in';
$<HTMLAnchorElement>('other').href = signingIn ? 'account.html' : 'account.html?signin';

$('form').onsubmit = e => {
  e.preventDefault();
  void run($('submit'), $('note'), async () => {
    await ask({ type: signingIn ? 'signIn' : 'signUp', email: email.value, password: password.value });
    location.replace(signingIn ? 'ads.html' : 'interests.html?welcome');
  });
};
$('forgot').onclick = () =>
  run($('forgot'), $('note'), async () => {
    await ask({ type: 'resetPassword', email: email.value });
    return 'If that email has an account, a password reset link is on its way. Check your spam folder too.';
  });

void ask<Status>({ type: 'status' }).then(s => {
  if (s.email !== null) return location.replace('ads.html');
  $(s.configured ? 'account' : 'unavailable').hidden = false;
  email.focus();
});
