// Runs on the SkipStash sign-up page and passes its messages to the extension and back.
// The background worker decides what the page is allowed to ask for.
window.addEventListener('message', async e => {
  if (e.source !== window || e.origin !== location.origin) return;
  if (e.data?.skipstash !== true || e.data.to !== 'extension') return;
  let reply: unknown;
  try {
    reply = await chrome.runtime.sendMessage(e.data.msg);
  } catch {
    reply = { error: 'SkipStash was updated. Reload this page and try again.' };
  }
  window.postMessage({ skipstash: true, to: 'page', id: e.data.id, reply: reply ?? { error: 'SkipStash didn’t accept that.' } }, location.origin);
});
