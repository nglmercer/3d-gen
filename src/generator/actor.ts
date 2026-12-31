/** Asset-dependent adapter, kept out of the standalone generator bundle. */
import { clipById } from '../core/anim/clips';
import type { BakedClip } from '../core/anim/evaluate';
import type { AssetLibrary } from '../core/assets';
import { buildHuman, type Character } from '../core/human';
import { DEFAULT_PARAMS, type HumanParams } from '../core/params';
import type { Rig } from '../core/rig/rig';
import { DEFAULT_EXPORT, planExport, runExport } from '../export';

export interface Actor {
  character: Character & { rig: Rig };
  clips: Map<string, BakedClip>;
  glb: Uint8Array;
}

/** Preserve skin, morphs, textures and motion. Never batch a skinned mesh as a static part. */
export async function generateActor(lib: AssetLibrary, params: Partial<HumanParams> = {}, ids = ['idle', 'walk']): Promise<Actor> {
  if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !clipById.has(id)))
    throw Error('Expected one or more distinct Ara clip IDs');
  const character = await buildHuman(lib, { ...DEFAULT_PARAMS, detail: 'low', ...params });
  if (!character.rig) throw Error('Actor animation requires a rig');
  const clips = new Map<string, BakedClip>();
  const plan = planExport(character, { ...DEFAULT_EXPORT, format: 'glb', clips: ids, vehicleFile: false, stageProps: false });
  if (plan.zipped) throw Error('Use the character exporter for a multi-file package');
  const { data: glb } = await runExport(lib, character, plan, { onBaked: (id, clip) => clips.set(id, clip) });
  return { character: { ...character, rig: character.rig }, clips, glb };
}
