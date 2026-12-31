/** Exercise both the unchanged character export path and the generated car in Ara's actual rider system. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Animator } from '../src/core/anim/evaluate';
import { clipById } from '../src/core/anim/clips';
import { withoutImages } from '../src/core/glb';
import { buildHuman } from '../src/core/human';
import { registerPropModel, unregisterPropModel } from '../src/core/props/prop-models';
import { DEFAULT_VEHICLE_STYLE, vehicleStyleForModel } from '../src/core/props/vehicles';
import { DEFAULT_EXPORT, planExport, runExport } from '../src/export';
import { createKernel, generateScene, exportScene } from '../src/generator';
import { generateActor } from '../src/generator/actor';
import { loadPropModel } from '../src/three/props/prop-loader';
import { Vehicle } from '../src/three/props/vehicle';
import { nodeLibrary } from './node-assets';

const lib = await nodeLibrary();
await assert.rejects(generateActor(lib, {}, ['invalid']), /clip IDs/);
const { character, clips, glb } = await generateActor(lib);
const original = await runExport(lib, character, planExport(character, {
  ...DEFAULT_EXPORT, format: 'glb', clips: ['idle', 'walk'], vehicleFile: false, stageProps: false,
}));
assert.deepEqual(glb, original.data);
const loaded = await new GLTFLoader().parseAsync(withoutImages(Uint8Array.from(glb).buffer), '');
assert.equal(loaded.animations.length, 2);
assert.equal(clips.size, 2);
const skins: T.SkinnedMesh[] = [];
loaded.scene.traverse(o => { if (o instanceof T.SkinnedMesh) skins.push(o); });
assert.ok(skins.length);
const skin = skins[0];
assert.equal(skin.skeleton.bones.length, character.rig.bones.length);
assert.ok(character.mesh.morphs && character.mesh.morphs.names.length > 0);
assert.deepEqual(Object.keys(skin.morphTargetDictionary!), character.mesh.morphs.names);
const mixer = new T.AnimationMixer(loaded.scene);
mixer.clipAction(loaded.animations[1]).play();
const frames = clips.get('walk')!.frames;
for (const tick of [0, 4, 12]) {
  mixer.setTime(tick / 30);
  const frame = frames[tick];
  skin.skeleton.bones.forEach((bone, i) => {
    const q = new T.Quaternion(...frame.rot[i]);
    assert.ok(bone.quaternion.angleTo(q) < .002, 'animation drift on ' + bone.name);
  });
  frame.morph!.forEach((v, i) => assert.ok(Math.abs(skin.morphTargetInfluences![i] - v) < .0001));
}
console.log('Actor GLB identical to Ara export, walk samples match', createHash('sha256').update(glb).digest('hex'));

function checkLights(car: Vehicle) {
  const lamps = new Map<string, T.MeshStandardMaterial>();
  car.group.traverse(o => {
    if (o instanceof T.Mesh && o.material instanceof T.MeshStandardMaterial && o.material.userData.ara_role)
      lamps.set(o.material.name, o.material);
  });
  const intensity = (name: string) => lamps.get('Vehicle ' + name)!.emissiveIntensity;
  car.setLights(0);
  const head = intensity('headlight'), tail = intensity('tail lamps'), reverse = intensity('reversing lamp');
  car.setLights(1, 0, { left: true, reverse: true });
  assert.ok(intensity('tail lamps') > tail && intensity('reversing lamp') > reverse);
  assert.ok(intensity('indicator left') > intensity('indicator right'));
  car.setLights(0, 1, { right: true });
  assert.ok(intensity('headlight') > head && intensity('reversing lamp') === reverse);
  assert.ok(intensity('indicator right') > intensity('indicator left'));
}

function checkSteeringExport(car: Vehicle, steering: T.Object3D, passenger: boolean) {
  const { mesh, rig, bake } = car.asset();
  const wheel = passenger ? steering : car.group.getObjectByName('Steering_rim')!.parent!;
  const joints = rig.bones.filter(b => b.name.endsWith('_' + wheel.name));
  assert.equal(joints.length, 1, 'exactly one steering wheel in the exported rig');
  const joint = rig.bones.indexOf(joints[0]);
  let vertices = 0;
  wheel.traverse(o => { if (o instanceof T.Mesh) vertices += o.geometry.attributes.position.count; });
  assert.equal(mesh.joints!.filter((j, i) => i % 4 === 0 && j === joint).length, vertices);
  if (passenger) return;

  // A sports car can be exported with both upright and reclined driving clips.
  const seat = car.fit.average('hip').y;
  for (const id of ['drive_sports_car', 'drive_car']) {
    const clip = clipById.get(id)!, animation = bake(clip);
    for (const tick of [0, 18, 57]) {
      const pose = car.fit.fromFrame(car.fit.animator.frame(clip, animation.times[tick]));
      const hands = (pose.left.y + pose.right.y) / 2 + seat - pose.hip.y;
      const hub = animation.frames[tick].rootPos.get(joint)![1];
      assert.ok(Math.abs(hub - hands) < 1e-5, `${id} steering misses the hands by ${hub - hands} m`);
    }
  }
}

const shorter = await buildHuman(lib, { ...character.params, rig: 'game', height: .27, gender: 0, proportions: .82 });
assert.ok(shorter.rig && shorter.height < character.height);
const scene = generateScene({ kind: 'coupe' }, await createKernel());
const prop = await loadPropModel(exportScene(scene).buffer, { textures: false });
registerPropModel(prop);
try {
  const style = vehicleStyleForModel('sports_car', 'prop:' + prop.manifest.id, DEFAULT_VEHICLE_STYLE);
  assert.equal(style.color, prop.paint);
  for (const rig of [character.rig, shorter.rig]) for (const passenger of [false, true]) {
    const drive = clipById.get(passenger ? 'sit_sports_car_passenger' : 'drive_sports_car')!;
    const car = new Vehicle('sports_car', rig, new Animator(rig), drive, style);
    try {
      checkLights(car);
      const wheels: T.Object3D[] = [], doors: T.Object3D[] = [];
      car.group.traverse(o => {
        if (o.userData.wheelRadius) wheels.push(o);
        if (o.userData.doorSide) doors.push(o);
      });
      assert.equal(wheels.length, 4);
      assert.equal(doors.length, 2);
      const steering = car.group.getObjectByProperty("name", prop.template.children.find(o => o.userData.ara_role === "steering")!.name)!;
      assert.ok(steering.children.length > 0);
      assert.equal(steering.visible, passenger);
      if (rig === character.rig) checkSteeringExport(car, steering, passenger);
      car.update(0, undefined, 1);
      for (const wheel of wheels) {
        assert.ok(Math.abs(wheel.rotation.x * wheel.userData.wheelRadius - 1) < 1e-5);
        assert.ok(Math.abs(wheel.getWorldPosition(new T.Vector3()).y - wheel.userData.wheelRadius) < 0.005);
      }
      const front = wheels.filter(w => w.children.some(o => o.userData.ara_axle === 'front'));
      assert.equal(front.length, 2);
      for (const bend of [.08, -.08, 0]) {
        car.steer(bend);
        for (const wheel of wheels) assert.equal(Math.sign(wheel.rotation.y), front.includes(wheel) ? Math.sign(bend) : 0);
      }
      const board = clipById.get(passenger ? 'board_sports_car_passenger' : 'board_sports_car')!;
      car.update(board.duration * .45, undefined, undefined, board);
      for (const door of doors) {
        const moving = door.userData.ara_side === (passenger ? 'right' : 'left');
        assert.equal(Math.abs(door.rotation.y) > .2, moving);
        if (moving) assert.ok(door.children.length && door.rotation.y * door.userData.doorSide < 0);
      }
      car.update(board.duration, undefined, undefined, board);
      assert.ok(doors.every(o => o.rotation.y === 0), 'boarding ends with both doors closed');
      car.update(0);
      assert.ok(doors.every(o => o.rotation.y === 0));
      const anchor = car.group.getObjectByProperty('name', prop.template.children.find(o =>
        o.userData.ara_role === (passenger ? 'seat_passenger' : 'seat_driver'))!.name)!;
      const hip = car.fit.average('hip');
      assert.ok(anchor.getWorldPosition(new T.Vector3()).distanceTo(hip) < .025);
    } finally { car.dispose(); }
  }
} finally { unregisterPropModel(prop.manifest.id); }
console.log('Both rider sizes passed driver and passenger anchors, boarding, steering, lights and wheel contact');
