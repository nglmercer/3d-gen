/** Static detail in metres. Build each moving part separately so batching never consumes a pivot. */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MeshData } from '../core/mesh';
import { finishes, paintSurface, type Finish, type Surface } from '../core/props/surfaces';
import { exportGLB } from '../export/glb';

type XYZ = [number, number, number];

/** Pick the projection per triangle. A bevel's smooth vertex normals can straddle several projections. */
function project(g: T.BufferGeometry, [width, height]: [number, number]) {
  const p = g.attributes.position, uv = new T.BufferAttribute(new Float32Array(2 * p.count), 2);
  const chart = new T.BufferAttribute(new Uint8Array(p.count), 1);
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.sub(a).cross(c.sub(a));
    const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    const axis = x > y && x > z ? 0 : y > z ? 1 : 2;
    const sign = Math.sign(n.getComponent(axis));
    for (let j = i; j < i + 3; j++) {
      const u = axis === 0 ? -p.getZ(j) : p.getX(j), v = axis === 1 ? -p.getZ(j) : p.getY(j);
      uv.setXY(j, sign * u / width, v / height);
      chart.setX(j, axis * 2 + Number(sign < 0));
    }
  }
  g.setAttribute('uv', uv);
  // Keep coincident vertices on different charts separate even when their UV values happen to match.
  g.setAttribute('chart', chart);
}

export class SurfaceBuilder<K extends string = Finish> {
  private parts = new Map<K, T.BufferGeometry[]>();
  constructor(readonly seed = 1, readonly palette: Record<K, Surface> = finishes as Record<string, Surface>) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Expected a uint32 surface seed');
  }

  /** Accept local geometry with baked transforms. Use keep for a lathe or a hand-authored UV unwrap. */
  mesh(source: T.BufferGeometry, finish: K, uv: 'metres' | 'keep' = 'metres') {
    const surface = this.palette[finish];
    if (!surface) throw Error('Unknown finish ' + finish);
    const g = source.index ? source.toNonIndexed() : source.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (uv === 'metres') project(g, surface.tile?.metres ?? [1, 1]);
    if (!g.attributes.uv) throw Error('Missing UVs on ' + finish);
    const indexed = mergeVertices(g, 1e-6);
    indexed.deleteAttribute('chart');
    indexed.clearGroups();
    indexed.normalizeNormals();
    if (!this.parts.has(finish)) this.parts.set(finish, []);
    this.parts.get(finish)!.push(indexed);
  }

  box(size: XYZ, center: XYZ, finish: K, radius = 0, rotation: XYZ = [0, 0, 0]) {
    if (!size.every(s => Number.isFinite(s) && s > 0) || !Number.isFinite(radius) || radius < 0) throw Error('Invalid box dimensions');
    const g = radius ? new RoundedBoxGeometry(...size, 1, Math.min(radius, .49 * Math.min(...size))) : new T.BoxGeometry(...size);
    g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation))).translate(...center);
    this.mesh(g, finish);
  }

  /** Return Ara's existing mesh and texture representation, plus the basis for tangent-space maps. */
  build() {
    if (!this.parts.size) throw Error('No geometry to export');
    const textures = new Map<string, Uint8Array>(), batches: T.BufferGeometry[] = [];
    const materials = Array.from(this.parts, ([name, parts]) => {
      batches.push(mergeGeometries(parts));
      return paintSurface(name, this.palette[name], this.seed, textures);
    });
    const g = mergeGeometries(batches, true);
    g.computeTangents();
    const attr = (key: string) => Float32Array.from(g.attributes[key].array);
    const mesh: MeshData = {
      positions: attr('position'), normals: attr('normal'), uvs: attr('uv'), materials,
      groups: g.groups.map(({ start, count }, material) => {
        const indices = Uint32Array.from(g.index!.array.subarray(start, start + count));
        return { material, indices, polyIndices: indices, polySizes: new Uint8Array(count / 3).fill(3) };
      }),
    };
    const tangents = attr('tangent');
    for (const a of [mesh.positions, mesh.normals, mesh.uvs, tangents]) if (!a.every(Number.isFinite)) throw Error('Non-finite surface data');
    for (let i = 0; i < tangents.length; i += 4) {
      if (Math.hypot(tangents[i], tangents[i + 1], tangents[i + 2]) < .99) throw Error('Collapsed UVs or missing normals at vertex ' + i / 4);
    }
    return { mesh, textures, tangents };
  }

  glb(name: string, credit: { author: string; license: string }) {
    const { mesh, textures, tangents } = this.build();
    const assetExtras = { ...credit, generatorLicense: 'MIT', seed: this.seed, units: 'm', up: '+Y', front: '+Z' };
    return exportGLB(mesh, name, textures, undefined, [], { assetExtras, tangents: textures.size ? tangents : undefined });
  }
}
