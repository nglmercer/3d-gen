import * as THREE from 'three';
import { rng } from '../../core/math';
import { rod, type Villa } from './kit';
import { cushion } from './interior';

/** The pool stops at an overflow lip. Keep the entire basin clear of the foundations. */
export function foundations({ b, m }: Villa) {
  b.box([20.86, .13, 16.06], [0, -1.4745, 2.1], m.basalt);
  b.box([16.4, 1.154, 9.7], [0, -.832, .3], m.smoke);
  b.box([16.4, 1.287, 1.45], [0, -.766, -5.275], m.sand);
  b.box([6.6, 1.287, 5.05], [4.9, -.766, 7.675], m.smoke);
  b.box([6.58, .107, .06], [4.9, -.248, 10.206], m.bronze);
  b.box([6.32, .021, .033], [4.9, -.281, 10.239], m.amber);
  for (let i = 0; i < 16; i++) b.box([1.013, .043, 1.424], [(i - 7.5) * 1.025, -.112, -5.28], m.chalk);
  for (const side of [-1, 1]) {
    b.box([2.288, 1.189, 16.184], [side * 9.344, -.815, 2.1], m.smoke);
    b.box([2.28, .102, 16.14], [side * 9.35, -.171, 2.1], m.soil);
    b.box([.142, .28, 16.2], [side * 10.429, -.131, 2.1], m.sand);
    for (const z of [-5.924, 10.124]) b.box([2.16, .27, .152], [side * 9.28, -.136, z], m.stone);
  }
}

const poolWidth = 9.4, poolDepth = 4.26;
const poolX = -3.1, poolZ = 7.58;

/** Cross two sets of long ripples and a shorter capillary wave. Perturbing
 * actual vertices keeps water highlights visible in portable PBR viewers. */
function ripples({ b, m, fine, seed }: Villa) {
  const g = new THREE.PlaneGeometry(poolWidth, poolDepth, fine ? 116 : 39, fine ? 60 : 20);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, phase = rng(seed + 39)() * Math.PI * 2;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const u = 15 * z + Math.sin(x * 5 + phase) + 3 * x;
    const v = 10 * z - 6.6 * x + 1.35 * Math.cos(z * 5 - phase);
    const h = .009 * Math.sin(u) + .008 * Math.sin(v) + .004 * Math.cos(28 * z - 7 * x + phase);
    p.setY(i, -.105 + h);
  }
  g.computeVertexNormals();
  b.mesh(g, m.water, { cast: false });
}

function pool(v: Villa) {
  const { b, m, fine, seed } = v;
  b.section('Overflow pool', 'static');
  const random = rng(seed + 119);
  b.at(poolX, 0, poolZ, 0, () => {
    b.box([9.4, .071, 4.26], [0, -1.374, 0], m.deep);
    const cols = fine ? 23 : 12, rows = fine ? 11 : 5;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = ((i + .5) / cols - .5) * poolWidth, z = ((j + .5) / rows - .5) * poolDepth;
      const tone = random();
      b.box([poolWidth / cols - .013, .032, poolDepth / rows - .013], [x, -1.33, z],
        tone > .84 ? m.foam : tone > .3 ? m.lagoon : m.deep);
    }
    b.box([9.4, 1.4, .3], [0, -.709, -2.28], m.deep);
    b.box([.4, 1.4, 5.05], [-4.9, -.709, .095], m.sand);
    b.box([.034, 1.29, 4.26], [-4.695, -.734, 0], m.deep);
    b.box([.063, 1.32, 4.26], [4.67, -.75, 0], m.lagoon);
    for (let i = 0; i < 13; i++) {
      b.box([.717, .075, .326], [-4.34 + i * .723, -.033, -2.271], m.lime);
    }
    for (let i = 0; i < 7; i++) b.box([.414, .075, .71], [-4.9, -.033, -2.068 + i * .72], m.stone);
    b.box([9.4, 1.275, .225], [0, -.774, 2.235], m.deep);
    b.box([9.399, .473, .239], [0, -.352, 2.232], m.water, { cast: false });
    b.box([9.4, .918, .269], [0, -.946, 2.236], m.basalt);
    b.box([9.4, .805, .249], [0, -1.006, 2.495], m.sand);
    b.box([9.4, .085, .23], [0, -.617, 2.4], m.lagoon);
    for (let i = 0; i < 5; i++) {
      const x = 4.476 - i * .337, y = -.276 - i * .211;
      b.box([.336, y + 1.32, 4.26], [x, y / 2 - .66, 0], m.foam);
      b.box([.055, .022, 4.245], [x - .14, y + .004, 0], m.lagoon);
    }
    for (const z of [-.283, .283]) {
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-4.916, -.02, z), new THREE.Vector3(-4.916, .462, z),
        new THREE.Vector3(-4.658, .614, z), new THREE.Vector3(-4.42, .462, z),
        new THREE.Vector3(-4.42, -1.14, z),
      ]);
      b.mesh(new THREE.TubeGeometry(path, fine ? 22 : 12, .022, 8), m.steel);
    }
    for (let i = 0; i < 4; i++) b.box([.109, .035, .567], [-4.42, -.19 - i * .271, 0], m.steel);
    ripples(v);
  });
}

/** Ten ribbed cloth panels. The hem falls furthest midway between ribs. */
function parasol({ b, m, fine }: Villa) {
  b.cylinder(.024, .035, 2.63, [0, 1.315, 0], m.teak);
  b.cylinder(.302, .37, .117, [0, .0585, 0], m.lime, { seg: 24 });
  b.sphere(.062, [0, 2.66, 0], m.brass);
  const panels = 10, steps = fine ? 6 : 3;
  const span = 2 * Math.PI / panels, radius = 1.612;
  for (let i = 0; i < panels; i++) {
    const pos: number[] = [], indices: number[] = [], uv: number[] = [];
    const a = i * span;
    const tip = new THREE.Vector3(Math.cos(a) * radius, 2.124, Math.sin(a) * radius);
    rod(b, new THREE.Vector3(0, 2.617, 0), tip, .018, m.oak, .014, 6);
    rod(b, new THREE.Vector3(0, 1.906, 0), tip.lerp(new THREE.Vector3(0, 2.617, 0), .64), .018, m.teak, .014, 6);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, arc = Math.sin(t * Math.PI);
      const u = (1 - t) * Math.cos(a) + t * Math.cos(a + span);
      const w = (1 - t) * Math.sin(a) + t * Math.sin(a + span);
      for (let k = 0; k < 4; k++) {
        const r = [.02, .55, 1, 1][k];
        const y = 2.641 - r * .498 - arc * .07 * r - (k === 3 ? .105 : 0);
        pos.push(u * radius * r, y, w * radius * r);
        uv.push(t, k / 3);
        if (j && k) {
          const n = j * 4 + k;
          indices.push(n - 5, n - 1, n, n, n - 4, n - 5);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    b.mesh(g, i % 2 ? m.awning : m.stripe);
  }
}

function chaise(v: Villa) {
  const { b, m } = v;
  for (const s of [-1, 1]) {
    b.box([.06, .095, 2.168], [s * .385, .236, 0], m.teak);
    for (const z of [-.866, .844]) b.box([.077, .223, .077], [s * .385, .111, z], m.walnut);
    b.box([.057, .129, .671], [s * .385, .496, -.617], m.teak, { rx: .71 });
  }
  for (let i = 0; i < 14; i++) b.box([.764, .036, .111], [0, .215, -.941 + i * .15], m.teak);
  cushion(v, [.717, .131, 1.434], [0, .313, .352], m.linen, .05);
  cushion(v, [.717, .147, .947], [0, .609, -.653], m.linen, .059, .74);
  cushion(v, [.573, .119, .213], [0, .861, -.73], m.canvas, .051, .74);
  cushion(v, [.728, .032, .402], [0, .391, .637], m.velvet, .013);
  for (const z of [.465, .808]) b.box([.718, .01, .018], [0, .407, z], m.linen);
}

export function terrace(v: Villa) {
  const { b, m, fine } = v;
  pool(v);
  b.section('Sun terrace', 'static');
  const n = fine ? 36 : 18;
  for (let i = 0; i < n; i++) {
    b.box([4.911, .132, 5.05 / n - .009], [5.744, -.066, 5.15 + (i + .5) * 5.05 / n], i % 4 === 0 ? m.teak : m.honey);
  }
  for (let i = 0; i < 7; i++) {
    const z = 5.15 + (i + .5) * 5.05 / 7;
    b.box([1.408, .144, .685], [2.512, -.072, z], m.chalk);
    b.box([.208, .143, .707], [1.687, -.071, z], m.lime);
  }
  for (const x of [4.286, 6.097]) b.at(x, 0, 7.771, -.282, () => chaise(v));
  b.at(5.458, 0, 6.438, 0, () => parasol(v));
  b.cylinder(.256, .205, .415, [5.19, .207, 7.955], m.clay, { seg: 24 });
  b.cylinder(.291, .29, .05, [5.19, .435, 7.955], m.lime, { seg: 24 });
  for (const x of [5.1, 5.291]) b.cylinder(.053, .041, .133, [x, .526, 7.955], m.glass);
  for (const x of [-8.34, 8.34]) for (const z of [-4.422, 3.69, 6.833, 9.772]) {
    b.box([.152, .471, .152], [x, .103, z], m.ink);
    b.box([.133, .107, .133], [x, .389, z], m.opal);
    b.box([.178, .024, .178], [x, .451, z], m.bronze);
  }
}
