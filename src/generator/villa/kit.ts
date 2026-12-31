import * as THREE from 'three';
import type { Look, VenueBuilder } from '../../venues/kit';
import { rng } from '../../core/math';
import { profileLoft } from '../../core/profile-loft';
import type { VillaRecipe } from '../recipe';
import type { Surface } from '../scene';

export type VillaOptions = Omit<VillaRecipe, 'kind' | 'version'>;

export const upper = 3.6;
export const ceiling = 3.24;

const finish = (color: string, rough = .72, metal = 0): Look => ({ color, rough, metal });
const glow = (color: string, intensity: number): Look => ({ color, emissive: color, glow: intensity });

// Named finishes keep the exported swatches editable. Vary the soft furnishings without
// changing the stone and timber colours when generating another take of the same house.
export function palette(builder: VenueBuilder, seed: number) {
  const accents = [
    ['#c46035', '#245558', '#d99e43'], ['#9b4333', '#304e61', '#da934b'],
    ['#b77d47', '#3a5747', '#b25140'], ['#b24431', '#2a4a50', '#c78c60'],
  ];
  const [warm, cool, ochre] = accents[Math.floor(rng(seed)() * accents.length)];
  const finishes = {
    lime: finish('#f4eedf'), solar: finish('#344459', .23, .43), grout: finish('#a99b88'),
    chalk: finish('#e3d6bb'), stone: finish('#d7c6a9'), sand: finish('#cfbc9f'),
    ash: finish('#998875'), smoke: finish('#73675a'), basalt: finish('#393936'),
    bronze: finish('#362d28', .38, .53), brass: finish('#d69b54', .33, .66),
    steel: finish('#bdc5c7', .22, .77), ink: finish('#202623', .35, .36),
    walnut: finish('#59331f', .52), cedar: finish('#a76033', .52),
    teak: finish('#b97742', .51), honey: finish('#c38550', .48), oak: finish('#cc9960', .5),
    glass: { ...finish('#6fa8b0', .11, .19), opacity: .24 },
    linen: finish('#f7f0dc', .96), canvas: finish('#e3ccaa', .93),
    boucle: finish('#d7bc98', .98), porcelain: finish('#fff6e0', .21),
    clay: finish(warm), velvet: finish(cool, .92), ochre: finish(ochre),
    awning: { ...finish('#fbf3d6', .99), side: 'double' },
    stripe: { ...finish(warm, .99), side: 'double' },
    fern: finish('#436438'), jade: finish('#62834c'), sage: finish('#91a556'),
    agave: finish('#608778'), leaf: finish('#265949'), soil: finish('#524034'),
    water: { ...finish('#159cae', .13, .18), opacity: .65 },
    deep: finish('#187e91', .32), lagoon: finish('#36a4ae', .39), foam: finish('#7acccb', .32),
    amber: glow('#ffb454', 2.4), opal: glow('#ffdea0', 1.35),
  } satisfies Record<string, Look>;
  const grain: Partial<Record<keyof typeof finishes, Surface['grain']>> = {
    oak: 'oak', teak: 'oak', honey: 'oak', cedar: 'oak', walnut: 'walnut',
    chalk: 'travertine', stone: 'travertine', sand: 'travertine', lime: 'stucco',
    boucle: 'linen', linen: 'linen', canvas: 'linen', velvet: 'linen', awning: 'linen',
  };
  for (const name of Object.keys(finishes) as (keyof typeof finishes)[]) {
    const material = builder.material(finishes[name]);
    material.name = name;
    if (grain[name]) material.userData.grain = grain[name];
  }
  return finishes;
}

export type Villa = VillaOptions & {
  b: VenueBuilder;
  m: ReturnType<typeof palette>;
  fine: boolean;
};

/** Straight rail or tapered stem from one known endpoint to another. */
export function rod(b: VenueBuilder, a: THREE.Vector3, end: THREE.Vector3, r: number, look: Look, tip = r, segments = 8) {
  const delta = end.clone().sub(a);
  const geo = new THREE.CylinderGeometry(tip, r, delta.length(), segments);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
  const mid = a.clone().lerp(end, .5);
  b.mesh(geo.translate(mid.x, mid.y, mid.z), look);
}

export function battens({ b, m, fine }: Villa, x: number, y: number, z: number, width: number, height: number) {
  b.box([width, height, .045], [x, y, z], m.walnut);
  const count = Math.ceil(width / (fine ? .062 : .13)), step = width / count;
  for (let i = 0; i < count; i++) {
    b.box([step * .68, height - .01, .04], [x - width / 2 + step * (i + .5), y, z + .04], i % 4 === 0 ? m.teak : m.cedar);
  }
}

/** Thin walled ceramics, with a lip and a recessed inner face. */
export function vase({ b, fine }: Villa, x: number, y: number, z: number, r: number, h: number, finish: Look) {
  const mat = b.material(finish);
  const mesh = profileLoft({
    flutes: fine ? 8 : 4, segments: fine ? 32 : 16, bevelSteps: fine ? 2 : 1,
    profile: [
      { y: 0, rx: r * .48 }, { y: h * .04, rx: r * .72, relief: .025 },
      { y: h * .36, rx: r, relief: .055 }, { y: h * .58, rx: r * .94, relief: .055 },
      { y: h * .8, rx: r * .49 }, { y: h, rx: r * .4, bevel: r * .028 },
      { y: h, rx: r * .31, crease: true }, { y: h * .78, rx: r * .41 },
      { y: h * .53, rx: r * .82 }, { y: h * .34, rx: r * .87 }, { y: h * .06, rx: r * .53 },
    ],
  }, {
    name: mat.name, color: '#' + mat.color.getHexString(), roughness: mat.roughness,
    metalness: mat.metalness, alpha: 'opaque', doubleSided: false,
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(mesh.uvs, 2));
  g.setIndex(new THREE.BufferAttribute(mesh.groups[0].indices, 1));
  b.mesh(g.translate(x, y, z), mat);
}

/** Downlights can remain in a cutaway only with the slab they attach to. */
export function spot({ b, m, fine }: Villa, x: number, y: number, z: number) {
  b.cylinder(.089, .082, .024, [x, y - .01, z], m.bronze, { seg: fine ? 14 : 8 });
  b.cylinder(.062, .062, .009, [x, y - .026, z], m.opal, { seg: fine ? 14 : 8 });
}
