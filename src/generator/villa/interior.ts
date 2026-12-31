import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../core/math';
import type { Look } from '../../venues/kit';
import { battens, ceiling, rod, upper, vase, type Villa } from './kit';
import { stonework } from './architecture';

/** RoundedBoxGeometry is triangle soup. Weld the shared fillets before export. */
export function cushion({ b, fine }: Villa, size: [number, number, number], at: [number, number, number], material: Look, radius: number, tilt = 0) {
  const g = new RoundedBoxGeometry(...size, fine ? 2 : 1, Math.min(...size.map(n => n * .46), radius));
  b.mesh(mergeVertices(g, .00001).rotateX(tilt).translate(...at), material);
}

function hearth(v: Villa) {
  const { b, m, seed, fine } = v;
  b.section('Hearth and library', 'static');
  b.at(-5.21, 0, -3.79, 0, () => {
    b.box([2.55, ceiling, .53], [0, ceiling / 2, -.031], m.sand);
    b.at(0, .91, .26, 0, () => stonework(v, 2.55, ceiling - .91));
    b.box([2.72, .22, .78], [0, .32, .08], m.basalt);
    b.box([2.42, .51, .05], [0, .662, .244], m.ink);
    b.box([2.21, .055, .064], [0, .49, .29], m.amber);
    if (fine) {
      for (let i = 0; i < 41; i++) b.box([.019, .033, .063], [.052 * (i - 20), .464, .316], m.bronze);
      b.box([2.365, .398, .019], [0, .68, .353], m.glass, { cast: false });
    }
    b.box([2.73, .08, .51], [0, .92, .21], m.walnut);
    b.box([2.05, 1.52, .064], [0, 2.016, .344], m.bronze);
    b.box([1.96, 1.43, .024], [0, 2.016, .385], m.linen);
    // Framed relief of sun, hills and sea in the colours of the room.
    b.cylinder(.335, .335, .021, [.23, 2.205, .407], m.ochre, { rx: Math.PI / 2, seg: fine ? 40 : 18 });
    for (let i = 0; i < 3; i++) {
      const shape = new THREE.Shape();
      shape.moveTo(-.89, 1.38);
      shape.lineTo(.89, 1.38);
      shape.lineTo(.89, 1.92 - .14 * i);
      shape.bezierCurveTo(.5, 2.34 - .38 * i, -.4, 1.51 + i * .12, -.89, 2.15 - i * .24);
      shape.closePath();
      b.mesh(new THREE.ShapeGeometry(shape).translate(0, 0, .42 + .006 * i), [m.clay, m.ash, m.velvet][i]);
    }
  });
  const random = rng(seed + 5);
  for (const [x, width] of [[-6.99, .93], [-3.4, .96]]) {
    b.box([width, 2.96, .066], [x, 1.48, -4.05], m.walnut);
    b.box([width, .54, .44], [x, .27, -3.86], m.cedar);
    for (let i = 0; i < 5; i++) {
      const y = .57 + .53 * i;
      b.box([width, .048, .45], [x, y - .024, -3.85], m.teak);
      if (i % 2) {
        vase(v, x - .1, y, -3.8, .12, .41, m.porcelain);
        if (fine) vase(v, x + .142, y, -3.76, .091, .24, m.clay);
      } else {
        for (let j = 0; j < (fine ? 10 : 6); j++) {
          const h = .19 + .17 * random(), material = [m.linen, m.clay, m.velvet, m.ash, m.ochre][Math.floor(random() * 5)];
          const dx = x + (j - 4) * .076;
          b.box([.069, h, .216], [dx, y + h / 2, -3.777], material);
          if (fine) b.box([.055, .01, .009], [dx, y + .055, -3.667], m.brass);
        }
      }
      b.box([width * .9, .018, .021], [x, y + .48, -3.756], m.opal);
    }
  }
}

function sofa(v: Villa, seats: number, primary: Look, trim: Look) {
  const { b, m } = v;
  const pitch = .82, width = seats * pitch + .32;
  for (const s of [-1, 1]) {
    for (const z of [-.34, .34]) b.cylinder(.042, .032, .16, [s * (width / 2 - .13), .08, z], m.bronze, { seg: 8 });
    cushion(v, [.176, .464, .91], [s * (width / 2 - .08), .41, .005], primary, .055);
  }
  cushion(v, [width - .036, .168, .93], [0, .215, 0], trim, .047);
  for (let i = 0; i < seats; i++) {
    const x = pitch * (i - (seats - 1) / 2);
    cushion(v, [pitch - .01, .168, .74], [x, .367, .099], primary, .057);
    cushion(v, [pitch - .018, .553, .235], [x, .553, -.321], primary, .093, -.16);
    b.seat(x, .451, .146);
  }
  if (seats > 1) for (const side of [-1, 1]) {
    b.at((width / 2 - .432) * side, .65, .035, -.38 * side, () =>
      cushion(v, [.434, .43, .175], [0, 0, 0], side < 0 ? m.clay : m.velvet, .082, -.38));
  }
}

export function lounge(v: Villa) {
  const { b, m, fine } = v;
  hearth(v);
  b.section('Conversation area', 'static');
  b.at(-4.46, 0, .03, 0, () => {
    b.box([4.52, .016, 4.26], [0, .008, 0], m.boucle);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        b.box([4.44, .005, .033], [0, .017, s * (1.89 + i * .058)], i === 0 ? m.clay : m.velvet);
      }
      if (fine) for (let i = 0; i < 54; i++) {
        b.box([.045, .008, .1], [s * 2.29, .008, (i - 26.5) * .077], m.linen, { ry: Math.PI / 2 });
      }
      b.at(1.06 * s, .016, 1.44, Math.PI + .42 * s, () => sofa(v, 1, m.clay, m.walnut));
    }
    b.at(0, .016, -1.51, 0, () => sofa(v, 3, m.linen, m.boucle));
    const seg = fine ? 40 : 18;
    b.cylinder(.27, .39, .298, [.18, .165, -.05], m.walnut, { seg });
    b.cylinder(.65, .61, .064, [.18, .337, -.05], m.porcelain, { seg });
    b.cylinder(.2, .21, .391, [-.65, .21, .25], m.brass, { seg });
    b.cylinder(.34, .32, .046, [-.65, .422, .25], m.velvet, { seg });
    vase(v, -.7, .445, .25, .102, .263, m.porcelain);
    b.box([.28, .04, .22], [.27, .389, .028], m.velvet, { ry: .28 });
    b.box([.24, .03, .21], [.25, .422, .028], m.ochre, { ry: -.17 });
    // Arched standard lamp beside the sofa.
    b.cylinder(.215, .245, .05, [-1.84, .04, -1.39], m.basalt);
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.84, .04, -1.39), new THREE.Vector3(-1.84, 1.67, -1.39),
      new THREE.Vector3(-1.5, 2.08, -1.12), new THREE.Vector3(-1, 1.948, -.8),
    ]);
    b.mesh(new THREE.TubeGeometry(path, fine ? 24 : 10, .021, 7), m.brass);
    b.cylinder(.109, .265, .245, [-1, 1.848, -.8], m.ink, { seg });
    b.cylinder(.251, .245, .022, [-1, 1.722, -.8], m.opal, { seg });
  });
}

function diningChair(v: Villa) {
  const { b, m } = v;
  for (const x of [-.198, .198]) {
    for (const z of [-.19, .19]) {
      rod(b, new THREE.Vector3(x * 1.14, 0, z * 1.17), new THREE.Vector3(x, .418, z), .018, m.walnut, .027);
    }
    rod(b, new THREE.Vector3(x, .411, -.19), new THREE.Vector3(x, .843, -.265), .021, m.walnut);
  }
  cushion(v, [.491, .083, .477], [0, .423, 0], m.velvet, .039);
  cushion(v, [.484, .254, .077], [0, .759, -.231], m.velvet, .034, -.15);
}

function table(v: Villa) {
  const { b, m, fine } = v;
  b.section('Dining table', 'static');
  b.at(4.87, 0, 1.26, 0, () => {
    for (const x of [-.89, .89]) b.cylinder(.238, .334, .715, [x, .357, 0], m.walnut, { seg: fine ? 24 : 10 });
    cushion(v, [3.08, .099, 1.09], [0, .738, 0], m.teak, .046);
    for (const x of [-1.02, 0, 1.02]) for (const s of [-1, 1]) {
      b.at(x, 0, s * .866, s < 0 ? 0 : Math.PI, () => {
        diningChair(v);
        b.seat(0, .465, .045);
        b.box([.54, .006, .391], [0, .791, .562], m.canvas);
        b.cylinder(.139, .104, .016, [0, .803, .562], m.porcelain, { seg: fine ? 24 : 12 });
        if (!fine) return;
        for (const dx of [-.18, .18]) b.box([.018, .012, .2], [dx, .801, .561], m.steel);
        b.lathe([[.031, 0], [.035, .008], [.042, .114], [.036, .114], [.032, .015]], [.185, .8, .711], m.glass, 12);
      });
    }
    vase(v, .34, .787, -.025, .093, .32, m.linen);
    vase(v, .132, .787, .045, .077, .226, m.clay);
    if (!v.cutaway) {
      for (const x of [-1.02, 0, 1.02]) {
        const y = x === 0 ? 1.91 : 2.1;
        b.cylinder(.012, .012, ceiling - y, [x, (ceiling + y) / 2, 0], m.bronze, { seg: 7 });
        b.lathe([[.255, .014], [.246, .091], [.178, .16], [.059, .206], [.055, .25]], [x, y, 0], m.brass, fine ? 24 : 12);
        b.sphere(.112, [x, y + .034, 0], m.opal, { seg: fine ? 14 : 9 });
      }
    }
  });
}

export function kitchen(v: Villa) {
  const { b, m, fine } = v;
  b.section('Kitchen and island', 'static');
  b.at(5.21, 0, -4.1, 0, () => {
    b.box([4.47, 2.77, .08], [0, 1.385, .04], m.stone);
    b.box([4.47, .86, .58], [0, .43, .295], m.walnut);
    b.box([3.39, .078, .731], [-.53, .899, .366], m.porcelain);
    b.box([3.34, .044, .03], [-.53, 1.738, .392], m.opal);
    if (fine) for (let row = 0; row < 4; row++) for (let col = 0; col < 13; col++) {
      b.box([.249, .202, .019], [-2.092 + .257 * col, 1.042 + .211 * row, .089], (row + col) % 4 ? m.chalk : m.lime);
    }
    for (let i = 0; i < 6; i++) {
      const x = -1.946 + .56 * i;
      b.box([.55, .947, .401], [x, 2.251, .26], m.cedar);
      if (fine) b.box([.236, .016, .021], [x, 1.851, .468], m.brass);
      if (fine && (i === 1 || i === 2)) continue;
      for (let j = 0; j < 3; j++) {
        b.box([.55, .242, .045], [x, .221 + .257 * j, .599], m.teak);
        b.box([.21, .017, .044], [x, .266 + .257 * j, .63], m.bronze);
      }
    }
    b.box([1.06, 2.74, .696], [1.71, 1.37, .353], m.ink);
    b.box([1.054, .576, .051], [1.71, 2.436, .717], m.cedar);
    for (const x of [1.448, 1.973]) {
      b.box([.516, 2.036, .061], [x, 1.112, .715], m.steel);
      b.box([.025, .711, .051], [x + (x < 1.7 ? .195 : -.195), 1.207, .766], m.ink);
    }
    b.box([.81, .034, .463], [-1.184, .954, .391], m.ink);
    if (fine) {
      for (const x of [-1.34, -1.02]) for (const z of [.284, .497]) {
        b.cylinder(.095, .095, .012, [x, .973, z], m.smoke);
      }
      b.box([1.104, .777, .064], [-1.106, .476, .617], m.ink);
      b.box([.916, .466, .023], [-1.106, .398, .653], m.smoke);
      b.box([.969, .039, .083], [-1.106, .676, .678], m.steel);
      for (const dx of [-.4, -.29, .29, .4]) {
        b.cylinder(.038, .038, .041, [-1.106 + dx, .788, .67], m.steel, { rx: Math.PI / 2, seg: 12 });
      }
      b.box([.839, .075, .509], [-1.11, 1.758, .338], m.steel);
      b.box([.716, .026, .38], [-1.11, 1.712, .361], m.basalt);
    }
    for (let i = 0; i < 3; i++) {
      const h = .193 + .051 * i, dx = .504 + .21 * i;
      b.cylinder(.082, .084, h, [dx, .938 + h / 2, .287], m.lime);
      b.cylinder(.089, .089, .024, [dx, .951 + h, .287], m.oak);
    }
  });
  b.at(4.97, 0, -1.778, 0, () => {
    b.box([2.86, .912, .799], [0, .456, 0], m.walnut);
    battens(v, 0, .509, .399, 2.85, .795);
    b.box([3.135, .09, .972], [0, .932, 0], m.lime);
    for (const x of [-1.516, 1.516]) b.box([.103, .887, .972], [x, .4435, 0], m.lime);
    b.box([.695, .021, .417], [.651, .983, -.073], m.steel);
    b.box([.623, .01, .347], [.651, .995, -.073], m.ink);
    const tap = new THREE.CatmullRomCurve3([new THREE.Vector3(.651, .977, .191),
      new THREE.Vector3(.651, 1.237, .191), new THREE.Vector3(.651, 1.307, .047), new THREE.Vector3(.651, 1.189, -.026)]);
    b.mesh(new THREE.TubeGeometry(tap, fine ? 16 : 8, .019, 8), m.steel);
    b.lathe([[.098, 0], [.18, .033], [.247, .105], [.221, .11], [.09, .033]], [-.77, .977, 0], m.clay, fine ? 24 : 12);
    for (let i = 0; i < 6; i++) b.sphere(.067, [-.77 + .123 * Math.sin(i), 1.093, .123 * Math.cos(i)], i % 2 ? m.ochre : m.sage, { seg: 8 });
  });
  table(v);
}

export function suite(v: Villa) {
  const { b, m } = v;
  b.section('Bedroom and writing desk', 'upper');
  b.at(.535, upper, -.36, 0, () => {
    b.box([3.84, .022, 3.331], [0, .011, .36], m.canvas);
    battens(v, 0, 1.101, -1.555, 3.96, 2.2);
    b.box([2.237, .351, 2.322], [0, .203, -.219], m.walnut);
    cushion(v, [2.137, .301, 2.22], [0, .506, -.218], m.linen, .11);
    cushion(v, [2.249, .19, 1.507], [0, .65, .258], m.porcelain, .085);
    cushion(v, [2.302, .088, .596], [0, .734, .614], m.velvet, .042);
    for (const s of [-1, 1]) {
      cushion(v, [.827, .244, .621], [s * .48, .797, -.93], m.linen, .102, .22);
      cushion(v, [.653, .448, .18], [s * .432, .995, -1.242], m.canvas, .083, -.261);
      b.box([.596, .27, .55], [s * 1.533, .442, -1.219], m.walnut);
      b.box([.534, .21, .031], [s * 1.533, .442, -.935], m.cedar);
      b.box([.173, .023, .03], [s * 1.533, .461, -.907], m.brass);
      b.cylinder(.014, .014, 2.03, [s * 1.533, 2.225, -1.193], m.bronze);
      b.sphere(.136, [s * 1.533, 1.21, -1.193], m.opal);
    }
    b.box([.247, .036, .18], [-1.508, .595, -1.179], m.clay, { ry: .17 });
    b.box([.21, .033, .154], [-1.478, .63, -1.177], m.linen, { ry: -.22 });
    vase(v, 1.556, .577, -1.204, .092, .284, m.porcelain);
    // Small brass relief with an offset disc above the headboard.
    b.cylinder(.313, .313, .042, [0, 1.723, -1.461], m.brass, { rx: Math.PI / 2, seg: 40 });
    b.cylinder(.224, .224, .035, [.074, 1.697, -1.432], m.velvet, { rx: Math.PI / 2, seg: 40 });
    b.box([3.88, .038, .051], [0, 2.198, -1.503], m.opal);
  });
  b.at(5.655, upper, -3.363, 0, () => {
    battens(v, 0, 1.44, -.682, 3.87, 2.88);
    b.box([3.84, .077, .818], [0, .755, -.239], m.oak);
    for (const x of [-1.53, 1.53]) b.box([.477, .748, .748], [x, .374, -.23], m.cedar);
    b.at(0, 0, .47, Math.PI, () => diningChair(v));
    b.box([.6, .389, .027], [0, 1.135, -.314], m.ink);
    b.box([.067, .286, .045], [0, .934, -.354], m.steel);
    b.box([.402, .024, .15], [0, .803, -.077], m.ink);
    vase(v, 1.377, .798, -.285, .173, .477, m.velvet);
  });
  for (let i = 0; i < 14; i++) b.box([.119, ceiling, .075], [3.66, upper + ceiling / 2, -1.885 + i * .18], m.teak, { ry: .47 });
  b.section('Balcony café', 'upper');
  b.at(-1.961, upper + .049, 3.493, 0, () => {
    // Furniture above the staging plane is intentionally absent from the ground-floor seat map.
    for (const s of [-1, 1]) b.at(.726 * s, 0, 0, -1.133 * s, () => diningChair(v));
    b.cylinder(.052, .079, .663, [0, .333, 0], m.bronze);
    b.cylinder(.223, .257, .045, [0, .022, 0], m.bronze);
    b.cylinder(.363, .341, .048, [0, .672, 0], m.linen, { seg: v.fine ? 32 : 14 });
    vase(v, 0, .696, 0, .08, .184, m.clay);
  });
}
