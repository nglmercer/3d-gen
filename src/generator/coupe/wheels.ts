import { CircleGeometry } from 'three';
import { add, block, type Car, group, p, type Paint, panel, rod, sideName, sides, steps } from './geometry';

export const axle = 1.325;
const radius = .35;

/** Tyre, barrel, machined lip and discs share the same axle. Calipers stay on the upright. */
export function wheels({ root, chassis, m, z, fine, seed }: Car) {
  for (const end of sides) for (const s of sides) {
    const front = end > 0;
    const x = front ? .798 : .805, w = front ? .127 : .139;
    const wheel = group(root, (front ? 'Front ' : 'Rear ') + sideName(s), p(s * x, radius, z(end * axle)), 'wheel');
    wheel.userData.ara_side = sideName(s);
    wheel.userData.ara_axle = front ? 'front' : 'rear';
    // Positive rotation around the unchanged X axle rolls each wheel towards +Z.
    const hub = group(wheel, 'Outboard');
    if (s < 0) hub.rotation.y = Math.PI;
    const n = fine ? 64 : 32;
    const angles = steps(n, 0, Math.PI * 2);
    const spin = (mat: Paint, outline: [number, number][]) => {
      const mesh = panel(hub, mat, outline.map((_, i) => i), angles, (i, t) => {
        const [x, r] = outline[i];
        return p(x, r * Math.cos(t), r * Math.sin(t));
      }, true);
      // UV seam vertices are duplicated. Use a radial normal there to keep the highlight continuous.
      const normals = mesh.geometry.getAttribute('normal');
      for (let i = 0; i < outline.length; i++) {
        const v = p(normals.getX(i), normals.getY(i), 0).normalize();
        normals.setXYZ(i, v.x, v.y, 0);
        normals.setXYZ(i + n * outline.length, v.x, v.y, 0);
      }
    };
    const tyre: [number, number][] = [
      [-w, .253], [-w - .003, .29], [-w, .317], [-w + .009, .339], [-w + .022, .348],
    ];
    if (!fine) tyre.push([0, radius]);
    if (fine) for (const u of [-.064, -.021, .021, .064]) {
      tyre.push([u - .006, radius], [u - .004, .342], [u + .004, .342], [u + .006, radius]);
    }
    tyre.push([w - .022, .348], [w - .009, .339], [w, .317], [w + .003, .295],
      [w + .002, .284], [w + .003, .282], [w + .003, .279], [w, .276], [w, .253]);
    spin(m.rubber, tyre);
    if (fine) {
      // Diagonal sipes turn down the shoulders, clear of the radius used by Vehicle.update.
      const shoulder = [[w - .034, .3496], [w - .022, .349], [w - .009, .34], [w, .319]];
      for (const edge of sides) for (let k = 0; k < 32; k++) {
        panel(hub, m.black, [0, 1, 2, 3], [0, 1], (i, t) => {
          const [x, r] = shoulder[i];
          const angle = k * Math.PI / 16 + i * .023 + t * .016;
          return p(x * edge, r * Math.cos(angle), r * Math.sin(angle));
        }, edge > 0);
      }
    }
    spin(m.gunmetal, [[w, .24], [-w, .24], [-w, .256], [w, .256]]);
    spin(m.silver, [[w - .007, .257], [w + .001, .257], [w + .002, .247], [w - .004, .244]]);
    const disc = (mat: Paint, x: number, d: number, r: number, segments = n) =>
      rod(hub, mat, p(x - d, 0, 0), p(x, 0, 0), r, segments);
    const rotor = w - .064;
    disc(m.carbon, -.054, .024, .238);
    disc(m.steel, rotor, .018, .197);
    disc(m.gunmetal, rotor + .01, .018, .105);
    disc(m.carbon, w - .023, .066, .065);
    disc(m.silver, w - .018, .009, .039);
    disc(m.gloss, w - .015, .005, .031);
    // Tapered split spokes. The offset of the outer edge also gives the wheel face its dish.
    const count = 5 + ((seed >>> 3) & 1);
    const sweep = Math.imul(seed, 2654435761) / 2147483648 * .022;
    for (let i = 0; i < count; i++) {
      const angle = Math.PI * 2 * i / count;
      const radial = (r: number, u: number, x: number) =>
        p(x, r * Math.cos(angle) - u * Math.sin(angle), r * Math.sin(angle) + u * Math.cos(angle));
      for (const split of sides) {
        const path = [
          [ .036, split * .009, .017, w - .024 ],
          [ .102, split * .014, .014, w - .011 ],
          [ .185, split * .037 + sweep * .46, .009, w + .003 ],
          [ .25, split * .065 + sweep, .012, w - .002 ],
        ];
        const point = (i: number, t: number, inset: number) => {
          const [r, u, half, x] = path[i];
          return radial(r, u + t * half, x - inset);
        };
        panel(hub, m.silver, [0, 1, 2, 3], [-1, 1], (i, t) => point(i, t, 0));
        for (const side of sides) {
          panel(hub, m.gunmetal, [0, 1, 2, 3], [0, .034], (i, d) => point(i, side, d), side < 0);
        }
        panel(hub, m.gunmetal, [0, 1, 2, 3], [-1, 1], (i, t) => point(i, t, .034), true);
      }
      rod(hub, m.steel, radial(.05, 0, w - .027), radial(.05, 0, w - .014), .009, 6);
      if (fine) for (let j = 0; j < 5; j++) for (const r of [.145, .173]) {
        const t = (i + j / 5) * Math.PI * 2 / count + r * 2.5;
        add(hub, m.black, new CircleGeometry(.005, 6), p(rotor + .0008, r * Math.cos(t), r * Math.sin(t))).rotation.y = Math.PI / 2;
      }
    }
    const mount = p(s * (x + rotor), radius, z(end * axle) - end * .173);
    block(chassis, m.caliper, mount, .063, .183, .07, .024);
    block(chassis, m.silver, mount.clone().add(p(s * .032, 0, 0)), .002, .085, .009);
    rod(chassis, m.carbon, p(s * .525, radius, z(end * axle)), p(s * x, radius, z(end * axle)), .065);
  }
}
