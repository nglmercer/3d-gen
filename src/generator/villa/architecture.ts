import { PlaneGeometry, Vector3 } from 'three';
import { rng } from '../../core/math';
import { battens, ceiling, rod, spot, upper, type Villa } from './kit';

/** Curtain wall in local XY. A missing pane is a sliding door in the open position. */
function glazing({ b, m, fine }: Villa, width: number, panes: number, open = -1) {
  const pitch = width / panes;
  for (let i = 0; i <= panes; i++) {
    const x = -width / 2 + pitch * i;
    b.box([.06, ceiling, .1], [x, ceiling / 2, 0], m.ink);
    if (i === panes || i === open) continue;
    b.box([pitch - .06, ceiling - .12, .018], [x + pitch / 2, ceiling / 2, 0], m.glass, { cast: false });
    if (fine) b.box([pitch - .06, .036, .065], [x + pitch / 2, ceiling - .42, .02], m.bronze);
  }
  b.box([width, .12, .15], [0, ceiling - .06, 0], m.ink);
  b.box([width, .03, .15], [0, .015, 0], m.bronze);
  if (open >= 0) {
    const x = -width / 2 + open * pitch;
    b.box([.024, .52, .04], [x + .04, 1, .118], m.brass);
    for (const y of [.76, 1.24]) b.box([.066, .022, .06], [x + .02, y, .075], m.brass);
  }
}

function balustrade({ b, m }: Villa, width: number) {
  const n = Math.ceil(width / 1.32);
  b.box([width, .085, .085], [0, .043, 0], m.bronze);
  for (let i = 0; i < n; i++) {
    const x = (i + .5) * width / n - width / 2;
    b.box([width / n - .016, .94, .026], [x, .55, 0], m.glass, { cast: false });
    for (const side of [-1, 1]) b.box([.045, .115, .05], [x + side * width / n * .33, .13, 0], m.steel);
  }
  b.box([width, .035, .05], [0, 1.035, 0], m.bronze);
}

/** Pleats have fixed gathers at the track, opening out near the floor. */
function curtain({ b, m, fine }: Villa, x: number, z: number, width: number) {
  const folds = Math.ceil(width / .149);
  const panel = new PlaneGeometry(width, ceiling - .09, folds * (fine ? 8 : 4), fine ? 8 : 4);
  const p = panel.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = panel.attributes.uv.getX(i), v = panel.attributes.uv.getY(i);
    const wave = 2 * Math.PI * folds * u + .61 * Math.cos(u * 6) * (1 - v);
    const hem = .019 * Math.sin(1.7 * wave) * (1 - v);
    p.setXYZ(i, x + p.getX(i) * (1.04 - .11 * v), ceiling / 2 + p.getY(i) + hem, z + .062 * Math.sin(wave));
  }
  panel.computeVertexNormals();
  b.mesh(panel, m.awning);
  b.box([width + .05, .064, .053], [x, ceiling - .03, z], m.bronze);
}

/** Staggered courses, trimmed flush to each return. */
export function stonework({ b, m, seed, fine }: Villa, width: number, height: number) {
  const random = rng(seed + Math.round(width * 113)), rows = Math.ceil(height / (fine ? .145 : .28));
  const stone = [m.chalk, m.stone, m.sand, m.sand, m.ash];
  b.box([width, height, .038], [0, height / 2, -.018], m.smoke);
  for (let j = 0; j < rows; j++) {
    let left = -width / 2;
    while (left < width / 2) {
      const next = left + (.28 + random() * .53) * (fine ? 1 : 1.6);
      const right = next > width / 2 - .16 ? width / 2 : next;
      b.box([right - left - .009, height / rows - .009, .036 + .03 * random()],
        [(right + left) / 2, height * (j + .5) / rows, .018], stone[Math.floor(random() * stone.length)]);
      left = right;
    }
  }
}

export function shell(v: Villa) {
  const { b, m, seed, cutaway } = v;
  const random = rng(seed + 17);
  b.section('Travertine floor', 'static');
  // An odd tile count puts the staging origin on a tile instead of a joint.
  b.box([16.4, .252, 9.7], [0, -.129, .3], m.grout);
  const tile = 16.4 / 17;
  for (let i = 0; i < 17; i++) for (let j = 0; j < 10; j++) {
    const look = random() < .34 ? m.stone : m.chalk;
    b.box([tile - .007, .026, .963], [(i - 8) * tile, -.013, .3 + (j - 4.5) * .97], look);
  }
  b.section('Garden enclosure', 'wall');
  b.box([15.4, ceiling, .2], [0, ceiling / 2, -4.2], m.lime);
  b.box([.2, ceiling, 3], [7.6, ceiling / 2, -2.6], m.lime);
  b.box([.2, ceiling, 1.8], [-7.6, ceiling / 2, -3.2], m.lime);
  b.at(-7.6, 0, -.17, Math.PI / 2, () => glazing(v, 4.26, v.bays));
  b.at(7.6, 0, 1.2, -Math.PI / 2, () => glazing(v, 4.6, v.bays));
  b.box([.34, ceiling, .34], [7.55, ceiling / 2, 3.5], m.lime);
  if (!cutaway) {
    for (const x of [-1.64, 1.64]) b.box([.25, ceiling, .3], [x, ceiling / 2, 3.5], m.bronze);
    b.at(-4.44, 0, 3.5, 0, () => glazing(v, 5.6, 4, 2));
    b.at(4.595, 0, 3.5, 0, () => glazing(v, 5.91, v.bays + 1));
    b.at(0, 0, 3.5, 0, () => glazing(v, 3.28, 1, 0));
    curtain(v, -6.846, 3.255, .686);
    curtain(v, 6.952, 3.255, .732);
    // A projecting open trellis shades only the lounge, keeping the entrance legible.
    b.box([4.5, .24, .17], [-5.8, 3.1, 5.02], m.bronze);
    for (let i = 0; i < 19; i++) b.box([.088, .18, 1.47], [-7.94 + i * .234, 3.25, 4.4], i % 2 ? m.cedar : m.teak);
    for (const x of [-7.93, -3.67]) b.box([.16, 3.08, .16], [x, 1.54, 5.02], m.bronze);
  }
  const pierHeight = cutaway ? ceiling : 4.24;
  b.box([.8, pierHeight, 1.94], [-7.65, pierHeight / 2, 2.92], m.sand);
  b.at(-7.65, 0, 3.89, 0, () => stonework(v, .8, pierHeight));
  b.at(-8.05, 0, 2.92, -Math.PI / 2, () => stonework(v, 1.94, pierHeight));
  b.box([.91, .085, 2.08], [-7.68, pierHeight, 2.95], m.bronze);
  for (const x of [-7.65, 7.55]) {
    b.box([.145, .7, .12], [x, 1.78, x < 0 ? 3.98 : 3.72], m.bronze);
    b.box([.075, .46, .045], [x, 1.78, x < 0 ? 4.05 : 3.79], m.opal);
  }
  b.section('Rear courtyard', 'wall');
  // A low storage bench under the timber screen.
  b.at(0, 0, -4.303, Math.PI, () => {
    b.box([4.49, 2.82, .08], [0, 1.598, .04], m.walnut);
    for (let i = 0; i < 24; i++) b.box([4.48, .077, .115], [0, .321 + .113 * i, .115], m.teak, { rx: -.44 });
    b.box([4.83, .32, .482], [0, .061, .251], m.basalt);
    b.box([5.03, .093, .573], [0, .264, .29], m.sand);
    for (const x of [-5.14, 5.14]) {
      b.at(x, 0, 0, 0, () => stonework(v, 1.38, ceiling));
      b.box([.16, .85, .12], [x, 1.62, .108], m.bronze);
      b.box([.096, .59, .063], [x, 1.62, .184], m.opal);
    }
  });
}

// The floor opening runs from x=-2.25 to 2.35, between z=-4.1 and -2.6.
// Treads meet a 1.4 m landing, also retained as the top of the cutaway.
export function staircase(v: Villa) {
  const { b, m, cutaway, fine } = v;
  b.section('Cantilever stair', 'static');
  const h = cutaway ? ceiling : upper;
  battens(v, 0, h / 2, -4.07, 5.74, h);
  b.box([1.4, .36, 1.5], [-2.95, 3.42, -3.35], m.lime);
  const steps = 19, run = 4.6 / steps;
  for (let i = 0; i < steps; i++) {
    const x = 2.35 - (i + .5) * run, y = (i + 1) * upper / steps;
    b.box([run + .032, .098, 1.29], [x, y - .049, -3.365], m.walnut);
    b.box([run + .037, .028, 1.3], [x, y - .014, -3.36], m.teak);
    if (fine) b.box([.016, .014, 1.18], [x + run / 2, y - .068, -3.37], m.amber);
    b.box([.025, .94, .025], [x, y + .46, -2.78], m.bronze);
  }
  for (const rise of [.27, .53, .92]) {
    rod(b, new Vector3(2.35, upper / steps / 2 + rise, -2.78),
      new Vector3(-2.25, upper + upper / steps / 2 + rise, -2.78), rise === .92 ? .03 : .009, m.bronze);
  }
}

export function penthouse(v: Villa) {
  const { b, m, bays, fine } = v;
  b.section('Floating slabs', 'ceiling');
  // Interlocking slabs stop at the stair instead of sealing the upper floor.
  b.box([4.55, .36, 8.24], [-5.925, 3.42, -.43], m.lime);
  b.box([11.75, .36, 7.36], [2.225, 3.42, 1.08], m.lime);
  b.box([5.75, .36, 1.5], [5.225, 3.42, -3.35], m.lime);
  b.box([11.75, .36, .45], [2.225, 3.42, -4.325], m.lime);
  b.box([11.7, .052, .03], [2.225, 3.31, 4.768], m.bronze);
  b.box([11.72, .062, 1.2], [2.225, 3.21, 4.1], m.walnut);
  b.box([10.98, .024, .038], [2.225, 3.172, 4.51], m.amber);
  for (const x of [-6.75, -2, .6, 3.4, 6.95]) for (const z of [-1.4, 2.96]) spot(v, x, ceiling, z);
  b.box([4.38, .04, 8.06], [-5.92, 3.62, -.43], m.ash);

  b.section('Suite and loggia', 'upper');
  b.at(0, upper, 0, 0, () => {
    b.box([.83, ceiling, .2], [-3.235, ceiling / 2, -4.2], m.lime);
    b.box([5.28, ceiling, .2], [5.46, ceiling / 2, -4.2], m.lime);
    b.at(0, 0, -4.194, Math.PI, () => glazing(v, 5.64, 4));
    for (let i = 0; i < 7; i++) b.box([5.91, .076, .266], [0, 2.06 + .162 * i, -4.35], m.teak, { rx: -.3 });
    b.at(5.31, 0, -4.319, Math.PI, () => battens(v, 0, ceiling / 2, 0, 3.96, ceiling));
    for (const x of [-3.49, 7.91]) {
      const yaw = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      b.at(x, 0, -.05, yaw, () => glazing(v, 4.06, 3));
      for (const [z, depth] of [[-3.09, 2.02], [3.365, 2.77]]) {
        b.box([x < 0 ? .32 : .38, ceiling, depth], [x, ceiling / 2, z], m.lime);
        b.at(x < 0 ? -3.32 : 7.725, 0, z, yaw, () => battens(v, 0, ceiling / 2, 0, depth, ceiling));
      }
    }
    b.at(0, 0, -2.54, 0, () => balustrade(v, 4.7));
    b.at(2.39, 0, -3.32, Math.PI / 2, () => balustrade(v, 1.55));
    b.at(2.2, 0, 2.46, 0, () => glazing(v, 10.98, bays * 2, bays - 1));
    curtain(v, -2.48, 2.23, 1.349);
    curtain(v, 3.55, 2.23, .917);
    b.at(2.2, 0, 4.59, 0, () => balustrade(v, 11));
    b.box([10.93, .031, 2.19], [2.2, .017, 3.62], m.walnut);
    const boards = fine ? 18 : 9;
    for (let i = 0; i < boards; i++) {
      b.box([10.93, .018, 2.18 / boards - .009], [2.2, .04, 2.52 + (i + .5) * 2.18 / boards], i % 3 === 2 ? m.honey : m.teak);
    }
    // The outer screen shifts with the number of glazed bays, in front of the study.
    const length = 1.55 + 3.2 / bays, fins = Math.ceil(length / .16);
    for (let i = 0; i < fins; i++) {
      b.box([.063, ceiling - .05, .245], [7.53 - i * length / fins, 1.645, 4.33], i % 4 ? m.cedar : m.teak, { ry: -.42 });
    }
    b.box([11.14, .068, 2.3], [2.2, ceiling - .032, 3.6], m.walnut);
    for (const x of [-2.6, -.2, 2.2, 4.6, 7]) spot(v, x, ceiling - .068, 3.24);
    b.box([10.48, .02, .046], [2.2, ceiling - .071, 2.76], m.amber);
  });
  roof(v);
}

/** A clerestory over the open stair brings daylight down into the hall. */
function roof(v: Villa) {
  const { b, m } = v;
  b.section('Skylight and roof', 'roof');
  const y = upper + ceiling + .18;
  b.slab([[-3.65, -4.55], [8.1, -4.55], [8.1, 4.76], [-3.65, 4.76]], y - .18, .36, m.lime,
    [[[-2.42, -3.83], [2.54, -3.83], [2.54, -2.37], [-2.42, -2.37]]]);
  for (const z of [-4.45, 4.66]) b.box([11.75, .14, .2], [2.225, y + .25, z], m.lime);
  for (const x of [-3.55, 8]) b.box([.2, .14, 8.91], [x, y + .25, .105], m.lime);
  for (const z of [-3.86, -2.34]) b.box([5.12, .22, .105], [.06, y + .28, z], m.bronze);
  b.box([4.98, .024, 1.51], [.06, y + .36, -3.1], m.glass, { cast: false });
  for (let i = 0; i <= 6; i++) b.box([.06, .24, 1.48], [-2.46 + i * .84, y + .295, -3.1], m.bronze);
  for (const h of [3.756, 6.665]) b.box([.143, .12, 8.6], [8.139, h, .115], m.walnut);
  for (let i = 0; i < 28; i++) b.box([.14, 2.9, .083], [8.175, 5.21, -4.05 + .307 * i], m.cedar, { ry: -.34 });
  // A shallow rack keeps the panels below the skyline from the terrace.
  for (const x of [3.644, 4.924, 6.204]) {
    for (const z of [-3.12, -1.225]) {
      b.box([1.227, .101, 1.821], [x, 7.287, z], m.bronze);
      b.box([1.164, .024, 1.757], [x, 7.351, z], m.solar);
      if (!v.fine) continue;
      b.box([.015, .006, 1.743], [x, 7.367, z], m.steel);
      for (let i = 0; i < 6; i++) b.box([1.161, .007, .009], [x, 7.366, z + (i - 2.5) * .252], m.steel);
    }
  }
  for (const x of [3.27, 5.05, 6.665]) b.box([.084, .062, 3.83], [x, 7.228, -2.15], m.ink);
}
