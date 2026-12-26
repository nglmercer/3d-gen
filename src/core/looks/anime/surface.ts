import type { PolyMesh } from '../../geometry';
import { add, cross, normalize, scale, sub, type Vec3 } from '../../math';

export type UV = [number, number];
type Moves = Record<string, Vec3>;
export type Point = { p: Vec3; uv: UV; moves?: Moves };

/** Local drawing space, x towards the character's left, y down from the crown, z towards the viewer.
 * All drawings are built on the same frame so the edges of the eyelid and eye meet even during a blink. */
export function surface(
  origin: Vec3,
  unit: number,
  joint: number,
  names: string[],
  weights: number[],
  animate: boolean,
  shape?: (point: Vec3) => Vec3
) {
  const points: number[] = [],
    coords: number[] = [],
    counts: number[] = [],
    index: number[] = [];
  const changes: [number, Moves][] = [];

  function grid(w: number, h: number, fn: (u: number, v: number) => Point, reverse = false) {
    const cols = w + 1;
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const { p: rest, uv, moves } = fn(i / w, j / h);
        const p = shape ? shape(rest) : rest;
        // Apply the same sculpt to the two endpoints. A blink still has to meet at the lash line.
        if (shape && moves) for (const name of Object.keys(moves)) moves[name] = sub(shape(add(rest, moves[name])), p);
        const k = points.length / 3;
        points.push(origin[0] + unit * p[0], origin[1] - unit * p[1], origin[2] + unit * p[2]);
        coords.push(uv[0] / 1024, 1 - uv[1] / 1024);
        if (moves) changes.push([3 * k, moves]);
        if (i && j) {
          counts.push(4);
          if (reverse) index.push(k - cols - 1, k - cols, k, k - 1);
          else index.push(k - cols - 1, k - 1, k, k - cols);
        }
      }
  }

  function finish(): PolyMesh {
    const positions = Float32Array.from(points),
      n = points.length / 3;
    const skin = joint < 0 ? undefined : { j: new Uint16Array(4 * n), w: new Float32Array(4 * n) };
    if (skin)
      for (let i = 0; i < n; i++) {
        skin.j[4 * i] = joint;
        skin.w[4 * i] = 1;
      }
    const faceVerts = Uint32Array.from(index);
    const morphs = animate && changes.length ? names.map(() => new Float32Array(points.length)) : undefined;
    for (const [offset, moves] of changes)
      for (const [name, delta] of Object.entries(moves)) {
        const i = names.indexOf(name);
        if (i < 0) continue;
        for (let k = 0; k < 3; k++) {
          const shift = delta[k] * (k === 1 ? -unit : unit);
          if (morphs) morphs[i][offset + k] = shift;
          else positions[offset + k] += weights[i] * shift;
        }
      }
    return {
      positions,
      uvs: Float32Array.from(coords),
      faceVerts,
      faceUVs: faceVerts,
      faceSizes: Uint8Array.from(counts),
      skin,
      morphs,
    };
  }

  /** Profiled strokes in space, also used for fine hair tips and jewellery. */
  function stroke(
    segments: number,
    path: (t: number) => Vec3,
    width: (t: number) => number,
    ink: UV,
    sides = 5,
    motions?: (t: number) => Moves
  ) {
    grid(sides, segments, (u, t) => {
      const tangent = normalize(sub(path(Math.min(1, t + 0.002)), path(Math.max(0, t - 0.002))));
      const v = normalize(cross(tangent, Math.abs(tangent[2]) > 0.96 ? [0, 1, 0] : [0, 0, 1]));
      const w = cross(tangent, v),
        a = u * 2 * Math.PI;
      const radial = add(scale(v, Math.cos(a)), scale(w, Math.sin(a)));
      return { p: add(path(t), scale(radial, Math.max(0.015, width(t)))), uv: ink, moves: motions?.(t) };
    });
  }

  function bead(c: Vec3, r: Vec3, paint: (x: number, y: number, z: number) => UV, n = 12) {
    grid(n, Math.max(4, Math.floor(n / 2)), (u, v) => {
      const a = 2 * Math.PI * u,
        b = Math.PI * (0.001 + 0.998 * v);
      const x = Math.sin(a) * Math.sin(b),
        y = -Math.cos(b),
        z = Math.cos(a) * Math.sin(b);
      return { p: add(c, [x * r[0], y * r[1], z * r[2]]), uv: paint(x, y, z) };
    });
  }

  return { grid, finish, stroke, bead };
}
export type Surface = ReturnType<typeof surface>;

/** A curve through all the given knots, with clamped ends. */
export function curve<T extends number[]>(knots: T[]) {
  const last = knots.length - 1;
  return (t: number): T => {
    const j = Math.min(last - 1, Math.floor(t * last)),
      u = t * last - j;
    const a = knots[Math.max(0, j - 1)],
      b = knots[j],
      c = knots[j + 1],
      d = knots[Math.min(j + 2, last)];
    return b.map(
      (v, k) => v + 0.5 * u * (c[k] - a[k] + u * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + u * (-a[k] + 3 * v - 3 * c[k] + d[k])))
    ) as T;
  };
}
