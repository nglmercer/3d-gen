/** Prepare one file without opening the editor. Keep the original intact. */
import { readFile, writeFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { createLiveContact } from '../packages/secondary-motion/live-contact.mjs';
import { exportGarmentVRM } from '../packages/secondary-motion/vrm-garment.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Usage: node scripts/vrm-garment.mjs source.vrm output.vrm');
const source = await readFile(input);
const { doc, data } = readGLB(source);
if (doc.images?.some(i => i.uri !== undefined) || doc.extensions?.VRMC_vrm?.specVersion !== '1.0')
  throw Error('Expected a self-contained VRM 1.0');
// The geometry fit does not need any textures. Use the untouched bytes for export.
delete doc.images;
delete doc.textures;
doc.materials = (doc.materials ?? []).map(({ name }) => ({ name }));
const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
const { scene } = await loader.parseAsync(writeGLB(doc, data).buffer, '');
scene.updateMatrixWorld(true);
const rig = createLiveContact(scene, doc.extras?.araCloth);
if (!rig) throw Error('No compatible garment');
const bytes = exportGarmentVRM(source, rig.profile());
await writeFile(output, bytes, { flag: 'wx' });
console.log(rig.zones.join(', '), bytes.byteLength, 'bytes');
