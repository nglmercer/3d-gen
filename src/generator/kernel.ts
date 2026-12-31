import { mergeTS } from './kernel-ts';

/** Indexed triangles for one static draw. Attributes are tightly packed xyz, xyz and uv. */
export interface SourceMesh {
  positions: Float32Array;
  normals: Float32Array;
  uv: Float32Array;
  indices: Uint32Array;
  /** Affine local-to-batch transform, column major. */
  matrix: Float32Array;
}

export type PackedMesh = Omit<SourceMesh, 'matrix'>;

export interface Kernel {
  backend: 'ts' | 'wasm';
  /** Batch one material in one coordinate frame. Neither inputs nor earlier results are mutated. */
  merge(sources: SourceMesh[]): PackedMesh;
}

// Keep limits in sync with rust/scene-kernel. Bound the combined input before allocating any buffers.
function dimensions(sources: SourceMesh[]) {
  if (!Array.isArray(sources) || sources.length > 65_536) throw new RangeError('Invalid scene source count');
  let vertices = 0, indices = 0;
  for (let s = 0; s < sources.length; s++) {
    if (!sources[s]) throw new TypeError(`Source ${s}: missing mesh`);
    const { positions: p, normals: n, uv, matrix: m, indices: i } = sources[s];
    if (!(p instanceof Float32Array && n instanceof Float32Array && uv instanceof Float32Array &&
          m instanceof Float32Array && i instanceof Uint32Array) ||
        p.length % 3 || n.length !== p.length || uv.length !== p.length / 3 * 2 || m.length !== 16 || i.length % 3) {
      throw new TypeError(`Source ${s}: expected packed xyz, normals, uv, triangle indices and a 4×4 matrix`);
    }
    vertices += p.length / 3;
    indices += i.length;
    if (vertices > 2_000_000 || indices > 12_000_000) throw new RangeError('Scene batch size exceeded');
  }
  return { vertices, indices };
}

// ABI v1. One set of buffers per WebAssembly instance. Offsets remain valid until the next resize.
interface WasmBatch {
  memory: WebAssembly.Memory;
  version(): number;
  resize(meshes: number, vertices: number, indices: number): number;
  buffer(slot: number): number;
  merge(): number;
  vertices(): number;
  indices(): number;
}

function check(code: number) {
  if (!code) return;
  const errors = ['ok', 'batch size exceeded', 'allocation failed', 'invalid layout', 'non-finite value',
    'singular or non-affine matrix', 'index out of range', 'zero normal'];
  const source = code >>> 8;
  throw new RangeError(`${source ? 'Source ' + (source - 1) : 'Scene kernel'}: ${errors[code & 255] ?? 'unknown error'}`);
}

function mergeWasm(wasm: WasmBatch, sources: SourceMesh[], vertices: number, indices: number): PackedMesh {
  const count = sources.length;
  check(wasm.resize(count, vertices, indices));
  // resize may grow WebAssembly memory and detach all prior views.
  const memory = wasm.memory.buffer;
  const counts = new Uint32Array(memory, wasm.buffer(0), count * 2);
  const matrices = new Float32Array(memory, wasm.buffer(1), count * 16);
  const pos = new Float32Array(memory, wasm.buffer(2), vertices * 3);
  const nrm = new Float32Array(memory, wasm.buffer(3), vertices * 3);
  const uv = new Float32Array(memory, wasm.buffer(4), vertices * 2);
  const faces = new Uint32Array(memory, wasm.buffer(5), indices);
  let v = 0, i = 0;
  for (let s = 0; s < count; s++) {
    const source = sources[s];
    counts[s * 2] = source.positions.length / 3;
    counts[s * 2 + 1] = source.indices.length;
    matrices.set(source.matrix, s * 16);
    pos.set(source.positions, v * 3);
    nrm.set(source.normals, v * 3);
    uv.set(source.uv, v * 2);
    faces.set(source.indices, i);
    v += counts[s * 2];
    i += source.indices.length;
  }
  check(wasm.merge());
  // Copy the compacted prefixes so results outlive the scratch memory and can be transferred to a worker.
  const used = wasm.vertices();
  return {
    positions: pos.slice(0, used * 3),
    normals: nrm.slice(0, used * 3),
    uv: uv.slice(0, used * 2),
    indices: faces.slice(0, wasm.indices()),
  };
}

/** Omit bytes to use the portable TS backend. Explicit WASM requests fail loudly on incompatible builds. */
export async function createKernel(bytes?: Uint8Array): Promise<Kernel> {
  if (bytes === undefined) return {
    backend: 'ts',
    merge(sources) {
      const { vertices, indices } = dimensions(sources);
      return mergeTS(sources, vertices, indices);
    },
  };
  const { instance } = await WebAssembly.instantiate(new Uint8Array(bytes));
  const wasm = instance.exports as unknown as WasmBatch;
  if (wasm.version?.() !== 1) throw new Error('Incompatible scene kernel WASM');
  return {
    backend: 'wasm',
    merge(sources) {
      const { vertices, indices } = dimensions(sources);
      return mergeWasm(wasm, sources, vertices, indices);
    },
  };
}
