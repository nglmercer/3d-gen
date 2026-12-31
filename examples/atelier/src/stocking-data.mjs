// Read the CLI distribution and supply its missing garment helper in memory.
// Nothing in public/assets, vendor/ or the user's CLI cache is changed.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { download } from '../../../packages/cli/src/data.ts';
import { writeSafely } from '../../../packages/cli/src/safety.ts';
import { nodeLibrary } from '../../../scripts/node-assets.ts';
import { AssetLibrary } from '../../../src/core/assets.ts';
import { encodePack } from '../../../src/core/pack.ts';

export const outputRoot = fileURLToPath(new URL('../../../out', import.meta.url));
const cache = join(outputRoot, 'atelier', 'cache');
const source = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482';
const mesh = {
  asset: 'base-' + source.slice(0, 8) + '.obj',
  url: `https://raw.githubusercontent.com/makehumancommunity/makehuman/${source}/makehuman/data/3dobjs/base.obj`,
  sha256: '8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c',
  size: 1749303,
};
const released = '5601a457a91e76c20ae11e02623724bcbf4d81dce58a3e039ae50decd67f296e';
const rebuilt = '8c2dbe9e0bc8f619ad625df8ce298fe73a864dfeda49855f17b2ac5cda65ead2';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function pinned({ asset, url, size, sha256: expected }) {
  const path = join(cache, asset);
  const cached = existsSync(path);
  let bytes;
  if (cached) bytes = new Uint8Array(await readFile(path));
  else {
    // Some build hosts allow HTTPS only through their configured proxy. Restore the caller's settings afterward.
    const restore = process.env.NODE_USE_ENV_PROXY === undefined ? http.setGlobalProxyFromEnv?.() : undefined;
    try {
      bytes = await download(url, size, asset, `\nFor offline use, place the original ${asset} in ${cache}.`);
    } finally {
      restore?.();
    }
  }
  if (bytes.length !== size || sha256(bytes) !== expected)
    throw Error(`Unexpected size or SHA-256 for ${cached ? path : url}. Expected ${size} bytes and ${expected}.`);
  if (!cached) writeSafely(path, bytes);
  return bytes;
}

async function distribution() {
  const info = JSON.parse(await readFile(new URL('../../../packages/cli/src/data-version.json', import.meta.url)));
  const url = `https://github.com/${info.repo}/releases/download/${info.release}/${info.asset}`;
  const files = unzipSync(await pinned({ ...info, url }));
  return new AssetLibrary({
    async read(path) {
      if (!Object.hasOwn(files, path)) throw Error(`Missing ${path} in ${info.asset}`);
      return files[path];
    },
  }).init();
}

// The source repeats the group near the end of the OBJ. Read every occurrence,
// preserving winding and the vertex order used by scripts/build-assets.ts.
export function helperQuads(text, vertexCount) {
  const indices = [];
  let active = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('g ')) active = line.trim() === 'g helper-tights';
    if (!active || !line.startsWith('f ')) continue;
    const quad = line.trim().split(/\s+/).slice(1).map(corner => Number(corner.split('/')[0]) - 1);
    if (quad.length !== 4 || quad.some(i => !Number.isInteger(i) || i < 0 || i >= vertexCount))
      throw Error('Invalid helper-tights quad in base.obj');
    indices.push(...quad);
  }
  if (indices.length !== 10600) throw Error('Expected 2,650 helper-tights quads in base.obj');
  return Uint16Array.from(indices);
}

export async function stockingLibrary() {
  const lib = process.env.ARA3D_DATA ? await nodeLibrary(process.env.ARA3D_DATA) : await distribution();
  const { meta, arrays } = lib.base;
  const hash = sha256(encodePack(meta, arrays));
  if (hash === rebuilt) return lib;
  if (hash !== released) throw Error('Unrecognised base.pack. Unset ARA3D_DATA to use the pinned character data.');
  arrays.tights = helperQuads(new TextDecoder().decode(await pinned(mesh)), meta.vertexCount);
  // Compare the entire reconstructed pack to the independently source-built reference.
  if (sha256(encodePack(meta, arrays)) !== rebuilt) throw Error('Reconstructed base.pack does not match the reference');
  return lib;
}
