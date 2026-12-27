/**
 * Run with node --import tsx scripts/avatar-vrm-check.mjs.
 * OUTPUT_DIR writes the base GLBs and final avatars. --base-only stops before conversion.
 */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nodeLibrary } from './node-assets.ts';
import { registerPack } from '../src/core/packs/index.ts';
import { buildHuman } from '../src/core/human.ts';
import { DEFAULT_PARAMS } from '../src/core/params.ts';
import { exportCharacter } from '../src/export/index.ts';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';

const output = process.env.OUTPUT_DIR;
const baseOnly = process.argv.includes('--base-only');
if (output) await mkdir(output, { recursive: true });
const save = (name, data) => output && writeFile(join(output, name), data);
const lib = await nodeLibrary();
registerPack(await readFile('examples/head-packs/lantern.ara-pack.json', 'utf8'));

for (const gender of [0, 1]) {
  const name = gender ? 'Dawn-male' : 'Dawn-female';
  const params = {
    ...DEFAULT_PARAMS, gender, name, headStyle: 'lantern/dawn',
    rig: 'game', restPose: 'T', animations: false, expression: 'neutral', faceShapes: true, speechShapes: true,
  };
  const ch = await buildHuman(lib, params);
  assert.equal(ch.headSource.name, 'Lantern');
  const { data: glb } = await exportCharacter(lib, ch, 'glb');
  await save(name + '.glb', glb);
  console.log(name, 'T-pose', glb.length, 'bytes');
  if (!baseOnly) await verify(name, glb, ch.headSource);
}

async function verify(name, glb, source) {
  const { exportVRM } = await import('../src/export/vrm.ts');
  const meta = {
    name, author: 'nglmercer',
    thirdPartyLicenses: 'MakeHuman character assets (CC0 1.0). Head from ' + source.name + ' by ' + source.author + ' (' + source.license + ').',
  };
  const rigid = exportVRM(glb, meta);
  const base = readGLB(glb), initial = readGLB(rigid);
  assert.deepEqual(initial.data, base.data);
  assert.deepEqual(initial.doc.materials, base.doc.materials);
  assert.deepEqual(initial.doc.skins, base.doc.skins);
  assert.equal(initial.doc.animations, undefined);
  assert.throws(() => exportVRM(glb, { ...meta, author: ' ' }), /author/);
  assert.throws(() => exportVRM(rigid, meta), /already/);
  const invalid = patch => {
    const doc = structuredClone(base.doc);
    patch(doc);
    return writeGLB(doc, base.data);
  };
  assert.throws(() => exportVRM(invalid(d => { d.nodes.find(n => n.name === 'Head').name = 'missing'; }), meta), /Head/);
  assert.throws(() => exportVRM(invalid(d => { d.animations = [{}]; }), meta), /animation/);
  assert.throws(() => exportVRM(invalid(d => { d.meshes[0].extras.targetNames.pop(); }), meta), /speech/);
  const arm = base.doc.nodes.findIndex(n => n.name === 'LeftArm');
  const skin = base.doc.skins[0], ibm = base.doc.accessors[skin.inverseBindMatrices];
  const matrix = base.doc.bufferViews[ibm.bufferView].byteOffset + skin.joints.indexOf(arm) * 64;
  const aPose = new Uint8Array(base.data);
  new DataView(aPose.buffer).setFloat32(matrix + 4, 0.65, true);
  assert.throws(() => exportVRM(writeGLB(base.doc, aPose), meta), /T-pose/);

  const motion = !process.argv.includes('--rigid');
  if (motion) await (await import('./avatar-motion-check.mjs')).checkAvatarMotion(glb);
  const vrm = motion ? (await import('../packages/secondary-motion/avatar.mjs')).bindAvatarMotion(rigid) : rigid;
  const { doc } = readGLB(vrm);
  const ext = doc.extensions.VRMC_vrm;
  assert.deepEqual(ext, initial.doc.extensions.VRMC_vrm);
  assert.equal(ext.meta.name, name);
  assert.equal(ext.specVersion, '1.0');
  assert.equal(Object.keys(ext.humanoid.humanBones).length, 55);
  assert.equal(Object.keys(ext.expressions.custom).length, 34);
  assert.deepEqual(ext.meta.authors, [meta.author]);
  assert.equal(ext.meta.thirdPartyLicenses, meta.thirdPartyLicenses);
  assert.ok(doc.extensionsUsed.includes('KHR_materials_unlit'));
  assert.ok(doc.extensionsUsed.includes('VRMC_vrm'));
  const validator = (await import('gltf-validator')).default;
  const { issues } = await validator.validateBytes(vrm, { uri: name + '.vrm' });
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.slice(0, 4)));
  const warnings = issues.messages.filter(m => m.severity === 1);
  assert.ok(warnings.every(m => m.code === 'MESH_PRIMITIVE_GENERATED_TANGENT_SPACE'), JSON.stringify(warnings));
  const summary = await playback(vrm, doc, motion);
  console.log(name, { warnings: issues.numWarnings, ...summary });
  await save(name + (motion ? '.vrm' : '-rigid.vrm'), vrm);
}

async function playback(data, doc, motion) {
  // Node lacks the browser's ImageBitmap API. Decode every embedded texture
  // with sharp so a broken image fails instead of silently becoming a stub.
  const sharp = (await import('sharp')).default;
  globalThis.self ??= globalThis;
  globalThis.createImageBitmap ??= async blob => {
    const { data, info } = await sharp(await blob.arrayBuffer()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data: new Uint8Array(data), width: info.width, height: info.height, close() {} };
  };
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { VRMLoaderPlugin } = await import('@pixiv/three-vrm');
  const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  const avatar = gltf.userData.vrm;
  assert.equal(avatar.meta.metaVersion, '1');
  const { humanoid, expressionManager: expressions, springBoneManager: springs } = avatar;
  const head = humanoid.getNormalizedBoneNode('head');
  assert.ok(head && humanoid.getNormalizedBoneNode('leftThumbMetacarpal'));
  const { Vector3 } = await import('three');
  const position = key => humanoid.getRawBoneNode(key).getWorldPosition(new Vector3());
  for (const [side, sign] of [['left', 1], ['right', -1]]) {
    const arm = position(side + 'Hand').sub(position(side + 'UpperArm')).normalize();
    assert.ok(arm.x * sign > 0.995, 'T-pose ' + side);
    assert.ok(position(side + 'Toes').z > position(side + 'Foot').z, 'Facing +Z');
  }
  const face = [];
  avatar.scene.traverse(node => {
    if (node.isSkinnedMesh && node.material.name === 'Head · Face') face.push(node);
  });
  assert.equal(face.length, 1);
  assert.ok(face[0].material.map?.image.width > 0);
  const mesh = face[0];
  for (const [id, shape] of Object.entries({
    blink: 'eyeBlinkLeft', blinkLeft: 'eyeBlinkLeft', blinkRight: 'eyeBlinkRight',
    aa: 'viseme_aa', ih: 'viseme_I', ou: 'viseme_U', ee: 'viseme_E', oh: 'viseme_O',
    happy: 'mouthSmile', angry: 'browDownLeft', surprised: 'eyeWideLeft', sad: 'mouthFrown',
    relaxed: 'mouthSmile', jawOpen: 'jawOpen',
  })) {
    expressions.resetValues();
    expressions.setValue(id, 1);
    avatar.update(1 / 60);
    const index = mesh.morphTargetDictionary[shape];
    assert.ok(mesh.morphTargetInfluences[index] > 0, id + ' -> ' + shape);
    assert.ok(mesh.geometry.morphAttributes.position[index].array.some(v => v !== 0), shape + ' deformation');
  }
  expressions.resetValues();
  avatar.update(1 / 60);
  assert.ok(mesh.morphTargetInfluences.every(w => w === 0));
  if (!motion) return { expressions: expressions.expressions.length };

  const ext = doc.extensions.VRMC_springBone;
  const joints = [...springs.joints];
  assert.equal(joints.length, ext.springs.reduce((n, s) => n + s.joints.length - 1, 0));
  assert.ok(joints.length > 0 && springs.colliders.length > 0);
  // Compare local joint rotation against rest so following a rigidly turning
  // parent cannot pass as spring motion. Drive the normalized VRM skeleton.
  const rest = joints.map(j => j.bone.quaternion.clone());
  let max = 0;
  for (let i = 0; i < 120; i++) {
    head.rotation.y = 0.32 * Math.sin(i * Math.PI / 30);
    humanoid.getNormalizedBoneNode('hips').position.x = 0.04 * Math.sin(i * Math.PI / 20);
    avatar.update(1 / 60);
    joints.forEach(({ bone }, k) => {
      const angle = rest[k].angleTo(bone.quaternion);
      assert.ok(Number.isFinite(angle));
      max = Math.max(max, angle);
    });
  }
  assert.ok(max > 0.001, 'No independent spring motion');
  return {
    expressions: expressions.expressions.length, chains: ext.springs.length, driven: joints.length,
    peakLocalDegrees: +(max * 180 / Math.PI).toFixed(2),
  };
}
