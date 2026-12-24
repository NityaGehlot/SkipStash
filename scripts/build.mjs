// Builds the extension into dist/ (load that folder in your browser) and the sign-up page into site/.
//   npm run build               once
//   npm run watch               again after every change to src/ or web/
//   npm run build -- --emulator test builds, in dist-test/ and site-test/, that use the local Firebase emulator
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { context } from 'esbuild';

const emulator = process.argv.includes('--emulator');
const [dist, site] = emulator ? ['dist-test', 'site-test'] : ['dist', 'site'];
for (const dir of [dist, site]) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
}
cpSync('static', dist, { recursive: true });
const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
if (emulator) {
  manifest.host_permissions.push('http://127.0.0.1/*', 'https://*/*'); // tests can't press the browser's own permission question
  manifest.content_scripts[1].matches = ['http://127.0.0.1/SkipStash/*'];
}
writeFileSync(`${dist}/manifest.json`, JSON.stringify(manifest, null, 2));

cpSync('web/index.html', `${site}/index.html`);
cpSync('web/version.json', `${site}/version.json`); // the extension looks here for newer versions
cpSync('web/version.json', `${dist}/version.json`); // what's new in this one, for the update page
for (const file of ['ui.css', 'icon48.png', 'icon128.png']) cpSync(`static/${file}`, `${site}/${file}`);
for (const folder of ['fonts', 'topics']) cpSync(`static/${folder}`, `${site}/${folder}`, { recursive: true });

const common = { bundle: true, target: 'chrome111', define: { __EMULATOR__: String(emulator) }, legalComments: 'none', logLevel: 'info' };
const builds = [
  await context({ ...common, outdir: dist, format: 'iife', entryPoints: ['content', 'reload', 'shorts', 'theme', 'bridge', 'popup', 'welcome', 'updating', 'interests', 'settings', 'ads'].map(n => `src/${n}.ts`) }),
  await context({ ...common, outdir: dist, format: 'esm', entryPoints: ['src/background.ts'] }),
  await context({ ...common, outdir: site, format: 'iife', minify: true, entryPoints: ['web/signup.ts', 'src/theme.ts'], entryNames: '[name]' }),
];
await Promise.all(builds.map(b => b.rebuild()));

// The update page fetches the newest files one by one from here, and checks each against this list.
cpSync(dist, `${site}/latest`, { recursive: true });
const files = readdirSync(dist, { recursive: true }).map(f => f.replaceAll('\\', '/')).filter(f => statSync(`${dist}/${f}`).isFile()).sort();
writeFileSync(`${site}/latest/files.json`, JSON.stringify({
  version: manifest.version,
  files: Object.fromEntries(files.map(f => [f, createHash('sha256').update(readFileSync(`${dist}/${f}`)).digest('hex')])),
}, null, 2));
if (process.argv.includes('--watch')) await Promise.all(builds.map(b => b.watch()));
else await Promise.all(builds.map(b => b.dispose()));
