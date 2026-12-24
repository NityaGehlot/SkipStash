// The update page. Puts the newest version's files into the folder the browser loads SkipStash from, then restarts SkipStash.
// The person picks that folder once; the browser remembers it.
import { DOWNLOAD, SITE } from './site.ts';
import { $, ask, run, watchOldTabs } from './ui.ts';
import { pendingUpdate, readFiles, type Update } from './update.ts';

const installed = chrome.runtime.getManifest().version;
const note = $('note');
const show = (id: 'checking' | 'ready' | 'done' | 'newest' | 'failed') => {
  for (const other of ['checking', 'ready', 'done', 'newest', 'failed']) $(other).hidden = other !== id;
  $('byHand').hidden = id !== 'ready';
  document.body.classList.toggle('current', id === 'done' || id === 'newest');
  document.body.classList.toggle('arrived', id === 'done');
};
/** The big version number, and the versions at either end of the timeline. */
function draw(number: string, from = '', to = '') {
  $('number').textContent = number;
  $('from').textContent = from;
  $('to').textContent = to;
}
function showNews(news: string) {
  for (const p of document.querySelectorAll<HTMLElement>('.news')) p.textContent = news;
  for (const card of document.querySelectorAll<HTMLElement>('.fresh')) card.hidden = !news;
}

/** The browser's own small database, the only place that can remember a folder. */
function folders<T>(work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, failed) => {
    const opening = indexedDB.open('update', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('folders');
    opening.onerror = () => failed(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      try {
        const request = work(db.transaction('folders', 'readwrite').objectStore('folders'));
        request.onsuccess = () => done(request.result);
        request.onerror = () => failed(request.error);
      } catch (e) {
        failed(e);
      } finally {
        db.close(); // once the work above is finished
      }
    };
  });
}
const remembered = () => folders<Folder | undefined>(s => s.get('skipstash')).catch(() => undefined);
const remember = (folder: Folder) => folders(s => s.put(folder, 'skipstash')).catch(() => undefined);
const forget = () => folders(s => s.delete('skipstash')).catch(() => undefined);

type Asking = { mode: 'readwrite' };
type Folder = FileSystemDirectoryHandle & { queryPermission(a: Asking): Promise<PermissionState>; requestPermission(a: Asking): Promise<PermissionState> };
const picker = (window as { showDirectoryPicker?: (options: object) => Promise<Folder> }).showDirectoryPicker;

const WRONG_FOLDER = 'That isn’t the folder your browser uses for SkipStash. Press “Which folder is it?” to see where it is.';

/** Makes sure this is the very folder the browser loads SkipStash from, and not, say, a second copy. */
async function isOurs(folder: Folder): Promise<boolean> {
  const NAME = 'update-check.txt';
  try {
    const manifest = JSON.parse(await (await (await folder.getFileHandle('manifest.json')).getFile()).text());
    if (manifest.name !== chrome.runtime.getManifest().name) return false;
  } catch {
    return false;
  }
  const mark = crypto.randomUUID();
  await write(folder, NAME, new TextEncoder().encode(mark));
  try {
    return (await (await fetch(chrome.runtime.getURL(NAME), { cache: 'no-store' })).text()) === mark;
  } catch {
    return false;
  } finally {
    await folder.removeEntry(NAME).catch(() => undefined);
  }
}

async function write(folder: FileSystemDirectoryHandle, path: string, data: Uint8Array<ArrayBuffer>) {
  const parts = path.split('/');
  const name = parts.pop()!;
  for (const part of parts) folder = await folder.getDirectoryHandle(part, { create: true });
  const file = await (await folder.getFileHandle(name, { create: true })).createWritable();
  await file.write(data);
  await file.close();
}

const hash = async (data: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');

/** Downloads and checks everything that changed, before anything is replaced. */
async function download(): Promise<{ path: string; data: Uint8Array<ArrayBuffer> }[]> {
  const get = async (url: string) => {
    const r = await fetch(url, { cache: 'no-cache', credentials: 'omit' }).catch(() => null);
    if (!r?.ok) throw new Error('Couldn’t download the new version. Check your connection and try again.');
    return r;
  };
  const listed = readFiles(await (await get(`${SITE}latest/files.json`)).json());
  if (!listed) throw new Error('Couldn’t read the new version. Please try again later.');
  const changed = await Promise.all(Object.entries(listed.files).map(async ([path, wanted]) => {
    const mine = await fetch(chrome.runtime.getURL(path), { cache: 'no-store' }).then(r => r.arrayBuffer()).then(hash).catch(() => '');
    if (mine === wanted) return [];
    const data = await (await get(`${SITE}latest/${path}`)).arrayBuffer();
    if ((await hash(data)) !== wanted) throw new Error('The new version is still being published. Please try again in a few minutes.');
    return [{ path, data: new Uint8Array(data) }];
  }));
  // The manifest names the version, so it goes last: if anything goes wrong before, this still counts as the old version.
  return changed.flat().sort((a, b) => Number(a.path === 'manifest.json') - Number(b.path === 'manifest.json'));
}

async function update(folder: Folder) {
  $('go').textContent = 'Updating…';
  document.body.classList.add('busy');
  if (!(await isOurs(folder))) {
    await forget();
    throw new Error(WRONG_FOLDER);
  }
  await remember(folder);
  const files = await download();
  try {
    for (const { path, data } of files) await write(folder, path, data);
  } catch {
    throw new Error('Not every file could be replaced. Please press Update again.');
  }
  await restart();
}
async function restart() {
  await chrome.storage.local.set({ updatedFrom: installed }); // opens this page again afterwards
  chrome.runtime.reload(); // starts again from the files in the folder
}

$('go').onclick = () => run($('go'), note, async () => {
  try {
    let folder = await remembered();
    if (folder && (await folder.requestPermission({ mode: 'readwrite' }).catch(() => 'denied')) !== 'granted') return 'Your browser needs your OK to replace the files. Nothing was changed.';
    if (!folder) {
      try {
        folder = await picker!({ id: 'skipstash', mode: 'readwrite', startIn: 'downloads' });
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // changed their mind
        throw e;
      }
    }
    await update(folder);
  } finally {
    document.body.classList.remove('busy');
    void showButton();
  }
});
async function showButton() {
  const folder = await remembered();
  $('go').textContent = folder ? 'Update now' : 'Choose folder and update';
  $('once').hidden = folder !== undefined;
}
$('where').onclick = () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
$<HTMLAnchorElement>('zip').href = DOWNLOAD;
$('restart').onclick = restart;

$('again').onclick = () => location.reload();

void (async () => {
  draw(installed);
  const { updatedFrom, latest } = await chrome.storage.local.get(['updatedFrom', 'latest']) as { updatedFrom?: string; latest?: Update };
  await chrome.storage.local.remove('updatedFrom');
  if (updatedFrom && updatedFrom !== installed) {
    $('doneVersion').textContent = `You now have version ${installed}`;
    showNews(latest?.version === installed ? latest.news : '');
    draw(installed, updatedFrom, installed);
    show('done');
    return watchOldTabs(note);
  }
  const checked = await ask({ type: 'checkForUpdate' }).then(() => true, () => false);
  const pending = await pendingUpdate();
  if (!pending) {
    if (!checked) return show('failed');
    const { latest: now } = await chrome.storage.local.get('latest') as { latest?: Update };
    showNews(now?.version === installed ? now.news : '');
    draw(installed, '', 'Up to date');
    return show('newest');
  }
  $('version').textContent = `Version ${pending.version} is ready`;
  showNews(pending.news);
  draw(pending.version, `${installed} now`, `${pending.version} new`);
  await showButton();
  $('easy').hidden = !picker; // Brave turns this off
  $<HTMLDetailsElement>('byHand').open = !picker;
  show('ready');
  if (updatedFrom) note.textContent = `Your browser still finds version ${installed}. The new files may be in another folder.`;
  const folder = await remembered();
  if (picker && folder && (await folder.queryPermission({ mode: 'readwrite' })) === 'granted') $('go').click();
})();
