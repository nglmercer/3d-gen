import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export async function buildLab(directory) {
  const local = name => fileURLToPath(new URL(name, import.meta.url));
  const [html, script, vrm, glb, profile] = await Promise.all([
    readFile(local('lab.html'), 'utf8'),
    build({
      entryPoints: [local('lab.mjs')], bundle: true, format: 'iife', write: false,
      minify: true, target: 'es2022', legalComments: 'inline',
    }),
    readFile(join(directory, 'mannequin.vrm'), 'base64'),
    readFile(join(directory, 'turn.glb'), 'base64'),
    readFile(join(directory, 'profile.json'), 'base64').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return readFile(local('profile.json'), 'base64');
    }),
  ]);
  const notices = await Promise.all(['three','@pixiv/three-vrm'].map(async pkg =>
    pkg + '\n' + await readFile(local('../../node_modules/' + pkg + '/LICENSE'), 'utf8')));
  const page = html
    .replace('<!--DATA-->', () => JSON.stringify({ vrm, glb, profile }))
    .replace('<!--PROGRAM-->', () => script.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
    .replace('</body>', () => '<pre hidden id="licenses">' +
      notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre></body>');
  const output = join(directory, 'Laboratorio.html');
  await writeFile(output, page, { flag: 'wx' });
  return output;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error('Usage: node examples/secondary-motion/build.mjs <directory>');
  console.log(await buildLab(process.argv[2]));
}
