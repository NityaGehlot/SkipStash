// No 0, O, 1, l or I, which are easy to mix up when copying by hand.
const LETTERS = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCharacter(): string {
  const limit = 256 - (256 % LETTERS.length); // throw away the uneven end, so every character is equally likely
  for (;;) {
    const [n] = crypto.getRandomValues(new Uint8Array(1));
    if (n < limit) return LETTERS[n % LETTERS.length];
  }
}

/** A strong password in readable groups, such as "k7RmX-p2vTq-Wd9Hn-c4JsY". */
export function suggestPassword(): string {
  for (;;) {
    const groups = Array.from({ length: 4 }, () => Array.from({ length: 5 }, randomCharacter).join(''));
    const password = groups.join('-');
    if (/[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password)) return password;
  }
}
