/** A linked guest's own vehicle choice must never move them off their host's seat. */
import assert from 'node:assert/strict';
import { buildHuman } from '../src/core/human';
import { DEFAULT_PARAMS } from '../src/core/params';
import { registerPropModel, unregisterPropModel } from '../src/core/props/prop-models';
import { DEFAULT_VEHICLE_STYLE, vehicleStyleForModel } from '../src/core/props/vehicles';
import { createKernel, exportScene, generateScene } from '../src/generator';
import { StudioActor } from '../src/studio/actor';
import { beat, newActor, newProject } from '../src/studio/project';
import { passengerFrame } from '../src/studio/vehicle-performance';
import { VehicleStage } from '../src/studio/vehicle-stage';
import { loadPropModel } from '../src/three/props/prop-loader';
import { nodeLibrary } from './node-assets';

const scene = generateScene({ kind: 'coupe', detail: 'draft' }, await createKernel());
const model = await loadPropModel(exportScene(scene).buffer, { textures: false });
const body = await buildHuman(await nodeLibrary(), {
  ...DEFAULT_PARAMS, detail: 'low', rig: 'game', faceShapes: false, outfit: 'none', hair: 'none',
});
const mesh = { ...body.mesh, materials: body.mesh.materials.map(m => ({
  ...m, map: undefined, roughnessMap: undefined, normalMap: undefined,
})) };
const hips = body.rig!.bones.findIndex(b => b.name === 'Hips');
registerPropModel(model);
try {
  const style = vehicleStyleForModel('sports_car', 'prop:' + model.manifest.id, DEFAULT_VEHICLE_STYLE);
  const actor = (imported: boolean) => new StudioActor({
    ...body, mesh, params: { ...body.params, vehicleStyle: imported ? style : DEFAULT_VEHICLE_STYLE },
  }, () => { throw Error('Unexpected texture request'); });
  const driver = actor(true);
  const project = newProject();
  const drive = { ...beat('drive_sports_car', 5), vehicleId: 'shared' };
  const ride = { ...drive, vehicleSeat: 'front-passenger' as const };
  project.actors = [
    { ...newActor(undefined, 'low', 'driver'), beats: [drive] },
    { ...newActor(undefined, 'low', 'guest'), beats: [ride] },
  ];
  const { driver: operator, passenger: seat } = model.seats;
  assert.ok(seat);
  try {
    for (const guestStyle of ['default', 'matching', 'asymmetric seat']) {
      // An imported seat offset may differ on all three axes from the built-in car.
      if (guestStyle === 'asymmetric seat') seat.set(seat.x - .04, seat.y + .025, seat.z + .03);
      const imported = guestStyle !== 'default';
      const guest = actor(imported);
      try {
        const bodies = new Map([['driver', driver.vehicleBody], ['guest', guest.vehicleBody]]);
        const state = new VehicleStage(project, 0, bodies).actor(project.actors[1]);
        const frame = passengerFrame(guest.animator, ride, 0, state, guest.scale, 0);
        const [x, y, z] = guest.animator.positions(frame)[hips], host = driver.vehicleBody.hip(drive.clip);
        const error = Math.hypot(x + state.seatShift[0] - host[0] - (seat.x - operator.x) * driver.scale,
          y - seat.y * driver.scale, z + state.seatShift[2] - host[2] - (seat.z - operator.z) * driver.scale);
        assert.ok(error < .002, 'seat error in metres for ' + guestStyle + ' = ' + error);
      } finally { guest.dispose(); }
    }
  } finally { driver.dispose(); }
} finally { unregisterPropModel(model.manifest.id); }
console.log('Studio shared coupé passengers match the actual seat with both default and imported styles');
