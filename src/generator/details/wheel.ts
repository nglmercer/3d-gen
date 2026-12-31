import * as T from 'three';
import type { Finish } from '../../core/props/surfaces';
import type { SurfaceBuilder } from '../../three/surface-builder';

/** Stationary 225/50 R18 wheel study. Profiles and offsets are in mm around the X axle. */
export function wheel(b: SurfaceBuilder) {
  const tau = Math.PI * 2;
  function add(g: T.BufferGeometry, finish: Finish, keep = false) {
    g.scale(.001, .001, .001).translate(0, .341, 0);
    b.mesh(g, finish, keep ? 'keep' : 'metres');
  }
  function turn(finish: Finish, profile: number[][], segments = 64) {
    const points = profile.map(([r, x]) => new T.Vector2(r, x));
    const g = new T.LatheGeometry(points, segments), uv = g.attributes.uv;
    g.normalizeNormals();
    // Follow the curved cross section by distance. Close each seam at a whole repeat.
    const length = [0];
    for (let i = 1; i < points.length; i++) length.push(length[i - 1] + points[i].distanceTo(points[i - 1]));
    const turns = finish === 'tread' ? 10 : Math.round(points[0].x * tau / 200);
    const span = finish === 'tread' ? length[length.length - 1] : 200;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * turns, length[i % points.length] / span);
    add(g.rotateZ(-Math.PI / 2), finish, true);
  }
  function disc(finish: Finish, r: number, x: number, depth: number, segments = 48, orbit = 0, angle = 0) {
    const g = new T.CylinderGeometry(r, r, depth, segments).rotateZ(-Math.PI / 2);
    add(g.translate(x, orbit * Math.cos(angle), orbit * Math.sin(angle)), finish);
  }
  function plate(finish: Finish, points: number[][], angle: number, x: number, depth: number, bevel: number) {
    const shape = new T.Shape(points.map(([u, v]) => new T.Vector2(u, v)));
    const g = new T.ExtrudeGeometry(shape, { depth, bevelSegments: 1, bevelSize: bevel, bevelThickness: bevel });
    add(g.rotateY(Math.PI / 2).rotateX(angle).translate(x, 0, 0), finish);
  }

  const shoulder = [[225, 96], [243, 105], [257, 110], [277, 112.5], [299, 112], [317, 108], [330, 102], [338, 93]];
  turn('rubber', shoulder.map(([r, x]) => [r, -x]));
  turn('tread', [[338, -93], [341, -63], [341, 63], [338, 93]]);
  turn('rubber', shoulder.reverse());
  for (const [r, x] of [[259, 110], [302, 111.5], [308, 110]]) {
    turn('rubber', [[r + 2, x - 1], [r, x + 1], [r - 2, x]]);
  }
  turn('graphite', [[227, 99], [212, 91], [207, 76], [207, -77], [215, -96], [225, -99]]);
  turn('alloy', [[225, 94], [236, 99], [236, 103], [232, 106], [219, 106], [214, 103], [212, 89]]);
  turn('alloy', [[214, -96], [218, -104], [229, -104], [234, -101], [234, -95]]);

  // Drilled face, recessed vent and rear rotor plate.
  disc('steel', 165, 15, 8, 64);
  disc('graphite', 160, 25, 12, 64);
  const outline = (r: number, n: number, dx = 0, dy = 0) => Array.from({ length: n }, (_, i) =>
    new T.Vector2(dx + r * Math.cos(tau * i / n), dy + r * Math.sin(tau * i / n)));
  const rotor = new T.Shape(outline(165, 64));
  for (let i = 0; i < 15; i++) for (const r of [126, 149]) {
    const a = tau * i / 15 + r * .004;
    rotor.holes.push(new T.Path(outline(3.6, 7, Math.cos(a) * r, Math.sin(a) * r)));
  }
  add(new T.ExtrudeGeometry(rotor, { depth: 8, bevelEnabled: false }).rotateY(Math.PI / 2).translate(31, 0, 0), 'steel');
  disc('graphite', 98, 48, 18);
  plate('enamel', [[-58, 115], [-76, 140], [-64, 165], [-25, 178], [36, 176], [65, 158],
    [70, 130], [49, 111], [19, 119], [-19, 120]], 1.32, 3, 56, 4);
  plate('graphite', [[-40, 143], [40, 143], [36, 149], [-36, 149]], 1.32, 62, 2, 1);

  // Five pairs of flared spokes, with a polished face set into the darker casting.
  disc('graphite', 76, 74, 40);
  for (let i = 0; i < 5; i++) {
    const a = tau * i / 5;
    for (const s of [-1, 1]) {
      plate('graphite', [[3 * s, 47], [25 * s, 49], [73 * s, 202], [44 * s, 214], [9 * s, 94]], a, 68, 25, 3);
      plate('alloy', [[7 * s, 64], [20 * s, 60], [65 * s, 202], [49 * s, 209], [11 * s, 94]], a, 95, 3, 1.5);
    }
    disc('rubber', 15, 95, 3, 18, 56, a + tau / 10);
    disc('alloy', 10, 99, 9, 6, 56, a + tau / 10);
  }
  disc('alloy', 36, 97, 9);
  disc('graphite', 31, 101, 5);
}
