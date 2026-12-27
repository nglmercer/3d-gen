import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { readGLB } from '../../packages/secondary-motion/binary.mjs';

// Embed only the fields consumed by the viewer, even if the diagnostic report
// contains additional mesh data or source paths.
function viewData({ title, focus, camera, height, fps, frames, hiddenNodes = [], revealLabel = 'Mostrar capas' }) {
  const vector = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const count = n => Number.isSafeInteger(n) && n >= 0;
  if (typeof title !== 'string' || !vector(focus) || !vector(camera) || !Math.hypot(...camera) ||
      !Number.isFinite(height) || height <= 0 || !Number.isFinite(fps) || fps <= 0 ||
      !Array.isArray(frames) || frames.length < 2) throw Error('Invalid contact report');
  frames = frames.map(({ time, before, after, correctionMm, strength }, index) => {
    if (!Number.isFinite(time) || Math.abs(time - index / fps) > 0.001 ||
        !count(before) || !count(after) || !Number.isFinite(correctionMm) || !Number.isFinite(strength))
      throw Error('Invalid contact sample at frame ' + index);
    return { time, before, after, correctionMm, strength };
  });
  if (!Array.isArray(hiddenNodes) || hiddenNodes.some(n => typeof n !== 'string') || typeof revealLabel !== 'string')
    throw Error('Invalid visibility settings');
  return { title, focus, camera, height, fps, frames, hiddenNodes, revealLabel };
}

export async function buildContactLab(directory) {
  const local = name => fileURLToPath(new URL(name, import.meta.url));
  const [html, script, license, glb, report] = await Promise.all([
    readFile(local('contact-lab.html'), 'utf8'),
    build({
      entryPoints: [local('contact-lab.mjs')], bundle: true, format: 'iife', write: false,
      minify: true, target: 'es2022', legalComments: 'inline',
    }),
    readFile(local('../../node_modules/three/LICENSE'), 'utf8'),
    readFile(join(directory, 'model.glb')),
    readFile(join(directory, 'report.json'), 'utf8'),
  ]);
  const { doc } = readGLB(glb);
  for (const name of ['Input', 'Contact']) {
    if (doc.animations?.filter(clip => clip.name === name).length !== 1)
      throw Error('Expected one animation named ' + name);
  }
  if (doc.images?.some(image => image.uri && !image.uri.startsWith('data:')))
    throw Error('Use a GLB with embedded textures');
  const data = JSON.stringify(viewData(JSON.parse(report))).replaceAll('<', '\\u003c');
  const page = html
    .replace('<!--LICENSE-->', () => license.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
    .replace('<!--PROGRAM-->', () => script.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
    .replace('<!--MODEL-->', () => glb.toString('base64'))
    .replace('<!--REPORT-->', () => data);
  const output = join(directory, 'Ver.html');
  await writeFile(output, page, { flag: 'wx' });
  return output;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error('Usage: node examples/secondary-motion/contact-build.mjs <directory>');
  console.log(await buildContactLab(process.argv[2]));
}
