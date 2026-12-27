/**
 * VRM 1.0 for Ara's game rigs. Ara already exports metres, +Y up, +Z forward
 * and anatomical left along +X. Keep the GLB data chunk, UVs and skin intact.
 */
import { readGLB, writeGLB } from '../../packages/secondary-motion/binary.mjs';
import { EXPRESSION_WEIGHTS, FACE_SHAPE_NAMES, type FaceWeights } from '../core/face';

export interface AvatarMetadata {
  name: string;
  author: string;
  version?: string;
  copyrightInformation?: string;
  references?: string[];
  thirdPartyLicenses?: string;
}

interface JointNode {
  name: string;
  children?: number[];
  mesh?: number;
  skin?: number;
}

type Bones = Record<string, { node: number }>;

/** Map only skin joints. Names of user-authored models can match a bone name. */
function humanoid(nodes: JointNode[], joints: number[]): Bones {
  const skeleton = new Map<string, number>();
  for (const node of joints) {
    const name = nodes[node]?.name;
    if (!name || skeleton.has(name)) throw Error('Expected unique named joints in the Ara skin');
    skeleton.set(name, node);
  }
  const bones: Bones = {};
  function joint(key: string, name: string, parent?: string) {
    const node = skeleton.get(name);
    if (node === undefined) throw Error('Missing Ara game rig bone ' + name);
    if (parent && !nodes[bones[parent].node].children?.includes(node))
      throw Error('Unexpected Ara game rig parent for ' + name);
    bones[key] = { node };
  }

  joint('hips', 'Hips');
  joint('spine', 'Spine', 'hips');
  joint('chest', 'Spine1', 'spine');
  joint('upperChest', 'Spine2', 'chest');
  joint('neck', 'Neck', 'upperChest');
  joint('head', 'Head', 'neck');
  if (skeleton.has('Jaw')) joint('jaw', 'Jaw', 'head');
  const fingers = skeleton.has('LeftHandThumb1');
  for (const [side, prefix] of [['left', 'Left'], ['right', 'Right']]) {
    if (skeleton.has(prefix + 'Eye')) joint(side + 'Eye', prefix + 'Eye', 'head');
    joint(side + 'UpperLeg', prefix + 'UpLeg', 'hips');
    joint(side + 'LowerLeg', prefix + 'Leg', side + 'UpperLeg');
    joint(side + 'Foot', prefix + 'Foot', side + 'LowerLeg');
    joint(side + 'Toes', prefix + 'ToeBase', side + 'Foot');
    joint(side + 'Shoulder', prefix + 'Shoulder', 'upperChest');
    joint(side + 'UpperArm', prefix + 'Arm', side + 'Shoulder');
    joint(side + 'LowerArm', prefix + 'ForeArm', side + 'UpperArm');
    joint(side + 'Hand', prefix + 'Hand', side + 'LowerArm');
    if (!fingers) continue;
    for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      const parts = finger === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
      let parent = side + 'Hand';
      parts.forEach((part, i) => {
        const key = side + (finger === 'Pinky' ? 'Little' : finger) + part;
        joint(key, prefix + 'Hand' + finger + (i + 1), parent);
        parent = key;
      });
    }
  }
  return bones;
}

type Document = {
  nodes: JointNode[];
  skins: { joints: number[]; inverseBindMatrices: number }[];
  accessors: { type: string; count: number; componentType: number; byteOffset?: number; bufferView: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number; byteLength: number }[];
  meshes: { extras?: { targetNames?: string[] }; weights?: number[]; primitives: { targets?: object[] }[] }[];
  animations?: unknown[];
  images?: { uri?: string }[];
  extensionsUsed?: string[];
  extensions?: Record<string, unknown>;
};

function checkPose(doc: Document, data: Uint8Array, bones: Bones) {
  const { inverseBindMatrices, joints } = doc.skins[0];
  const acc = doc.accessors[inverseBindMatrices], view = doc.bufferViews[acc?.bufferView];
  const start = (view?.byteOffset ?? 0) + (acc?.byteOffset ?? 0);
  if (!view || acc.type !== 'MAT4' || acc.componentType !== 5126 || acc.count !== joints.length ||
      (view.byteStride ?? 64) !== 64 || (acc.byteOffset ?? 0) + acc.count * 64 > view.byteLength ||
      start < 0 || start + acc.count * 64 > data.length) throw Error('Invalid Ara inverse bind matrices');
  const bind = new DataView(data.buffer, data.byteOffset + start, acc.count * 64);
  // The local Y axis follows each bone. World X of that axis lives in row Y,
  // column X of the inverse rotation. A-pose arms point diagonally down.
  for (const [side, sign] of [['left', 1], ['right', -1]] as const) {
    for (const part of ['UpperArm', 'LowerArm']) {
      const slot = joints.indexOf(bones[side + part].node);
      const direction = bind.getFloat32(slot * 64 + 4, true) * sign;
      if (!(direction > 0.995 && direction < 1.005)) throw Error('Build the Ara game rig in T-pose before exporting VRM');
    }
  }
}

/** Bind the glTF node, not its mesh index or a material-specific Three.js child. */
function expressions(node: number, mesh: Document['meshes'][number]) {
  const names = mesh.extras?.targetNames;
  if (!names || names.length !== new Set(names).size || FACE_SHAPE_NAMES.some(n => !names.includes(n)) ||
      !mesh.primitives.length || mesh.primitives.some(p => p.targets?.length !== names.length))
    throw Error('VRM requires Ara face and speech shapes');
  function bind(weights: FaceWeights) {
    return {
      morphTargetBinds: Object.entries(weights).map(([name, weight]) => ({ node, index: names!.indexOf(name), weight })),
    };
  }
  // Clear the builder's expression defaults. Let the player drive all weights,
  // including the resting eyelids, through the expression manager.
  mesh.weights = names.map(() => 0);
  const one = (name: string) => bind({ [name]: 1 });
  const preset = {
    neutral: { isBinary: false },
    happy: bind(EXPRESSION_WEIGHTS.happy), angry: bind(EXPRESSION_WEIGHTS.angry),
    sad: bind(EXPRESSION_WEIGHTS.sad), surprised: bind(EXPRESSION_WEIGHTS.surprised),
    relaxed: bind({ eyeBlinkLeft: 0.25, eyeBlinkRight: 0.25, mouthSmile: 0.28 }),
    blink: bind({ eyeBlinkLeft: 1, eyeBlinkRight: 1 }),
    blinkLeft: one('eyeBlinkLeft'), blinkRight: one('eyeBlinkRight'),
    aa: one('viseme_aa'), ih: one('viseme_I'), ou: one('viseme_U'), ee: one('viseme_E'), oh: one('viseme_O'),
  };
  // Expose individual controls for trackers as well as the portable VRM presets.
  const custom = Object.fromEntries(FACE_SHAPE_NAMES.map(name => [name, one(name)]));
  return { preset, custom };
}

export function exportVRM(glb: Uint8Array, metadata: AvatarMetadata): Uint8Array {
  const { name, author, version, copyrightInformation, references, thirdPartyLicenses } = metadata;
  if (!name.trim() || !author.trim()) throw Error('An avatar name and author are required');
  const result = readGLB(glb);
  const doc: Document = result.doc;
  if (doc.extensions?.VRMC_vrm) throw Error('This GLB already contains a VRM avatar');
  if (doc.animations?.length) throw Error('Build a rigged GLB without animation clips for VRM');
  if (doc.images?.some(image => image.uri !== undefined)) throw Error('VRM textures must be embedded');
  const node = doc.nodes?.findIndex(n => n.skin === 0 && n.mesh === 0);
  if (doc.skins?.length !== 1 || doc.meshes?.length !== 1 || node === undefined || node < 0)
    throw Error('Expected a single skinned Ara character');
  const humanBones = humanoid(doc.nodes, doc.skins[0].joints);
  checkPose(doc, result.data, humanBones);
  const meta = {
    name: name.trim(), authors: [author.trim()], licenseUrl: 'https://vrm.dev/licenses/1.0/',
    ...(version?.trim() && { version: version.trim() }),
    ...(copyrightInformation?.trim() && { copyrightInformation: copyrightInformation.trim() }),
    ...(references?.length && { references: [...references] }),
    ...(thirdPartyLicenses?.trim() && { thirdPartyLicenses: thirdPartyLicenses.trim() }),
  };
  doc.extensionsUsed = [...new Set([...(doc.extensionsUsed ?? []), 'VRMC_vrm'])];
  doc.extensions ??= {};
  doc.extensions.VRMC_vrm = {
    specVersion: '1.0', meta, humanoid: { humanBones },
    firstPerson: { meshAnnotations: [{ node, type: 'auto' }] },
    expressions: expressions(node, doc.meshes[0]),
  };
  return writeGLB(doc, result.data);
}
