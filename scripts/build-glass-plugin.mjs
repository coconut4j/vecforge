import { build } from 'esbuild';
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';

const dir = 'photoshop/dist';
await mkdir(dir, { recursive: true });
const files = ['index.html', 'manifest.json', 'README.md'];
for (const name of files) await copyFile('photoshop/' + name, dir + '/' + name);
await build({
  entryPoints: ['photoshop/main.js'],
  outfile: dir + '/main.js',
  bundle: true,
  external: ['photoshop'],
  platform: 'node',
  target: 'es2019',
  format: 'cjs',
});
// Portable script with inline controls, optics and Photoshop adapter.
const html = await readFile('photoshop/index.html', 'utf8');
const controls = html
  .slice(html.indexOf('<sp-heading'), html.indexOf('<sp-button'))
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
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { createZipBlob } = await server.ssrLoadModule('/src/core/zip.ts');
  for (const [kind, contents] of [
    ['UXP', [...files, 'main.js']],
    ['Offline', ['VecForge-Glass.psjs', 'VecForge-Glass-Lite.jsx', 'Offline.txt']],
  ]) {
    const entries = await Promise.all(
      contents.map(async (name) => ({ name, data: await readFile(dir + '/' + name) })),
    );
    await writeFile(
      dir + '/VecForge-Glass-' + kind + '.zip',
      new Uint8Array(await createZipBlob(entries).arrayBuffer()),
    );
  }
} finally {
  await server.close();
}
