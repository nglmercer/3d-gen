/** Package two actual neutral Ara exports, the editor, and its dedicated worker for offline use. */
import { build } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const folder = process.env.OUTPUT_DIR || 'out/avatars';
await mkdir(folder, { recursive: true });
const demos = await Promise.all(['female', 'male'].map(async (gender, index) => ({
  label: index ? 'Masculina' : 'Femenina', name: index ? 'Dawn II' : 'Dawn',
  encoded: (await readFile(join(folder, 'Dawn-' + gender + '.glb'))).toString('base64'),
})));
const bundle = async (file, define = {}) => {
  const result = await build({
    entryPoints: ['src/app/avatar/' + file + '.ts'], bundle: true, minify: true, format: 'iife',
    target: 'es2022', write: false, loader: { '.css': 'text' }, define,
  });
  return result.outputFiles[0].text;
};
const worker = await bundle('convert');
const script = await bundle('standalone', { workerSource: JSON.stringify(worker), demos: JSON.stringify(demos) });
const html = `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lantern · Avatar Lab</title>
<style>body{margin:0;background:#f8f6f4;font:16px system-ui}</style>
<body><script>${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await writeFile(join(folder, 'Ver.html'), html);
for (const [file, name] of [['three/LICENSE','THREE'],['@pixiv/three-vrm/LICENSE','THREE-VRM'], ['fflate/LICENSE','FFLATE']])
  await copyFile(join('node_modules', file), join(folder, name + '-LICENSE.txt'));
if (process.argv.includes('--camera')) await copyFile('public/avatar-camera.js', join(folder, 'avatar-camera.js'));
console.log('Packaged', join(folder, 'Ver.html'));
