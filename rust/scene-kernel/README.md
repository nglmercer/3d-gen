# Scene geometry kernel

This dependency-free crate builds as a native Rust library and as a standalone WebAssembly module. The [TypeScript adapter](../../src/generator/kernel.ts) accepts the same arrays in Node, a browser and a worker. Calling `await createKernel()` uses the TypeScript implementation. Calling `await createKernel(bytes)` explicitly selects WebAssembly and reports an incompatible module as an error.

## Building and checking

With the project's Node dependencies installed and stable Rust available, run these commands from the repository root.

```sh
rustup target add wasm32-unknown-unknown
cargo test --locked --manifest-path rust/scene-kernel/Cargo.toml
node scripts/build-scene-kernel.mjs
node --import tsx scripts/scene-kernel-check.ts --bench
```

The build writes the ignored file `public/scene-kernel.wasm`. The tests compare both JavaScript entry points and check the transformed normals independently against Three.js. The optional benchmark runs the existing vehicle batcher and both scene backends on 768 copies of one subdivided box, verifying the resulting geometry first. It reports the median of 11 runs after 3 warmups. Timing includes scene traversal, batching and WASM copies. Scene construction, WASM startup, GLB encoding and rendering are outside the measurement.

## Contract

Call `kernel.merge(sources)` once per material and rigid part. Keep the destination frame, material, joints, clips and morphs outside this static operation. The inputs are tightly packed Float32 xyz positions in metres, xyz normals, uv pairs, a column-major affine Float32 matrix and local Uint32 triangle indices. Every source must have matching attribute lengths and complete triangles. Empty input yields empty arrays.

The kernel transforms positions and tests area after rounding to the exported Float32 coordinates. It drops triangles whose doubled area is at most 1e-12 square metres, removes unused vertices in source order, preserves UV seams and hard edges, and reverses winding under reflection. Normals use the normalized inverse transpose. Non-finite attributes, singular or projective transforms, out-of-range indices and zero normals on retained vertices fail the batch. Each merge accepts at most 65,536 sources, 2,000,000 vertices and 12,000,000 indices.

In native Rust, resize a `Batch`, fill `counts` with one pair of vertex and index counts per source, fill `matrices` and concatenate the four input arrays in source order. After `batch.merge()?`, read the same four vectors. A failed merge may have changed data, so refill the batch before retrying. The JS adapter owns a separate scratch batch per WASM instance and copies the compacted output to independent typed arrays.
