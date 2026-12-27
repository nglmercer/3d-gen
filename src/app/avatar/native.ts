/** Edit authored VRM springs in place in the JSON, never infer or rebind weights. */
import { readGLB, writeGLB } from '../../../packages/secondary-motion/binary.mjs';
import { parts, type Part, type Recipe } from './recipe';

interface Joint {
  node: number;
  stiffness?: number;
  dragForce?: number;
  gravityPower?: number;
}
interface Chain { name?: string; joints: Joint[] }

function classify(chain: Chain, nodes: { name?: string }[]): Part {
  const name = [chain.name, nodes[chain.joints[0].node]?.name].join(' ').toLowerCase();
  if (/drawstring|cord|shoelace/.test(name)) {
    if (/left|[._ -]l(?:[._ -]|$)/.test(name)) return 'cordLeft';
    if (/right|[._ -]r(?:[._ -]|$)/.test(name)) return 'cordRight';
    return 'cord';
  }
  if (/hood/.test(name)) return 'hood';
  if (/skirt|hem(?:\d|_)/.test(name)) return 'skirt';
  if (/cape|cloak/.test(name)) return 'cape';
  if (/hair|bang|tail|fringe|braid/.test(name)) return 'hair';
  if (/gem|bow|earring|ribbon|accessor/.test(name)) return 'accessory';
  return 'other';
}

const springs = 'VRMC_springBone';
const vrm = 'VRMC_vrm';

export function describeRig(bytes: Uint8Array) {
  const { doc } = readGLB(bytes);
  const model = doc.extensions?.[vrm], meta = model?.meta;
  if (model?.specVersion !== '1.0' || typeof meta?.name !== 'string' || !meta.name.trim() ||
    !Array.isArray(meta.authors) || !meta.authors.length ||
    !meta.authors.every((a: unknown) => typeof a === 'string' && a.trim()) ||
    !model.humanoid?.humanBones?.head || !doc.nodes?.length) throw Error('Expected a VRM 1.0 avatar');
  if ((doc.images ?? []).some((img: { uri?: string }) => img.uri !== undefined))
    throw Error('Use a self-contained VRM with embedded images');
  const chains: Chain[] = doc.extensions[springs]?.springs ?? [];
  const found = new Set(chains.map(s => classify(s, doc.nodes)));
  return { name: meta.name, author: meta.authors.join(', '), parts: parts.filter(p => found.has(p)) };
}

function remove(doc: ReturnType<typeof readGLB>['doc'], key: string) {
  delete doc.extensions[key];
  for (const list of ['extensionsUsed','extensionsRequired']) {
    if (!doc[list]) continue;
    doc[list] = doc[list].filter((entry: string) => entry !== key);
    if (!doc[list].length) delete doc[list];
  }
}

/** Return a plain rigged GLB and a VRM with all original metadata and secondary rigs. */
export function tuneRig(source: Uint8Array, recipe: Recipe) {
  const { doc, data } = readGLB(source);
  const ext = doc.extensions[springs];
  const { stiffness, drag, gravity } = recipe.motion;
  let changed = false;
  if (ext?.springs) {
    ext.springs = ext.springs.filter((chain: Chain) => {
      const gain = recipe.parts?.[classify(chain, doc.nodes)] ?? 1;
      if (gain === 1 && stiffness === .5 && drag === .5 && gravity === .4) return true;
      changed = true;
      if (!gain) return false;
      for (const j of chain.joints) {
        // Preserve the original relative tuning of each segment. Lower gain damps and stiffens.
        if (stiffness !== .5 || gain < 1)
          j.stiffness = (j.stiffness ?? 1) * 2 ** (2 * stiffness - 1) + 3 * (1 - gain);
        if (drag !== .5 || gain < 1)
          j.dragForce = Math.min(1, Math.max(0, (j.dragForce ?? .5) + drag - .5 + .55 * (1 - gain)));
        if (gravity !== .4 || gain < 1)
          j.gravityPower = gain * ((j.gravityPower ?? 0) * gravity / .4 + Math.max(0, gravity - .4) * .18);
      }
      return true;
    });
    if (!ext.springs.length && changed) remove(doc, springs);
  }
  const result = changed ? writeGLB(doc, data) : source;
  remove(doc, springs);
  remove(doc, vrm);
  remove(doc, 'VRMC_node_constraint');
  for (const node of doc.nodes) {
    if (!node.extensions?.VRMC_node_constraint) continue;
    delete node.extensions.VRMC_node_constraint;
    if (!Object.keys(node.extensions).length) delete node.extensions;
  }
  if (!Object.keys(doc.extensions).length) delete doc.extensions;
  return { vrm: result, glb: writeGLB(doc, data) };
}
