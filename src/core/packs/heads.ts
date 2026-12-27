/**
 * Head styles by pack, kept separate from the registry like garments so a lookup doesn't load the animation lists.
 */
import type { HeadShape, PackHead } from './format';

type Body = keyof PackHead['variants'];
export interface LoadedHead {
  /** Full item ID, e.g. "portrait/classic". */
  id: string;
  name: string;
  bodies: readonly Body[];
  head: PackHead;
  pack: { id: string; name: string; serial: number; author?: string; license?: string };
}

const byPack = new Map<string, readonly LoadedHead[]>();

/** Returns the previous styles so the registry can restore them if registration fails. */
export function setPackHeads(pack: string, heads: readonly LoadedHead[]) {
  const previous = byPack.get(pack);
  if (heads.length) byPack.set(pack, heads);
  else byPack.delete(pack);
  return previous ?? [];
}

export const packHeads = (): LoadedHead[] => [...byPack.values()].flat();

/** An absent style or unsupported body leaves the character's human head in place. */
export function packHead(id: string | undefined, body: Body): LoadedHead | undefined {
  if (!id) return undefined;
  return byPack.get(id.split('/')[0])?.find((h) => h.id === id && h.bodies.includes(body));
}

/** Recipes can outlive a pack version or switch bodies. Interpret each value against the active variant. */
export function headShapeValue(shape: HeadShape, values?: Record<string, number>): number {
  const value = values?.[shape.id];
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(shape.min, Math.min(shape.max, value)) : shape.default;
}
