/** Embed offline Ara exports and optional, local VRM 1.0 rigs into one editor. */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const folder = process.env.OUTPUT_DIR || 'out/avatars';
await mkdir(folder, { recursive: true });
const manifest = process.env.AVATAR_MANIFEST;
const rigs = manifest ? JSON.parse(await readFile(manifest, 'utf8')) : [];
if (!Array.isArray(rigs)) throw Error('Expected an array of local VRM entries');
if (process.argv.includes('--atelier')) {
  const run = (...args) => execFileSync(process.execPath, ['--import', 'tsx', ...args], {
    stdio: 'inherit', env: { ...process.env, OUTPUT_DIR: folder },
  });
  run('examples/atelier/src/ara.mts');
  run('scripts/atelier-avatar.mjs', '--from-base', folder);
  run('scripts/avatar-vrm-check.mjs', '--base-only');
  rigs.unshift({ label: 'Aster', path: resolve(folder, 'Aster.vrm') });
}
const demos = [];
for (const { path, label, styleProfile } of rigs) {
  if (typeof path !== 'string' || !/\.vrm$/i.test(path) || !label || typeof label !== 'string')
    throw Error('Expected a .vrm path and a label');
  const bytes = await readFile(resolve(dirname(manifest || '.'), path));
  demos.push({ label, name: label, native: true, styleProfile, encoded: bytes.toString('base64') });
}
demos.push(...await Promise.all(['female', 'male'].map(async (gender, index) => ({
  label: rigs.length ? (index ? 'Dawn II' : 'Dawn') : (index ? 'Masculina' : 'Femenina'), name: index ? 'Dawn II' : 'Dawn',
  encoded: (await readFile(join(folder, 'Dawn-' + gender + '.glb'))).toString('base64'),
}))));
const bundle = async (file, define = {}) => {
  const result = await build({
    entryPoints: ['src/app/avatar/' + file + '.ts'], bundle: true, minify: true, format: 'iife',
    target: 'es2022', write: false, loader: { '.css': 'text' }, define,
  });
  return result.outputFiles[0].text;
};
const worker = await bundle('convert');
const script = await bundle('standalone', { workerSource: JSON.stringify(worker) });
const html = `<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${rigs.length ? 'Ara' : 'Lantern'} · Avatar Lab</title>
<style>body{margin:0;background:#f8f6f4;font:16px system-ui}</style>
<body><script>const demos=${JSON.stringify(demos).replaceAll('<','\\u003c')};${script.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
await writeFile(join(folder, 'Ver.html'), html);
for (const [file, name] of [['three/LICENSE','THREE'],['@pixiv/three-vrm/LICENSE','THREE-VRM'], ['fflate/LICENSE','FFLATE']])
  await copyFile(join('node_modules', file), join(folder, name + '-LICENSE.txt'));
if (process.argv.includes('--camera')) await copyFile('public/avatar-camera.js', join(folder, 'avatar-camera.js'));
console.log('Packaged', join(folder, 'Ver.html'));
