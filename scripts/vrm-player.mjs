/** Build the offline reference host and a small host plugin. No assets by default. */
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { build } from 'esbuild';

const out = process.env.OUTPUT_DIR || 'out/vrm-player';
await mkdir(out, { recursive: true });
const examples = [];
for (const file of process.argv.slice(2)) {
  if (!/\.vrm$/i.test(file)) throw Error('Expected .vrm inputs');
  examples.push({ label: basename(file).replace(/(?:\.cloth)?\.vrm$/i, ''), encoded: (await readFile(file)).toString('base64') });
}
const bundle = await build({ entryPoints: ['examples/vrm-cloth/player.mjs'], bundle: true,
  format: 'iife', minify: true, write: false, target: 'es2022' });
const html = await readFile('examples/vrm-cloth/index.html', 'utf8');
const script = 'window.vrmExamples=' + JSON.stringify(examples).replaceAll('<','\\u003c') + ';' +
  bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await writeFile(join(out, 'Visor.html'), html.replace('/* BUNDLE */', () => script));
await build({ entryPoints: ['packages/secondary-motion/vrm-player.mjs'], bundle: true, format: 'esm',
  target: 'es2022', external: ['three'], outfile: join(out, 'ara-cloth.module.js') });
for (const [pkg, file] of [['three','THREE'], ['@pixiv/three-vrm','THREE-VRM']])
  await copyFile('node_modules/' + pkg + '/LICENSE', join(out, file + '-LICENSE.txt'));
console.log('Built local player and ESM plugin in', out);
