/** Requires Rust and `rustup target add wasm32-unknown-unknown`. No wasm-bindgen or postprocessing. */
import { execFileSync } from 'node:child_process';
import { copyFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const crate = new URL('../rust/scene-kernel/', import.meta.url);
const target = 'wasm32-unknown-unknown';
execFileSync('cargo', ['build', '--locked', '--release', '--target', target, '--target-dir', 'target'], {
  cwd: fileURLToPath(crate),
  stdio: 'inherit',
});
const dest = new URL('../public/scene-kernel.wasm', import.meta.url);
copyFileSync(new URL(`target/${target}/release/scene_kernel.wasm`, crate), dest);
console.log(`Built public/scene-kernel.wasm (${statSync(dest).size} bytes)`);
