// Measure rendered cloth with and without projection on the exact same pose.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Matrix4, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB, writeGLB } from '../packages/secondary-motion/binary.mjs';
import { createLiveContact } from '../packages/secondary-motion/live-contact.mjs';
import { hoodiePatches, hoodPanels } from '../packages/secondary-motion/live-hoodie.mjs';
import { poseAvatar } from '../packages/secondary-motion/gesture.mjs';

const hz = 60;
const mm = x => +(x * 1000).toFixed(4);
const worldPoint = (mesh, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);

// Signed +Z clearance to the actual skinned garment triangles in chest
// space. Collect the front surface, ink hull, folds and stitching once per
// pose. Bucket triangles by height so this stays cheap on a CPU.
function frontSurface(layers, chestInverse) {
  const bins = new Map(), bin = y => Math.floor(y / 0.01);
  for (const mesh of layers) {
    const { index, attributes } = mesh.geometry;
    const points = Array.from({ length: attributes.position.count }, (_, i) =>
      worldPoint(mesh, i).applyMatrix4(chestInverse));
    const ids = index.array;
    for (let i = 0; i < ids.length; i += 3) {
      const a = points[ids[i]], b = points[ids[i + 1]], c = points[ids[i + 2]];
      if (Math.max(a.z, b.z, c.z) <= 0) continue;
      const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - a.x, ey = c.y - a.y;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-12) continue;
      const tri = { a, b, c, dx, dy, ex, ey, det };
      for (let k = bin(Math.min(a.y, b.y, c.y)); k <= bin(Math.max(a.y, b.y, c.y)); k++) {
        if (!bins.has(k)) bins.set(k, []);
        bins.get(k).push(tri);
      }
    }
  }
  return point => {
    let gap = Infinity;
    for (const { a, b, c, dx, dy, ex, ey, det } of bins.get(bin(point.y)) ?? []) {
      const x = point.x - a.x, y = point.y - a.y;
      const l = (x * ey - y * ex) / det, m = (y * dx - x * dy) / det;
      if (l >= 0 && m >= 0 && l + m <= 1) {
        gap = Math.min(gap, point.z - (a.z * (1 - l - m) + b.z * l + c.z * m));
      }
    }
    assert(Number.isFinite(gap), 'Cord vertex outside tested garment surface');
    return gap;
  };
}

// Direct, unsigned distance between the turned hem and non-adjacent upper
// fabric. Use render vertices and the original indexed triangles on BOTH
// sides of the centre seam. Exclude the hinge, inset lining and embroidery.
function foldDistance(halves) {
  const v = new Vector3(), tips = [], faces = [];
  for (const mesh of halves) {
    const index = mesh.geometry.index.array;
    const point = new Map();
    const { top, bottom } = hoodPanels(mesh);
    for (const band of [top, bottom]) {
      for (let r = band === top ? Math.floor((band.height - 1) / 2) : 1; r < band.height; r++) {
        for (let j = 0; j <= 6; j++) {
          const i = band.base + (r + 1) * band.width - 1 - j, p = worldPoint(mesh, i);
          if (band === bottom && r >= band.height - 2 && j <= 4) tips.push(p);
          if (band === top || r < bottom.height - 3) point.set(i, p);
        }
      }
    }
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i + 1], c = index[i + 2];
      if (!point.has(a) || !point.has(b) || !point.has(c)) continue;
      faces.push(new Triangle(point.get(a), point.get(b), point.get(c)));
    }
  }
  let d2 = Infinity;
  for (const p of tips) for (const tri of faces) {
    d2 = Math.min(d2, tri.closestPointToPoint(p, v).distanceToSquared(p));
  }
  assert(Number.isFinite(d2) && tips.length === 20);
  return Math.sqrt(d2);
}

function instruments(scene) {
  const get = n => scene.getObjectByName(n);
  const garment = [get('Pullover'), get('Pullover_Ink')];
  const hood = [get('Hood_L'), get('Hood_R')];
  const cords = ['L', 'R'].map(side => ['', '_Ink'].map(suffix => {
    const mesh = get('Drawcord_' + side + suffix), p = mesh.geometry.attributes.position;
    // Ignore the fixed short section sewn into the neckline.
    const id = get('Drawcord_' + side + '_Ink');
    const attr = id.geometry.attributes.position, index = id.geometry.index.array;
    const width = Math.max(index[1], index[2]);
    const ids = Array.from({ length: p.count }, (_, i) => i)
      .filter(i => p.getY(i) < attr.getY(width * 4));
    return { mesh, ids };
  }));
  return () => {
    const inv = new Matrix4().copy(get('upperChest').matrixWorld).invert();
    const clearance = frontSurface(garment, inv);
    return () => {
      let chest = Infinity, count = 0;
      const lateral = [Infinity, Infinity];
      for (const [side, layers] of cords.entries()) for (const { mesh, ids } of layers) {
        for (const i of ids) {
          const p = worldPoint(mesh, i).applyMatrix4(inv);
          chest = Math.min(chest, clearance(p));
          lateral[side] = Math.min(lateral[side], side ? -p.x : p.x);
          count++;
        }
      }
      assert(count > 0);
      return { chest, lateral: lateral[0] + lateral[1], fold: foldDistance(hood), count };
    };
  };
}

function metrics() {
  const min = { chest: Infinity, lateral: Infinity, fold: Infinity }, at = {};
  let count = 0;
  return {
    add(data, frame) {
      for (const key in min) if (data[key] < min[key]) {
        min[key] = data[key];
        at[key] = frame;
      }
      count += data.count;
    },
    result() {
      return { cordVerticesTested: count, minChestMm: mm(min.chest), minLateralMm: mm(min.lateral),
        minFoldMm: mm(min.fold), minAtFrame: at };
    },
  };
}

const [path, output] = process.argv.slice(2);
assert(path, 'Pass a self-contained VRM file');
const bytes = await readFile(path), { doc, data } = readGLB(bytes);
// The headless probe never needs to decode or fetch any textures.
doc.materials = (doc.materials ?? []).map(({ name }) => ({ name }));
delete doc.images;
delete doc.textures;
const { userData: { vrm } } = await new GLTFLoader().register(parser =>
  new VRMLoaderPlugin(parser)).parseAsync(writeGLB(doc, data).buffer, '');
const { humanoid, scene, springBoneManager } = vrm;
scene.updateMatrixWorld(true);
const patches = hoodiePatches(scene);
assert.deepEqual(patches.map(p => p.name), ['hood', 'cords']);
const motion = createLiveContact(scene), view = instruments(scene);
assert.deepEqual(motion?.zones, ['hood', 'cords']);
const meshes = patches.flatMap(p => p.bindings.map(b => b.mesh));
const eyelets = ['L', 'R'].map(side => scene.getObjectByName('Eyelet_' + side));
const original = new Map([...meshes, ...eyelets].map(m => {
  const attr = m.geometry.attributes.position;
  return [attr, attr.array.slice()];
}));
const report = {
  sha256: createHash('sha256').update(bytes).digest('hex'), hz,
  method: 'Signed projected free-cord clearance in chest Z, lateral gap between the cord envelopes in chest X, ' +
    'and unsigned distances from the free hood rim to upper fold triangles. Includes outer outlines. ' +
    'Same skinned poses compared before and after. Excludes eyelet seams and sewn lining.',
  trials: [],
};
const drive = (mode, i, dt = 1 / hz) => {
  poseAvatar(humanoid, i / hz, 0, undefined, mode);
  vrm.update(dt);
  scene.updateMatrixWorld(true);
};
for (const mode of ['walk', 'run', 'extreme', 'pressure', 'pressure-walk', 'pressure-run', 'pressure-extreme']) {
  const pressed = mode.startsWith('pressure');
  const gait = mode === 'pressure' ? 'turn' : mode.replace('pressure-', '');
  const frames = gait === 'extreme' ? 240 : 120;
  motion.reset();
  humanoid.resetNormalizedPose();
  drive(gait, 0, 0);
  springBoneManager.reset();
  for (let i = 0; i < hz; i++) drive(gait, 0);
  const before = metrics(), after = metrics();
  const contacts = patches.map(p => ({ name: p.name, before: 0, after: 0, correctionMm: 0 }));
  for (let i = 1; i <= frames; ++i) {
    motion.restore();
    drive(gait, mode === 'pressure' ? 0 : i);
    const measure = view();
    const u = mode === 'pressure' ? Math.min(1, i / 30, (frames - i) / 30) : Number(pressed);
    motion.pressure(u * u * (3 - 2 * u));
    motion.show(true);
    for (const [k, state] of motion.sample().stats.entries()) {
      contacts[k].before += state.before;
      contacts[k].after += state.after;
      contacts[k].correctionMm = Math.max(contacts[k].correctionMm, +state.correctionMm.toFixed(4));
    }
    for (const pin of eyelets) {
      const p = pin.geometry.attributes.position;
      assert.deepEqual(p.array, original.get(p), 'Eyelet moved relative to the shirt');
    }
    after.add(measure(), i);
    motion.show(false);
    before.add(measure(), i);
  }
  motion.reset();
  for (const [attr, data] of original) assert.deepEqual(attr.array, data);
  const trial = { mode, frames, eyeletsFixed: true, exactReset: true, before: before.result(), after: after.result(), contacts };
  report.trials.push(trial);
  console.log(JSON.stringify(trial));
}
if (output) await writeFile(output, JSON.stringify(report, null, 2) + '\n');
for (const trial of report.trials) {
  const { mode, before, after, contacts } = trial;
  assert(contacts.every(c => !c.after), mode + ' unresolved proxy contacts');
  assert(after.minChestMm > 0 && after.minLateralMm > 0, mode + ' cord contact');
  if (mode.startsWith('pressure')) {
    assert(before.minLateralMm < 0 && before.minChestMm < 0, 'Insufficient test pressure on ' + mode);
    assert(after.minFoldMm > before.minFoldMm, 'Expected more clearance between the rim and upper fold');
  }
}
