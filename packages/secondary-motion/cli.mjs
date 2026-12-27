import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readGLB, withSprings } from './binary.mjs';
import { compileProfile } from './profile.mjs';
import { bakeGLB } from './bake.mjs';

const usage = [
  'npm run physics -- inspect model.glb [profile.json]',
  'npm run physics -- vrm input.vrm profile.json output.vrm [--replace]',
  'npm run physics -- bake animated.glb profile.json output.glb [--loop]',
  'npm run physics -- demo out/motion',
  'npm run physics -- cloth animated.glb cloth.json output.glb',
  'npm run physics -- fold out/fold',
].join('\n');
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));
const save = (path, data) => writeFile(path, data, { flag: 'wx' });

async function main(args) {
  const [mode, input, settings, output, option] = args;
  if (mode === '--help' || !mode) return console.log(usage);
  if (mode === 'cloth' && args.length === 4) {
    const { bakeClothGLB } = await import('./cloth-glb.mjs');
    const { clothProfile } = await import('./cloth-profile.mjs');
    const result = await bakeClothGLB(await readFile(input), clothProfile(await readJSON(settings)));
    await save(output, result.bytes);
    console.log(output, result.targetCount, 'new morphs');
    for (const { name, frames } of result.clips) {
      const peak = key => frames.reduce((n, f) => Math.max(n, f[key]), 0);
      console.log(name, frames.length, 'frames, peak contacts', peak('before'), 'peak residual', peak('after'));
    }
    return;
  }
  if (mode === 'fold' && args.length === 2) {
    const { exportComparison } = await import('../../examples/secondary-motion/contact-example.mjs');
    await exportComparison(input);
    return;
  }
  if (mode === 'demo' && args.length === 2) {
    const { fixture } = await import('../../examples/secondary-motion/fixture.mjs');
    const { buildLab } = await import('../../examples/secondary-motion/build.mjs');
    const profile = await readJSON(new URL('../../examples/secondary-motion/profile.json', import.meta.url));
    const { vrm, glb } = await fixture();
    const animated = await bakeGLB(glb, profile);
    const avatar = withSprings(vrm, profile);
    await mkdir(input, { recursive: true });
    await save(join(input, 'mannequin.vrm'), avatar);
    await save(join(input, 'turn.glb'), animated);
    await save(join(input, 'profile.json'), JSON.stringify(profile, null, 2) + '\n');
    await buildLab(input);
    console.log('Open', join(input, 'Laboratorio.html'));
    return;
  }
  if (mode === 'inspect' && input && args.length <= 3) {
    const { doc } = readGLB(await readFile(input));
    const joints = [...new Set(doc.skins?.flatMap(s => s.joints))];
    const label = id => doc.nodes[id].name || '#' + id;
    const report = {
      animations: doc.animations?.map(a => a.name) ?? [],
      joints: joints.map(id => ({ id, name: label(id), children: (doc.nodes[id].children ?? []).map(label) })),
      springs: doc.extensions?.VRMC_springBone?.springs?.map(s => s.name) ?? [],
    };
    if (settings) report.resolved = compileProfile(doc, await readJSON(settings));
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (!['bake', 'vrm'].includes(mode) || !output || args.length > 5 ||
      (option && option !== (mode === 'vrm' ? '--replace' : '--loop'))) throw Error(usage);
  const profile = await readJSON(settings), data = await readFile(input);
  const result = mode === 'vrm' ? withSprings(data, profile, { replace: !!option })
    : await bakeGLB(data, profile, { loop: !!option });
  await save(output, result);
  console.log(output, result.byteLength, 'bytes,', profile.chains.length, 'chains');
}
main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
