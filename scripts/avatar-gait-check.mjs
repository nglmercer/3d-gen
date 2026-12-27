// Run with node scripts/avatar-gait-check.mjs file.vrm ... (no WebGL or camera).
import { poseAvatar, motionPeriods } from '../packages/secondary-motion/gesture.mjs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { readGLB } from '../packages/secondary-motion/binary.mjs';
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 });
const loader = new GLTFLoader().register(parser => new VRMLoaderPlugin(parser));
const files = process.argv.slice(2);
assert.ok(files.length, 'Provide one or more VRM 1.0 files');
for (const file of files) {
  const bytes = new Uint8Array(await readFile(file));
  const { doc } = readGLB(bytes);
  assert.ok(doc.extensions?.VRMC_vrm?.specVersion === '1.0');
  assert.ok(!doc.images?.some(i => i.uri), 'Use embedded images');
  const { userData: { vrm } } = await loader.parseAsync(bytes.buffer, '');
  const { humanoid } = vrm;
  const bone = name => humanoid.getNormalizedBoneNode(name);
  vrm.update(0);
  vrm.scene.updateMatrixWorld(true);
  vrm.springBoneManager?.reset();

  const position = key => humanoid.getRawBoneNode(key).getWorldPosition(new Vector3());
  const drive = (mode, seconds) => {
    poseAvatar(humanoid, seconds, 0, undefined, mode);
    vrm.update(1 / 60);
    vrm.scene.updateMatrixWorld(true);
  };
  drive('turn', 0);
  const sides = ['left','right'];
  const rest = sides.map(side => position(side + 'Foot'));
  const hips = position('hips');
  const length = hips.y - rest[0].y;
  assert.ok(length > 0);
  for (const mode of ['walk','run','extreme']) {
    const duration = Math.round(60 * motionPeriods[mode]);
    const challenge = mode === 'extreme';
    const stance = mode === 'run' ? .35 : .58;
    let ankleDrift = 0, kneeChange = 0, descent = 0, doubleSupport = 0, flight = 0;
    const trace = sides.map(() => ({ clearance: 0, opposition: 0, maxFlex: 0 }));
    for (let frame = 0; frame < (challenge ? duration : 2 * duration); frame++) {
      drive(mode, frame / 60);
      // Sample steady locomotion after the ease-in. Include the whole stress sequence.
      if (!challenge && frame < duration) continue;
      descent = Math.max(descent, hips.y - position('hips').y);
      let planted = 0;
      for (const [i, side] of sides.entries()) {
        const p = trace[i], phase = (frame / duration + i * .5) % 1;
        const foot = position(side + 'Foot'), knee = position(side + 'LowerLeg');
        const hip = position(side + 'UpperLeg'), hand = position(side + 'Hand');
        const elbow = position(side + 'LowerArm');
        const flex = knee.clone().sub(hip).angleTo(foot.clone().sub(knee));
        if (p.last !== undefined) kneeChange = Math.max(kneeChange, Math.abs(p.last - flex));
        p.last = flex;
        p.maxFlex = Math.max(p.maxFlex, flex);
        p.clearance = Math.max(p.clearance, foot.y - rest[i].y);
        p.opposition -= (elbow.z - position(side + 'UpperArm').z) * (foot.z - rest[i].z);
        assert.ok(Number.isFinite(flex + foot.lengthSq() + hand.lengthSq()));
        if (foot.y - rest[i].y < .001) planted++;
        if (!challenge && phase <= stance) {
          // A planted ankle remains on the treadmill at constant height and speed.
          ankleDrift = Math.max(ankleDrift, Math.abs(foot.y - rest[i].y));
          if (!p.previous || phase < .001) p.speed = undefined;
          else {
            const step = p.previous.z - foot.z;
            assert.ok(step > 0);
            if (p.speed !== undefined) ankleDrift = Math.max(ankleDrift, Math.abs(step - p.speed));
            p.speed = step;
            ankleDrift = Math.max(ankleDrift, Math.abs(foot.x - p.previous.x));
          }
          p.previous = foot;
        } else p.previous = undefined;
      }
      if (planted === 2) doubleSupport++;
      if (!planted) flight++;
    }
    assert.ok(ankleDrift < .001 && kneeChange < .3, 'Foot slip or abrupt knee lock');
    if (challenge) assert.ok(descent > .17 * length, 'Missing squat');
    else if (mode === 'walk') assert.ok(doubleSupport && !flight, 'Missing walk double support');
    else assert.ok(flight && !doubleSupport, 'Missing running flight');
    for (const p of trace) {
      assert.ok(p.clearance > length * (mode === 'walk' ? .07 : .24), 'Insufficient swing clearance');
      assert.ok(p.maxFlex > .6 && p.maxFlex < 2.45, 'Knee flexion out of bounds');
      if (!challenge) assert.ok(p.opposition > 0, 'Arms and legs should oppose');
    }
    drive('turn', 0);
    assert.ok(position('hips').distanceTo(hips) < 1e-6);
    assert.ok(sides.every((side,i) => position(side + 'Foot').distanceTo(rest[i]) < 1e-6));
    assert.ok(bone('leftLowerArm').quaternion.w === 1);
    console.log(file, mode, challenge ? 'squat depth mm' : 'max ankle drift mm', ((challenge ? descent : ankleDrift) * 1000).toFixed(4),
      'peak lift mm', trace.map(p => Math.round(p.clearance * 1000)), 'flight frames', flight);
  }
}
