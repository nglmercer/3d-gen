/**
 * Optional, separate asset. Only the build step can download a model. The
 * browser receives the model, loader and WASM in this one classic script.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const modelURL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const checksum = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
async function getModel() {
  if (process.env.FACE_MODEL) return readFile(process.env.FACE_MODEL);
  const response = await fetch(modelURL, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw Error('Face Landmarker fetch failed with HTTP ' + response.status + '. Set FACE_MODEL to a local copy.');
  return Buffer.from(await response.arrayBuffer());
}
const base = dirname(fileURLToPath(import.meta.resolve('@mediapipe/tasks-vision')));
const runtime = join(base, 'wasm', 'vision_wasm_internal');
const [model, loader, wasm] = await Promise.all([getModel(), readFile(runtime + '.js'), readFile(runtime + '.wasm')]);
if (createHash('sha256').update(model).digest('hex') !== checksum) throw Error('Unexpected MediaPipe Face Landmarker v1 model digest');

await build({
  entryPoints: ['src/app/avatar/camera-entry.ts'],
  bundle: true, format: 'iife', platform: 'browser', target: 'es2022', minify: true,
  outfile: 'public/avatar-camera.js', legalComments: 'inline',
  banner: { js: '/*! MediaPipe Tasks Vision (Apache-2.0). Face Landmarker model v1: ' + modelURL + ' */' },
  define: {
    ARA_LANDMARKER_MODEL: JSON.stringify(model.toString('base64')),
    ARA_LANDMARKER_LOADER: JSON.stringify(loader.toString('base64')),
    ARA_LANDMARKER_WASM: JSON.stringify(wasm.toString('base64')),
  },
});
console.log('Built public/avatar-camera.js with embedded MediaPipe SIMD runtime and verified Face Landmarker model.');
