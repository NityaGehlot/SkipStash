// Builds the extension into dist/ (load that folder in your browser).
//   npm run build               once
//   npm run watch               again after every change to src/
//   npm run build -- --emulator test build in dist-test/ that talks to the local Firebase emulator
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { context } from 'esbuild';

const emulator = process.argv.includes('--emulator');
const out = emulator ? 'dist-test' : 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync('static', out, { recursive: true });
const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
if (emulator) manifest.host_permissions.push('http://127.0.0.1/*');
writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));

const common = { bundle: true, outdir: out, target: 'chrome111', define: { __EMULATOR__: String(emulator) }, legalComments: 'none', logLevel: 'info' };
const builds = [
  await context({ ...common, format: 'iife', entryPoints: ['content', 'popup', 'account', 'interests', 'ads'].map(n => `src/${n}.ts`) }),
  await context({ ...common, format: 'esm', entryPoints: ['src/background.ts'] }),
];
await Promise.all(builds.map(b => b.rebuild()));
if (process.argv.includes('--watch')) await Promise.all(builds.map(b => b.watch()));
else await Promise.all(builds.map(b => b.dispose()));
