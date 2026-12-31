/** Shared surface tools. All dimensions are metres, with +Y up and +Z towards the nose. */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type Paint = T.MeshStandardMaterial;
export type V = T.Vector3;
export const p = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const { lerp, smoothstep } = T.MathUtils;
export const sides = [-1, 1] as const;
export const sideName = (s: number) => s > 0 ? 'left' : 'right';
export const steps = (n: number, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

export function palette(color: string, seed: number) {
  function finish(name: string, color: string, roughness: number, metalness = 0, role?: string, glow?: string) {
    const m = new T.MeshStandardMaterial({ name, color, roughness, metalness });
    if (role) m.userData.ara_role = role;
    if (glow) m.emissive.set(glow);
    return m;
  }
  const glass = finish('Solar glass', '#263b48', .115, .28);
  glass.transparent = true;
  glass.opacity = .54;
  glass.depthWrite = false;
  glass.side = T.DoubleSide;
  // Interior and exterior faces of thin panels must remain visible from an open door.
  const body = finish('Enamel', color, .225, .41, 'paint');
  body.side = T.DoubleSide;
  const carbon = finish('Graphite satin', '#20232b', .4, .24);
  carbon.side = T.DoubleSide;
  const hide = ['#a3472c', '#855840', '#b46831', '#a33237'][seed & 3];
  const indicators = sides.map(s => finish('Vehicle indicator ' + sideName(s), '#da660e', .2, .12, 'indicator', '#bc5e00'));
  const leather = finish('Saddle leather', hide, .48);
  leather.userData.grain = 'leather';
  return {
    glass, body, carbon,
    rubber: finish('Tyre rubber', '#1a1b1f', .83),
    black: finish('Recess', '#090c10', .83),
    gloss: finish('Obsidian', '#101a22', .17, .3),
    silver: finish('Diamond cut alloy', '#d6d8d8', .235, .79),
    steel: finish('Machined steel', '#797e87', .33, .72),
    gunmetal: finish('Gunmetal', '#464b52', .29, .6),
    caliper: finish('Ceramic enamel', seed & 4 ? '#e6a332' : '#ba2a17', .32, .2),
    brake: finish('Rear LED', '#f62012', .19, .08, 'brake_light', '#e90801'),
    head: finish('Daylight LED', '#e8ffff', .14, .05, 'headlight', '#c9efff'),
    indicator: (s: number) => indicators[s > 0 ? 1 : 0],
    reverse: finish('Vehicle reversing lamp', '#a3acb4', .22, .28, 'reverse', '#c6ccd2'),
    lens: finish('Smoked ruby', '#660908', .19, .26),
    suede: finish('Alcantara', '#28282d', .89),
    leather,
    thread: finish('Piping', '#d3ab77', .57),
    screen: finish('Instrument panel', '#60b6cf', .2, .05, undefined, '#35caff'),
  };
}

export interface Car {
  root: T.Group;
  chassis: T.Group;
  m: ReturnType<typeof palette>;
  fine: boolean;
  seed: number;
  /** Longitudinal design station to world position, preserving tyres and overhangs. */
  z: (station: number) => number;
}

export function group(parent: T.Group, name: string, origin = p(), role?: string) {
  const node = new T.Group();
  node.position.copy(origin);
  node.name = name;
  if (role) node.userData.ara_role = role;
  parent.add(node);
  return node;
}

export function add(parent: T.Group, mat: Paint, geometry: T.BufferGeometry, at = p()) {
  const mesh = new T.Mesh(geometry, mat);
  mesh.position.copy(at);
  parent.add(mesh);
  return mesh;
}

export function block(parent: T.Group, mat: Paint, at: V, w: number, h: number, d: number, radius = 0) {
  return add(parent, mat, radius > 0
    ? new RoundedBoxGeometry(w, h, d, 1, Math.min(radius, .49 * Math.min(w, h, d)))
    : new T.BoxGeometry(w, h, d), at);
}

export function rod(parent: T.Group, mat: Paint, a: V, b: V, r: number, segments = 10, endRadius = r) {
  const axis = b.clone().sub(a);
  const mesh = add(parent, mat, new T.CylinderGeometry(endRadius, r, axis.length(), segments), a.clone().lerp(b, .5));
  mesh.quaternion.setFromUnitVectors(p(0, 1), axis.normalize());
  return mesh;
}

/** A trim strip follows sampled points exactly, including the edge of an adjoining surface. */
export function trim(parent: T.Group, mat: Paint, points: V[], r: number, sides = 6) {
  const curve = new T.CatmullRomCurve3(points);
  curve.getPointAt = curve.getPoint;
  curve.getTangentAt = curve.getTangent;
  return add(parent, mat, new T.TubeGeometry(curve, points.length - 1, r, sides));
}

/** Ruled or curved patches with indexed vertices, continuous normals and parameter-space UVs. */
export function panel(parent: T.Group, mat: Paint, us: number[], vs: number[], map: (u: number, v: number) => V, reverse = false) {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  const n = us.length;
  for (let j = 0; j < vs.length; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      pos.push(...map(us[i], vs[j]).toArray());
      uv.push(i / (n - 1), j / (vs.length - 1));
      if (!i || !j) continue;
      const a = k - n - 1, b = k - n, c = k - 1;
      if (reverse) index.push(a, c, b, b, c, k);
      else index.push(a, b, c, b, k, c);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return add(parent, mat, geo);
}

/** Piecewise cubic interpolation through design stations, with zero tangent at each extremum. */
export function profile(knots: [number, number][]) {
  const slope = (i: number) => (knots[i + 1][1] - knots[i][1]) / (knots[i + 1][0] - knots[i][0]);
  const tangents = knots.map((_, i) => {
    if (!i) return slope(i);
    if (i === knots.length - 1) return slope(i - 1);
    const a = slope(i - 1), b = slope(i);
    return a * b > 0 ? 2 * a * b / (a + b) : 0;
  });
  return (x: number) => {
    let i = 0;
    while (i < knots.length - 2 && knots[i + 1][0] < x) i++;
    const span = knots[i + 1][0] - knots[i][0], t = (x - knots[i][0]) / span;
    return lerp(knots[i][1], knots[i + 1][1], t * t * (3 - 2 * t)) +
      span * t * (1 - t) * lerp(tangents[i], -tangents[i + 1], t);
  };
}
