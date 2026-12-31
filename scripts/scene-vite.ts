/** Standalone offline editor. Include only its own assets and the optional compiled kernel. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve('tools/scene-generator'),
  base: './',
  publicDir: false,
  worker: { format: 'es' },
  build: { outDir: resolve('out/scene-generator'), emptyOutDir: true, target: 'es2022' },
  plugins: [{
    name: 'scene-editor',
    transformIndexHtml(html) { return html.replace('href="../../"', 'href="./"'); },
    generateBundle() {
      const asset = (fileName: string, file: string) => this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      asset('LICENSE', 'LICENSE');
      asset('THREE-LICENSE.txt', 'node_modules/three/LICENSE');
      asset('fflate-LICENSE.txt', 'node_modules/fflate/LICENSE');
      asset('start.mjs', 'scripts/scene-server.mjs');
      if (existsSync('public/scene-kernel.wasm')) asset('scene-kernel.wasm', 'public/scene-kernel.wasm');
    },
  }],
});
