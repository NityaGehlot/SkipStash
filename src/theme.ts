// Light, dark, or the same as the computer, as chosen in Settings. Loaded first on every page, so the right colors show from the start.
const passed = new URLSearchParams(location.search).get('theme'); // how the extension tells the sign-up page
if (passed) localStorage.setItem('theme', passed);

const computer = matchMedia('(prefers-color-scheme: dark)');
function apply() {
  const chosen = localStorage.getItem('theme');
  const dark = chosen === 'dark' || (chosen === 'system' && computer.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  window.dispatchEvent(new Event('themechange'));
}
apply();
window.addEventListener('storage', apply); // changed on another SkipStash page
computer.addEventListener('change', apply);
