import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bakeClothGLB, clothComparison } from '../../packages/secondary-motion/cloth-glb.mjs';
import { buildContactLab } from './contact-build.mjs';
import { fold } from './fold.mjs';

export async function exportComparison(directory, atelier) {
  const source = atelier
    ? { glb: atelier, adapter: (await import('./aster-cloth.mjs')).clothAdapter }
    : fold();
  const { glb, adapter, profile } = source;
  const options = atelier ? { title: 'Aster', pose: 'Run' } : { title: 'Tela' };
  const natural = await bakeClothGLB(glb,adapter);
  const { bytes, report } = await clothComparison(glb,adapter,options);
  await mkdir(directory, { recursive: true });
  const save = (file, bytes) => writeFile(join(directory,file),bytes,{ flag: 'wx' });
  const json = (file, value) => save(file, JSON.stringify(value,null,2) + '\n');
  if (profile) {
    await json('cloth.json',profile);
    await save('input.glb',glb);
  }
  await save('natural.glb',natural.bytes);
  await json('natural.json',{ targetCount: natural.targetCount, clips: natural.clips });
  await save('model.glb',bytes);
  await json('report.json',report);
  await buildContactLab(directory);
  console.log('Open',join(directory,'Ver.html'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) throw Error('Expected an Atelier GLB and a new output directory');
  await exportComparison(process.argv[3], await readFile(process.argv[2]));
}
