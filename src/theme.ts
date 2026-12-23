// Light or dark, as chosen with the moon button. Loaded first on every page, so the right colors show from the start.
const passed = new URLSearchParams(location.search).get('theme'); // how the extension tells the sign-up page
if (passed) localStorage.setItem('theme', passed);

function apply() {
  const dark = localStorage.getItem('theme') === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.getElementById('theme')?.setAttribute('aria-pressed', String(dark));
  window.dispatchEvent(new Event('themechange'));
}
apply();
window.addEventListener('storage', apply); // changed on another SkipStash page
document.addEventListener('DOMContentLoaded', () => {
  apply();
  document.getElementById('theme')?.addEventListener('click', () => {
    localStorage.setItem('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    apply();
  });
});
