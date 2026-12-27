import { build } from 'esbuild';
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const dir = 'photoshop/dist';
await mkdir(dir, { recursive: true });
const manifest = JSON.parse(await readFile('photoshop/manifest.json', 'utf8'));
// Photoshop scans this folder as <manifest id>_<manifest version>.
const uxpFolder = manifest.id + '_' + manifest.version;
const files = ['index.html', 'manifest.json', 'README.md', 'INSTALL.txt'];
for (const name of files) await copyFile('photoshop/' + name, dir + '/' + name);
await build({
  entryPoints: ['photoshop/main.js'],
  outfile: dir + '/main.js',
  bundle: true,
  external: ['photoshop','uxp'],
  platform: 'node',
  target: 'es2019',
  format: 'cjs',
});
// Portable script with inline controls, optics and Photoshop adapter.
const controls = (await readFile('photoshop/offline-controls.html', 'utf8'))
  .replaceAll('<sp-slider ', '<sp-slider style="width:380px;margin-bottom:8px" ');
await build({
  entryPoints: ['photoshop/offline.js'],
  outfile: dir + '/VecForge-Glass.psjs',
  bundle: true,
  external: ['photoshop'],
  platform: 'node',
  target: 'es2019',
  format: 'iife',
  globalName: 'VecForgeOffline',
  define: { GLASS_CONTROLS: JSON.stringify(controls) },
  footer: { js: 'await VecForgeOffline.openGlass();' },
});
for (const name of ['Offline.txt', 'VecForge-Glass-Lite.jsx']) {
  await writeFile(dir + '/' + name, '\uFEFF' + (await readFile('photoshop/' + name, 'utf8')));
}
await build({
  entryPoints: ['photoshop/burst.js'],
  outfile: dir + '/VecForge-Burst.psjs',
  bundle: true,
  external: ['photoshop'],
  platform: 'node',
  target: 'es2019',
  format: 'iife',
  globalName: 'VecForgeBurst',
  footer: { js: 'await VecForgeBurst.openBurst();' },
});
await copyFile('photoshop/Burst.txt', dir + '/Burst.txt');
await build({
  entryPoints: ['photoshop/effects.js'],
  outfile: dir + '/VecForge-Effects.psjs',
  bundle: true,
  external: ['photoshop'],
  platform: 'node',
  target: 'es2019',
  format: 'iife',
  globalName: 'VecForgeEffects',
  footer: { js: 'await VecForgeEffects.openEffects();' },
});
await copyFile('photoshop/Effects.txt', dir + '/Effects.txt');
await build({
  entryPoints: ['photoshop/studio.js'],
  outfile: dir + '/VecForge-Studio.psjs',
  bundle: true,
  external: ['photoshop'],
  platform: 'node',
  target: 'es2019',
  format: 'iife',
  globalName: 'VecForgeStudio',
  footer: { js: 'await VecForgeStudio.openStudio();' },
});
await copyFile('photoshop/Studio.txt', dir + '/Studio.txt');
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { createZipBlob } = await server.ssrLoadModule('/src/core/zip.ts');
  for (const [kind, contents] of [
    ['Studio-Offline', ['VecForge-Studio.psjs', 'Studio.txt']],
    ['Effects-Offline', ['VecForge-Effects.psjs', 'Effects.txt']],
    ['Burst-Offline', ['VecForge-Burst.psjs', 'Burst.txt']],
    ['UXP', [...files, 'main.js']],
    ['Offline', ['VecForge-Glass.psjs', 'VecForge-Glass-Lite.jsx', 'Offline.txt']],
  ]) {
    const entries = await Promise.all(
      contents.map(async (name) => ({
        name: kind === 'UXP' ? uxpFolder + '/' + name : name,
        data: await readFile(dir + '/' + name),
      })),
    );
    await writeFile(
      dir + '/VecForge-' + (kind.endsWith('-Offline') ? kind : 'Glass-' + kind) + '.zip',
      new Uint8Array(await createZipBlob(entries).arrayBuffer()),
    );
  }
} finally {
  await server.close();
}
