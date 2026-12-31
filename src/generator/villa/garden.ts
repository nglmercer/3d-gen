import * as THREE from 'three';
import { rng } from '../../core/math';
import type { Look } from '../../venues/kit';
import { rod, upper, type Villa } from './kit';

const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const radial = (angle: number, length: number, y: number) =>
  new THREE.Vector3(Math.cos(angle) * length, y, Math.sin(angle) * length);

/** Leaves share a material batch. Each strip bends twice, widening along a
 * horizontal tangent before the free end droops towards the ground. */
function foliage({ b }: Villa) {
  const surfaces = new Map<Look, { p: number[]; indices: number[] }>();
  function blade(look: Look, base: THREE.Vector3, elbow: THREE.Vector3, end: THREE.Vector3, tangent: THREE.Vector3) {
    let batch = surfaces.get(look);
    if (!batch) {
      batch = { p: [], indices: [] };
      surfaces.set(look, batch);
    }
    const { p, indices } = batch, i = p.length / 3;
    for (const [point, spread] of [[base, .38], [elbow, 1]] as const) {
      for (const s of [-spread, spread]) {
        p.push(point.x + tangent.x * s, point.y + tangent.y * s, point.z + tangent.z * s);
      }
    }
    p.push(end.x, end.y, end.z);
    indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2, i + 2, i + 3, i + 4);
  }
  function finish() {
    for (const [material, { p, indices }] of surfaces) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      b.material(material).side = THREE.DoubleSide;
      b.mesh(g, material);
    }
  }
  return { blade, finish };
}

type Leaves = ReturnType<typeof foliage>;
function palm(v: Villa, leaves: Leaves, start: THREE.Vector3, height: number, lean: number, spread: number, key: number) {
  const { b, m, fine, seed } = v;
  const random = rng(seed + key);
  const rings = fine ? 28 : 13;
  let crown = start;
  for (let i = 1; i <= rings; i++) {
    const u = i / rings;
    const top = start.clone().add(new THREE.Vector3(lean * Math.sin(u * 1.74), u * height, .44 * u * u));
    const r = .137 + .1 * (1 - u) ** 5 + .04 * u ** 4;
    rod(b, crown, top, r + .012, i % 4 ? m.ash : m.smoke, r - .012, fine ? 11 : 8);
    crown = top;
  }
  const count = fine ? 17 : 13, pairs = fine ? 27 : 14;
  for (let i = 0; i < count; i++) {
    const angle = i * goldenAngle + .3 * random();
    const pitch = i / (count - 1);
    const length = spread * (1.16 - pitch * .65) * (.89 + .16 * random());
    const drop = spread * (pitch * 1.3 - .56);
    const spine = (t: number) => crown.clone().add(radial(angle, t * length, t * drop + 1.83 * t * (1 - t) * spread));
    const path = new THREE.QuadraticBezierCurve3(crown, spine(.5).add(new THREE.Vector3(0, .4575 * spread, 0)), spine(1));
    b.mesh(new THREE.TubeGeometry(path, fine ? 10 : 6, .017, 5), m.fern);
    for (let j = 0; j < pairs; j++) for (const s of [-1, 1]) {
      const u = .09 + .893 * (j + .35 * random()) / pairs;
      const width = spread * (.125 + .13 * Math.sin(u * Math.PI)) * (1 - u ** 4) * (.86 + .24 * random());
      const side = angle + s * (1.29 - .58 * u);
      const hue = pitch + .48 * random();
      const look = hue < .61 ? m.leaf : hue < 1.11 ? m.fern : m.jade;
      const base = spine(u);
      const elbow = base.clone().add(radial(side, width * .62, -width * .11));
      const tip = base.clone().add(radial(side, width, -width * (.54 + .37 * random())));
      const tangent = radial(side + Math.PI / 2, .71 * length / pairs, -.015);
      leaves.blade(look, base, elbow, tip, tangent);
    }
  }
}

/** The inner spears stand upright while outer leaves spread over the rim. */
function agave(v: Villa, leaves: Leaves, base: THREE.Vector3, radius: number, key: number, lush = false) {
  const { m, fine, seed } = v;
  const random = rng(seed + key * 1777);
  const count = fine ? 24 : 13;
  const colours = lush ? [m.fern, m.jade, m.sage] : [m.leaf, m.agave, m.jade];
  for (let i = 0; i < count; i++) {
    const t = i / count, angle = i * goldenAngle + .34 * random();
    const r = radius * (1 - .86 * t) * (.81 + .24 * random());
    const h = radius * (.19 + 1.38 * t) * (.81 + .26 * random());
    const elbow = base.clone().add(radial(angle, r * .43, h * .53 + radius * .17));
    const end = base.clone().add(radial(angle, r, h));
    const tangent = radial(angle + Math.PI / 2, radius * (.092 + .06 * random()), .016);
    leaves.blade(colours[Math.floor(2.98 * random())], base, elbow, end, tangent);
  }
}

function potted(v: Villa, leaves: Leaves, base: THREE.Vector3, radius: number, key: number) {
  const { b, m, fine } = v;
  const h = radius * 1.65;
  b.lathe([[.78 * radius, 0], [radius, h], [.86 * radius, h], [.84 * radius, .84 * h]],
    base.toArray(), m.stone, fine ? 20 : 10);
  const top = base.clone();
  top.y += h * .89;
  b.cylinder(.9 * radius, .9 * radius, .035, top.toArray(), m.soil, { seg: fine ? 20 : 10 });
  agave(v, leaves, top, radius * 1.82, key);
}

/** Roof planters grow trailing shoots independently of the plants at grade.
 * Cropping away the upper floor never rerolls the garden below. */
function planter(v: Villa, leaves: Leaves, centre: THREE.Vector3, width: number, key: number) {
  const { b, m, seed, fine } = v;
  const random = rng(seed + key);
  const { x, y, z } = centre;
  b.box([width, .411, .488], [x, y + .2, z], m.sand);
  b.box([width - .099, .048, .389], [x, y + .394, z], m.soil);
  const plants = Math.ceil(width * 3.5);
  for (let i = 0; i < plants; i++) {
    const dx = x + width * ((i + .5) / plants - .5);
    agave(v, leaves, new THREE.Vector3(dx, y + .416, z), .183 + .184 * random(), key + i, true);
    const fall = .14 + .63 * random();
    const start = new THREE.Vector3(dx, y + .426, z + .15);
    const end = new THREE.Vector3(dx + .068, y + .433 - fall, z + .351);
    const steps = Math.ceil(fall * (fine ? 21 : 11));
    for (let j = 0; j < steps; j++) {
      const stem = start.clone().lerp(end, j / steps);
      stem.z = z + .297 + .031 * Math.sin(j);
      for (const s of [-1, 1]) {
        const elbow = stem.clone().add(new THREE.Vector3(s * .052, -.043, .033));
        const tip = stem.clone().add(new THREE.Vector3(s * .083, -.123, .017));
        leaves.blade(random() > .5 ? m.jade : m.fern, stem, elbow, tip, new THREE.Vector3(s * .034, .022, .005));
      }
    }
  }
}

export function garden(v: Villa) {
  const { b, m, fine, seed } = v;
  b.section('Palm garden', 'static');
  const leaves = foliage(v);
  palm(v, leaves, new THREE.Vector3(-9.21, -.14, 4.36), 6.68, -.464, 2.81, 116);
  palm(v, leaves, new THREE.Vector3(-9.54, -.14, -2.83), 4.92, .025, 2.65, 317);
  palm(v, leaves, new THREE.Vector3(9.384, -.14, -1.805), 6.42, .71, 2.48, 273);
  for (const side of [-1, 1]) {
    const random = rng(seed + 148 * side);
    for (let i = 0; i < 36; i++) {
      const x = side * (8.772 + .984 * random()), z = -5.37 + .42 * i;
      const r = .23 + .49 * random();
      agave(v, leaves, new THREE.Vector3(x, -.133, z), r, 814 * side + i, i % 3 !== 1);
    }
    if (fine) for (let i = 0; i < 52; i++) {
      const x = side * (8.565 + 1.544 * random()), z = -5.64 + 15.41 * random();
      const r = .07 + .196 * random();
      const rock = new THREE.IcosahedronGeometry(r, 0).scale(1, .68, .84).rotateY(random() * Math.PI);
      b.mesh(rock.translate(x, -.083, z), i % 3 ? m.ash : m.sand);
    }
  }
  for (const x of [-6.876, 6.931]) {
    potted(v, leaves, new THREE.Vector3(x, 0, -1.606), .323, x * 1000);
    potted(v, leaves, new THREE.Vector3(x, 0, 2.832), .284, x * 1001);
  }
  potted(v, leaves, new THREE.Vector3(-1.883, 0, -2.135), .361, 118);
  potted(v, leaves, new THREE.Vector3(7.578, 0, 8.874), .368, 119);
  for (const s of [-1, 1]) {
    for (const [i, x] of [3.422, 6.818].entries()) {
      potted(v, leaves, new THREE.Vector3(x * s, -.091, -4.982), .465 - i * .066, 1022 + 2 * s + i);
    }
  }
  leaves.finish();
  if (v.cutaway) return;
  b.section('Roof planting', 'upper');
  const roof = foliage(v);
  potted(v, roof, new THREE.Vector3(4.178, upper + .049, 3.911), .385, 55);
  potted(v, roof, new THREE.Vector3(7.07, upper, .995), .358, 73);
  for (const x of [-3.03, -1.821, -.612]) {
    b.box([.084, .105, .604], [x, upper - .05, 4.798], m.bronze);
    b.box([.084, .25, .08], [x, upper - .125, 4.779], m.bronze);
  }
  planter(v, roof, new THREE.Vector3(-1.821, upper, 4.883), 3.372, 109);
  planter(v, roof, new THREE.Vector3(-5.626, upper + .04, 3.444), 3.226, 188);
  roof.finish();
}
