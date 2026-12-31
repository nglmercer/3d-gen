// SPDX-License-Identifier: MIT
import { subdivide, vertexNormals, type PolyMesh } from './geometry';
import { MeshAssembler, type Material, type MeshData } from './mesh';

/** XZ ellipses in metres. Follow the outside upwards, then down the inside for an open vessel. */
export interface LoftSection {
  y: number;
  rx: number;
  rz?: number;
  x?: number;
  z?: number;
  /** Amplitude of the radial oscillation, as a fraction of each radius. */
  relief?: number;
  /** Trim distance along both neighbouring spans, in metres. */
  bevel?: number;
  /** Split the normal at this corner. Caps always have their own normals. */
  crease?: boolean;
}

export interface Loft {
  profile: readonly LoftSection[];
  /** Target angular resolution at LOD 0. Rounded up to a multiple of four. */
  segments?: number;
  bevelSteps?: number;
  flutes?: number;
  caps?: boolean;
  lod?: 0 | 1 | 2;
  /** One optional Catmull-Clark pass on the welded cage, before splitting UV seams. */
  smooth?: boolean;
}

type Ring = Required<LoftSection>;

function distance(a: Ring, b: Ring): number {
  // RMS of the two meridian lengths gives the intended setback on circular profiles.
  return Math.hypot(a.y - b.y, a.x - b.x, a.z - b.z, (a.rx - b.rx) * Math.SQRT1_2, (a.rz - b.rz) * Math.SQRT1_2);
}

function profileRows(profile: readonly LoftSection[], steps: number, flutes: number): Ring[] {
  if (profile.length < 2 || profile.length > 256) throw new RangeError('Expected 2–256 loft sections');
  const points = profile.map(({ x = 0, y, z = 0, rx, rz = rx, relief = 0, bevel = 0, crease = false }, i) => {
    if (![Math.abs(x) + 2 * rx, y, Math.abs(z) + 2 * rz, relief, bevel].every(n => Number.isFinite(Math.fround(n)))
        || Math.fround(rx) <= 0 || Math.fround(rz) <= 0
        || Math.abs(relief) >= 1 || (relief && !flutes) || bevel < 0)
      throw new RangeError(`Invalid dimensions or relief at section ${i}`);
    if ((bevel && crease) || ((bevel || crease) && (i === 0 || i === profile.length - 1)))
      throw new RangeError(`Use a bevel or a crease only at an interior section (${i})`);
    return { x, y, z, rx, rz, relief, bevel, crease };
  });
  const spans = points.slice(1).map((p, i) => {
    const length = distance(points[i], p);
    if (length <= points[i].bevel + p.bevel)
      throw new RangeError(`Coincident sections or overlapping bevels at span ${i}`);
    return length;
  });

  const rows: Ring[] = [];
  points.forEach((p, i) => {
    if (!p.bevel) { rows.push(p); return; }
    // Rational quadratic through the two trim points, tangent to both spans.
    // Weight sqrt(1/2) gives an exact circular arc for a right-angle corner.
    const a = points[i - 1], b = points[i + 1];
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, s = 1 - t;
      const d = s * s + Math.SQRT2 * s * t + t * t;
      const u = s * s * p.bevel / (spans[i - 1] * d), v = t * t * p.bevel / (spans[i] * d);
      const mix = (k: 'x' | 'y' | 'z' | 'rx' | 'rz' | 'relief') => p[k] + u * (a[k] - p[k]) + v * (b[k] - p[k]);
      rows.push({ x: mix('x'), y: mix('y'), z: mix('z'), rx: mix('rx'), rz: mix('rz'), relief: mix('relief'), bevel: 0, crease: false });
    }
  });
  return rows;
}

/** Return a regular PolyMesh for editing, subdivision or adding to a multi-part MeshAssembler. */
export function profileCage({
  profile, segments = 96, bevelSteps = 4, flutes = 0, caps = true, lod = 0, smooth = false,
}: Loft): PolyMesh {
  if (![segments, bevelSteps, flutes, lod].every(Number.isInteger) || segments < 8 || segments > 1024
      || bevelSteps < 1 || bevelSteps > 16 || flutes < 0 || flutes > 128 || lod < 0 || lod > 2)
    throw new RangeError('Invalid loft resolution');
  // Preserve each flute even at distance. Only decimate angular and arc samples, never authored rings.
  const factor = 1 << lod;
  const n = Math.max(8, flutes * 4, 4 * Math.ceil(segments / (4 * factor)));
  const rows = profileRows(profile, Math.ceil(bevelSteps / factor), flutes);
  const lengths = new Float64Array(rows.length);
  let rings = rows.length;
  for (let j = 1; j < rows.length; j++) {
    lengths[j] = lengths[j - 1] + distance(rows[j - 1], rows[j]);
    if (rows[j].crease) rings++;
  }
  const quads = (rows.length - 1) * n, triangles = caps ? 2 * n : 0;
  // Bound memory before allocating face buffers or the general subdivision edge table.
  if ((quads + triangles) * (smooth ? 4 : 1) > 200_000) throw new RangeError('Loft exceeds face budget');
  const stride = n + 1;
  const positions = new Float32Array(3 * (rings * n + (caps ? 2 * stride : 0)));
  const uvs = new Float32Array(2 * (rings + (caps ? 2 : 0)) * stride);
  const faceSizes = new Uint8Array(quads + triangles).fill(4, 0, quads).fill(3, quads);
  const faceVerts = new Uint32Array(4 * quads + 3 * triangles);
  const faceUVs = new Uint32Array(faceVerts.length);
  const cos = new Float64Array(n), sin = new Float64Array(n), wave = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = 2 * Math.PI * i / n;
    cos[i] = Math.cos(a); sin[i] = Math.sin(a); wave[i] = Math.cos(flutes * a);
  }

  let c = 0, ring = 0;
  for (let j = 0; j < rows.length; j++, ring++) {
    const p = rows[j], base = ring * n, uv = ring * stride;
    const v = lengths[j] / lengths[rows.length - 1];
    for (let i = 0; i <= n; i++) {
      // The seam has two UVs sharing one position so normals stay continuous after subdivision.
      uvs[2 * (uv + i)] = i / n;
      uvs[2 * (uv + i) + 1] = caps ? 0.4 + 0.6 * v : v;
      if (j && !i && uvs[2 * uv + 1] <= uvs[2 * (uv - stride) + 1])
        throw new RangeError('Profile span too small for Float32 UVs');
      if (i === n) break;
      const r = 1 + p.relief * wave[i], a = base + i;
      positions[3 * a] = p.x + p.rx * r * cos[i];
      positions[3 * a + 1] = p.y;
      positions[3 * a + 2] = p.z - p.rz * r * sin[i];
      if (!j) continue;
      if (positions[3 * a + 1] === positions[3 * (a - n) + 1] && positions[3 * a] === positions[3 * (a - n)]
          && positions[3 * a + 2] === positions[3 * (a - n) + 2]) throw new RangeError('Coincident loft vertices');
      const b = base + (i + 1) % n, t = uv + i;
      faceVerts[c] = a - n; faceVerts[c + 1] = b - n; faceVerts[c + 2] = b; faceVerts[c + 3] = a;
      faceUVs[c] = t - stride; faceUVs[c + 1] = t + 1 - stride; faceUVs[c + 2] = t + 1; faceUVs[c + 3] = t;
      c += 4;
    }
    if (p.crease) {
      positions.copyWithin(3 * (base + n), 3 * base, 3 * (base + n));
      uvs.copyWithin(2 * (uv + stride), 2 * uv, 2 * (uv + stride));
      ring++;
    }
  }

  if (caps) for (let end = 0; end < 2; end++) {
    const p = rows[end ? rows.length - 1 : 0];
    const base = rings * n + end * stride, uv = (rings + end) * stride;
    const source = end ? (rings - 1) * n : 0;
    // Separate planar UV islands below the wall strip. Copy the perimeter bit-for-bit.
    positions.set(positions.subarray(3 * source, 3 * (source + n)), 3 * base);
    positions.set([p.x, p.y, p.z], 3 * (base + n));
    const centre = end ? 0.75 : 0.25;
    uvs.set([centre, 0.2], 2 * (uv + n));
    for (let i = 0; i < n; i++) {
      const r = 0.19 * (1 + p.relief * wave[i]) / (1 + Math.abs(p.relief));
      uvs[2 * (uv + i)] = centre + cos[i] * r;
      uvs[2 * (uv + i) + 1] = 0.2 + (end ? 1 : -1) * sin[i] * r;
      const next = (i + 1) % n;
      for (const k of [n, end ? i : next, end ? next : i]) {
        faceVerts[c] = base + k; faceUVs[c++] = uv + k;
      }
    }
  }
  const mesh = { positions, uvs, faceSizes, faceVerts, faceUVs };
  return smooth ? subdivide(mesh) : mesh;
}

/** Single-material path. Each UV index in the regular cage already names one output vertex. */
export function profileLoft(options: Loft, material: Material): MeshData {
  const cage = profileCage(options);
  if (options.smooth) {
    // General subdivision deduplicates UVs by value, so they may now address several positions.
    const assembler = new MeshAssembler();
    assembler.add(cage, material);
    return assembler.build();
  }
  const { faceSizes: polySizes, faceUVs: polyIndices, faceVerts, uvs } = cage;
  const sourceNormals = vertexNormals(cage);
  const positions = new Float32Array(uvs.length / 2 * 3), normals = new Float32Array(positions.length);
  const indices = new Uint32Array((polyIndices.length - 2 * polySizes.length) * 3);
  const vertex = new Uint32Array(uvs.length / 2);
  for (let i = 0; i < polyIndices.length; i++) vertex[polyIndices[i]] = faceVerts[i];
  for (let i = 0; i < vertex.length; i++) {
    const p = vertex[i] * 3;
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = cage.positions[p + k];
      normals[i * 3 + k] = sourceNormals[p + k];
    }
  }
  for (let f = 0, c = 0, t = 0; f < polySizes.length; c += polySizes[f++]) {
    indices[t++] = polyIndices[c]; indices[t++] = polyIndices[c + 1]; indices[t++] = polyIndices[c + 2];
    if (polySizes[f] === 4) {
      indices[t++] = polyIndices[c]; indices[t++] = polyIndices[c + 2]; indices[t++] = polyIndices[c + 3];
    }
  }
  return { positions, normals, uvs, groups: [{ material: 0, indices, polyIndices, polySizes }], materials: [material] };
}
