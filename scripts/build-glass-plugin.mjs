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
const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { createZipBlob } = await server.ssrLoadModule('/src/core/zip.ts');
  const entries = await Promise.all(
    [...files, 'main.js'].map(async (name) => ({ name, data: await readFile(dir + '/' + name) })),
  );
  await writeFile(
    dir + '/VecForge-Glass-UXP.zip',
    new Uint8Array(await createZipBlob(entries).arrayBuffer()),
  );
} finally {
  await server.close();
}
