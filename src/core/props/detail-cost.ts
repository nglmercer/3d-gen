import { imageBytes, imageSize, modelCost, readGlb } from '../glb';

export interface DetailBudget { bytes: number; draws: number; triangles: number; pixels: number }

/** Preflight generated static GLBs before allocating GPU resources. One colour pass per primitive. */
export function checkDetail(bytes: ArrayBuffer, budget: DetailBudget) {
  if (bytes.byteLength > budget.bytes) throw Error(`GLB bytes ${bytes.byteLength} exceed ${budget.bytes}`);
  const glb = readGlb(bytes);
  if (!glb) throw Error('Expected a GLB');
  const json = glb.json as typeof glb.json & {
    buffers: { uri?: string }[]; extensionsRequired?: string[];
    asset: { extras?: { author?: string; license?: string } };
  };
  if (json.buffers.length !== 1 || json.buffers[0].uri !== undefined || json.extensionsRequired?.length) throw Error('Expected a standalone core GLB');
  if (!json.asset.extras?.author?.trim() || !json.asset.extras.license?.trim()) throw Error('Missing credit');
  let pixels = 0, textureBytes = 0;
  for (const [i, entry] of (json.images ?? []).entries()) {
    const image = imageBytes(glb, i);
    if ('uri' in entry || !image || image.type !== 'image/png') throw Error('Expected an embedded PNG');
    const [w, h] = imageSize(image.bytes);
    if (w <= 0 || h <= 0) throw Error('Invalid texture dimensions');
    pixels += w * h;
    textureBytes += image.bytes.length;
  }
  const { triangles, meshes: draws } = modelCost(glb);
  if (!draws || !triangles) throw Error('Empty detail');
  const cost = { bytes: bytes.byteLength, draws, triangles, pixels };
  for (const key of Object.keys(cost) as (keyof DetailBudget)[]) {
    if (!Number.isSafeInteger(budget[key]) || cost[key] > budget[key]) throw Error(`GLB ${key} ${cost[key]} exceed ${budget[key]}`);
  }
  return { ...cost, textureBytes, images: json.images?.length ?? 0 };
}
