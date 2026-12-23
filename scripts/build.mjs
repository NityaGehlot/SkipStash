// Builds the extension into dist/ (load that folder in your browser) and the sign-up page into site/.
//   npm run build               once
//   npm run watch               again after every change to src/ or web/
//   npm run build -- --try-reload  a test copy, in dist-try/, that reloads the video to get past an ad's closing card
//   npm run build -- --emulator test builds, in dist-test/ and site-test/, that use the local Firebase emulator
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { context } from 'esbuild';

const emulator = process.argv.includes('--emulator');
const tryReload = process.argv.includes('--try-reload');
const [dist, site] = emulator ? ['dist-test', 'site-test'] : tryReload ? ['dist-try', 'site'] : ['dist', 'site'];
for (const dir of [dist, site]) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
}
cpSync('static', dist, { recursive: true });
const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
if (emulator) {
  manifest.host_permissions.push('http://127.0.0.1/*');
  manifest.content_scripts[1].matches = ['http://127.0.0.1/SkipStash/*'];
}
if (tryReload) manifest.name += ' (test copy)';
if (tryReload || emulator)
  manifest.content_scripts.push({ matches: ['https://www.youtube.com/*'], js: ['reload.js'], run_at: 'document_start', world: 'MAIN' });
writeFileSync(`${dist}/manifest.json`, JSON.stringify(manifest, null, 2));

cpSync('web/index.html', `${site}/index.html`);
for (const file of ['ui.css', 'icon48.png', 'icon128.png']) cpSync(`static/${file}`, `${site}/${file}`);
cpSync('static/fonts', `${site}/fonts`, { recursive: true });

const common = { bundle: true, target: 'chrome111', define: { __EMULATOR__: String(emulator) }, legalComments: 'none', logLevel: 'info' };
const builds = [
  await context({ ...common, outdir: dist, format: 'iife', entryPoints: ['content', ...(tryReload || emulator ? ['reload'] : []), 'theme', 'bridge', 'popup', 'interests', 'ads'].map(n => `src/${n}.ts`) }),
  await context({ ...common, outdir: dist, format: 'esm', entryPoints: ['src/background.ts'] }),
  await context({ ...common, outdir: site, format: 'iife', minify: true, entryPoints: ['web/signup.ts', 'src/theme.ts'], entryNames: '[name]' }),
];
await Promise.all(builds.map(b => b.rebuild()));
if (process.argv.includes('--watch')) await Promise.all(builds.map(b => b.watch()));
else await Promise.all(builds.map(b => b.dispose()));
