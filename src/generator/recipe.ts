/** Canonical recipes are embedded in the GLB. Coordinates are in metres, right handed, Y up, +Z forward. */
interface Common { version: 1; seed: number; detail: 'draft' | 'fine' }
export type VillaRecipe = Common & { kind: 'villa'; bays: number; cutaway: boolean };
export type CoupeRecipe = Common & { kind: 'coupe'; wheelbase: number; paint: string };
export type Recipe = VillaRecipe | CoupeRecipe;
export type RecipeInput = { kind: 'villa' } & Partial<VillaRecipe> | { kind: 'coupe' } & Partial<CoupeRecipe>;

function range(value: unknown, lo: number, hi: number, key: string, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < lo || value > hi || (integer && !Number.isInteger(value)))
    throw Error(`${key} must be ${integer ? 'an integer' : 'a number'} between ${lo} and ${hi}`);
  return value;
}

/** Parse at the file/API boundary. Unknown fields are errors, including settings for the other generator. */
export function parseRecipe(input: unknown): Recipe {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a scene recipe object');
  const { version = 1, kind, seed = 17, detail = 'fine', ...settings } = input as Record<string, unknown>;
  if (version !== 1) throw Error('Expected scene recipe version 1');
  if (kind !== 'villa' && kind !== 'coupe') throw Error('Expected kind villa or coupe');
  if (detail !== 'draft' && detail !== 'fine') throw Error('Expected detail draft or fine');
  const common: Common = { version, seed: range(seed, 0, 0xffffffff, 'seed', true), detail };
  const allowed = kind === 'villa' ? ['bays', 'cutaway'] : ['paint', 'wheelbase'];
  for (const key of Object.keys(settings)) if (!allowed.includes(key)) throw Error(`Unknown ${kind} option "${key}"`);
  if (kind === 'villa') {
    const { bays = 3, cutaway = false } = settings;
    if (typeof cutaway !== 'boolean') throw Error('cutaway must be a boolean');
    return { ...common, kind, bays: range(bays, 2, 5, 'bays', true), cutaway };
  }
  const { wheelbase = 2.65, paint = '#a73122' } = settings;
  if (typeof paint !== 'string' || !/^#[0-9a-f]{6}$/i.test(paint)) throw Error('Expected paint as #rrggbb');
  return { ...common, kind, wheelbase: range(wheelbase, 2.45, 2.85, 'wheelbase'), paint: paint.toLowerCase() };
}

/** A project can keep different generated variants side by side. */
export function sceneId(recipe: Recipe): `ara/${string}` {
  const variant = recipe.kind === 'villa' ? `${recipe.bays}${recipe.cutaway ? '-open' : ''}`
    : `${recipe.wheelbase.toString().replace('.', '-')}-${recipe.paint.slice(1)}`;
  return `ara/${recipe.kind}-${recipe.seed}-${recipe.detail}-${variant}`;
}
