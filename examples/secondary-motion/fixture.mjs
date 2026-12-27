import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addStrip } from '../../packages/secondary-motion/authoring.mjs';

const rgb = hex => new THREE.Color(hex).toArray();
const ink = rgb(0x23233e), hair = rgb(0x48417a), lilac = rgb(0xa298ed);
const teal = rgb(0x158982), mint = rgb(0x78e4c4), ivory = rgb(0xfff1d1);
const coral = rgb(0xeb5749), gold = rgb(0xffbe42);

// The binary, texture-free path in GLTFExporter only needs this part of FileReader on Node.
class BlobReader {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
}
let exportsInFlight = 0;

/** A rest-pose VRM and a matching animated GLB. Dimensions are in meters at scale 1. */
export async function fixture({ scale = 1, prefix = '' } = {}) {
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('Expected a positive scale');
  const scene = new THREE.Scene();
  const bones = [], parts = [], human = {};

  // Author in model space. Bake the size into vertices and local translations.
  function joint(name, parent, [x, y, z], humanoid = true) {
    const bone = new THREE.Bone();
    bone.name = prefix.replace(/\s+/g, '_') + name;
    const origin = new THREE.Vector3(x, y, z).multiplyScalar(scale);
    bone.position.copy(origin);
    if (parent) bone.position.sub(parent.origin);
    (parent?.bone ?? scene).add(bone);
    if (humanoid) human[name] = bone;
    return { bone, origin, index: bones.push(bone) - 1 };
  }

  function part(geometry, sample) {
    const { position } = geometry.attributes;
    const indices = [], weights = [], colors = [];
    for (let i = 0; i < position.count; i++) {
      const [a, color, b, t = 0] = sample(position, i);
      indices.push(a.index, b?.index ?? 0, 0, 0);
      weights.push(1 - t, t, 0, 0);
      colors.push(...color);
    }
    geometry.deleteAttribute('uv');
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    parts.push(geometry);
  }

  function oval(bone, color, x, y, z, rx, ry, rz, roll = 0) {
    const shape = new THREE.SphereGeometry(1, rx > 0.15 ? 24 : 12, rx > 0.15 ? 16 : 8);
    shape.scale(rx, ry, rz).rotateZ(roll).translate(x, y, z);
    part(shape, () => [bone, color]);
  }

  // Each section is [joint, x, y, z, half width, half depth], ordered top to bottom.
  function sweep(color, sections, pleats = 0, weights) {
    const last = sections.length - 1;
    const shape = new THREE.CylinderGeometry(1, 1, last, pleats ? 32 : 16, last * 4);
    part(shape, (p, i) => {
      const s = last / 2 - p.getY(i);
      const k = Math.min(Math.floor(s), last - 1), t = s - k;
      const a = sections[k], b = sections[k + 1];
      const value = column => THREE.MathUtils.lerp(a[column], b[column], t);
      const u = p.getX(i), v = p.getZ(i);
      const ripple = pleats * s / last * Math.cos(3 * Math.PI * u);
      p.setXYZ(i, value(1) + u * value(4), value(2), value(3) + v * value(5) + ripple);
      const tint = pleats && s === last - 0.25 ? gold : color;
      if (weights) {
        const [[first], [second, blend] = []] = weights(s);
        return [first, tint, second, blend];
      }
      if (t === 0 || a[0] === b[0]) return [a[0], tint];
      if (t === 1) return [b[0], tint];
      return [a[0], tint, b[0], t];
    });
    shape.computeVertexNormals();
  }

  function strand(name, parent, color, sections, pleats = 0) {
    const ids = sections.map((_, i) => name + (i === sections.length - 1 ? 'End' : i));
    const rig = new Map([['support', parent]]);
    const strip = addStrip({
      parent: 'support', joints: ids, points: sections.map(row => row.slice(0, 3)),
      stations: sections.map((_, i) => i),
    }, (id, owner, x, y, z) => {
      rig.set(id, joint(id, rig.get(owner), [x, y, z], false));
    });
    // Keep the seam on the garment and bind the entire tip to the last driven joint.
    const weights = s => strip.weights(s, s === 0 ? 0 : 1).map(([id, weight]) => [rig.get(id), weight]);
    sweep(color, sections.map((point, i) => [rig.get(ids[i]), ...point]), pleats, weights);
    return rig.get(ids.at(-2));
  }

  const hips = joint('hips', null, [0, 0.66, 0]);
  const spine = joint('spine', hips, [0, 0.77, 0]);
  const chest = joint('chest', spine, [0, 0.93, 0]);
  const head = joint('head', chest, [0, 1.205, 0]);

  oval(hips, ink, 0, 0.666, 0, 0.153, 0.102, 0.102);
  sweep(teal, [
    [chest, 0, 1.135, 0, 0.105, 0.088], [chest, 0, 1.07, 0, 0.178, 0.115],
    [chest, 0, 0.94, 0, 0.16, 0.12], [spine, 0, 0.774, 0, 0.168, 0.114],
    [hips, 0, 0.685, 0, 0.186, 0.123], [hips, 0, 0.653, 0, 0.169, 0.114],
  ]);
  oval(chest, ink, 0, 1.176, 0, 0.068, 0.101, 0.068);
  oval(chest, coral, 0, 1.131, -0.058, 0.193, 0.084, 0.164);
  oval(chest, coral, 0, 1.117, 0.038, 0.157, 0.055, 0.118);
  strand('Cape', chest, coral, [
    [0, 1.13, -0.156, 0.125, 0.02], [0, 0.96, -0.163, 0.198, 0.015],
    [0, 0.778, -0.189, 0.233, 0.013], [0, 0.588, -0.223, 0.283, 0.01],
  ], 0.013);

  oval(head, hair, 0, 1.408, -0.043, 0.204, 0.21, 0.174);
  oval(head, ivory, 0, 1.372, 0.04, 0.177, 0.175, 0.154);
  oval(head, hair, -0.066, 1.521, 0.113, 0.132, 0.065, 0.076, 0.33);
  oval(head, hair, 0.101, 1.512, 0.119, 0.091, 0.05, 0.061, -0.57);
  oval(head, mint, 0.132, 1.51, 0.172, 0.039, 0.009, 0.009, -0.52);

  for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
    const key = side.toLowerCase();
    const arm = joint(key + 'UpperArm', chest, [sign * 0.166, 1.064, 0]);
    const elbow = joint(key + 'LowerArm', arm, [sign * 0.365, 1.064, 0]);
    const hand = joint(key + 'Hand', elbow, [sign * 0.561, 1.064, 0]);
    oval(arm, teal, sign * 0.252, 1.064, 0, 0.159, 0.084, 0.083);
    oval(elbow, teal, sign * 0.448, 1.064, 0, 0.142, 0.075, 0.073);
    oval(elbow, mint, sign * 0.543, 1.064, 0, 0.033, 0.062, 0.062);
    oval(hand, ivory, sign * 0.609, 1.064, 0, 0.067, 0.042, 0.055);
    oval(hand, ivory, sign * 0.593, 1.063, 0.05, 0.034, 0.021, 0.025);

    const x = 0.081 * sign;
    const thigh = joint(key + 'UpperLeg', hips, [x, 0.628, 0]);
    const shin = joint(key + 'LowerLeg', thigh, [x, 0.361, 0.009]);
    const foot = joint(key + 'Foot', shin, [x, 0.098, 0]);
    oval(thigh, ink, x, 0.507, 0, 0.077, 0.203, 0.08);
    oval(shin, ink, x, 0.244, 0, 0.059, 0.177, 0.06);
    oval(shin, mint, x, 0.148, 0, 0.067, 0.036, 0.071);
    oval(foot, teal, x, 0.085, 0.032, 0.079, 0.071, 0.118);
    oval(foot, ivory, x, 0.03, 0.038, 0.08, 0.03, 0.121);

    oval(head, ink, sign * 0.063, 1.368, 0.184, 0.016, 0.03, 0.011);
    oval(head, ivory, sign * 0.063, 1.38, 0.194, 0.005, 0.006, 0.003);
    oval(head, coral, sign * 0.093, 1.317, 0.162, 0.019, 0.008, 0.009);
    const tip = strand(side + 'Hair', head, hair, [
      [sign * 0.151, 1.477, 0.08, 0.045, 0.047], [sign * 0.19, 1.315, 0.11, 0.05, 0.046],
      [sign * 0.204, 1.16, 0.15, 0.04, 0.032], [sign * 0.254, 1.012, 0.17, 0.005, 0.007],
    ]);
    oval(tip, lilac, sign * 0.245, 1.042, 0.168, 0.019, 0.012, 0.018, sign * 0.3);

    const y = sign === 1 ? 0.792 : 0.835;
    oval(chest, gold, sign * 0.056, 1.105, 0.146, 0.019, 0.019, 0.011);
    const end = strand(side + 'Cord', chest, ivory, [
      [sign * 0.056, 1.105, 0.154, 0.008, 0.008], [sign * 0.057, 1.006, 0.157, 0.008, 0.008],
      [sign * 0.063, 0.919, 0.158, 0.008, 0.008], [sign * 0.071, y, 0.157, 0.008, 0.008],
    ]);
    oval(end, gold, sign * 0.071, y, 0.157, 0.015, 0.028, 0.015);
  }

  const mesh = new THREE.SkinnedMesh(
    mergeGeometries(parts).scale(scale, scale, scale),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
  );
  mesh.name = 'Mannequin';
  scene.add(mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));

  // A quick turn, a counterturn and a pause for the free ends to settle.
  const times = [0, 0.3, 0.65, 1, 1.4, 1.85, 2.2, 3];
  function turn(joint, keys) {
    const values = keys.flatMap(([pitch, yaw, roll]) =>
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll)).toArray());
    return new THREE.QuaternionKeyframeTrack(joint.bone.uuid + '.quaternion', times, values);
  }
  const clip = new THREE.AnimationClip('Turn', 3, [
    turn(chest, [[0,0,0], [0.04,-0.2,0.09], [0.15,0.44,-0.16], [0.05,0.38,-0.1],
      [-0.09,-0.42,0.15], [0.08,0.15,-0.05], [0,0,0], [0,0,0]]),
    turn(head, [[0,0,0], [-0.06,-0.32,0], [0.1,0.39,0.12], [-0.07,0.12,0.05],
      [0.11,-0.4,-0.1], [-0.08,0.22,0.08], [0,0,0], [0,0,0]]),
  ]);

  const avatar = new GLTFExporter().register(writer => ({
    afterParse() {
      const humanBones = Object.fromEntries(Object.entries(human).map(([name, bone]) =>
        [name, { node: writer.nodeMap.get(bone) }]));
      writer.extensionsUsed.VRMC_vrm = true;
      writer.json.extensions ??= {};
      writer.json.extensions.VRMC_vrm = {
        specVersion: '1.0',
        meta: {
          name: 'Motion mannequin', authors: ['3D generator example'], licenseUrl: 'https://vrm.dev/licenses/1.0/',
          avatarPermission: 'everyone', allowRedistribution: true, modification: 'allowModificationRedistribution',
        },
        humanoid: { humanBones },
      };
    },
  }));

  globalThis.FileReader ??= BlobReader;
  exportsInFlight++;
  try {
    const options = { binary: true, trs: true };
    const vrm = await avatar.parseAsync(scene, options);
    const glb = await new GLTFExporter().parseAsync(scene, { ...options, animations: [clip] });
    return { vrm: new Uint8Array(vrm), glb: new Uint8Array(glb) };
  } finally {
    if (--exportsInFlight === 0 && globalThis.FileReader === BlobReader) delete globalThis.FileReader;
  }
}
