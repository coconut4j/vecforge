import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const root = process.cwd();

async function buildSingleHtml() {
  const result = await build({
    root,
    configFile: false,
    logLevel: 'info',
    plugins: [react(), tailwindcss()],
    build: {
      write: false,
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: false,
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
          format: 'iife',
          name: 'VectorAssetStudio',
        },
      },
    },
  });

  const outputs = Array.isArray(result) ? result[0].output : result.output;
  let cssCode = '';
  let jsCode = '';

  for (const chunk of outputs) {
    if (chunk.type === 'asset' && chunk.fileName.endsWith('.css')) {
      cssCode += typeof chunk.source === 'string' ? chunk.source : Buffer.from(chunk.source).toString('utf-8');
    } else if (chunk.type === 'chunk' && chunk.isEntry) {
      jsCode = chunk.code;
    }
  }

  // Escape any accidental </script sequence inside JS string literals so HTML parser never terminates early
  const safeJs = jsCode.replace(/<\/script/gi, '<\\/script');

  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>素材生成器 · Vector Asset Studio（离线单文件版）</title>
    <style>${cssCode}</style>
  </head>
  <body class="bg-zinc-950 text-zinc-100 antialiased selection:bg-indigo-500/30">
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>
`;

  const outPath = path.join(root, '素材生成器.html');
  fs.writeFileSync(outPath, html, 'utf-8');
  const sizeKb = (Buffer.byteLength(html, 'utf-8') / 1024).toFixed(1);
  console.log(`\n✓ 已生成单文件离线版: ${outPath} (${sizeKb} KB)\n`);
}

buildSingleHtml().catch((err) => {
  console.error(err);
  process.exit(1);
});
