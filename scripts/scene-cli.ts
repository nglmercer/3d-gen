import { sceneCommand } from '../packages/cli/src/scene';
import { nodeLibrary } from './node-assets';

// A source checkout uses only files already on disk. No first-run download or package cache.
async function localLibrary() {
  try {
    return await nodeLibrary(process.env.ARA3D_DATA || undefined);
  } catch (error) {
    const { code, path } = error as NodeJS.ErrnoException;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
    throw Error(`Missing local actor data at ${path}. Set ARA3D_DATA to an extracted assets folder, or unset it and run npm run setup-assets.`);
  }
}

sceneCommand(process.argv.slice(2), {
  mode: 'source',
  library: localLibrary,
  kernel: new URL('../public/scene-kernel.wasm', import.meta.url),
}).catch(error => { console.error(error.message); process.exitCode = 1; });
