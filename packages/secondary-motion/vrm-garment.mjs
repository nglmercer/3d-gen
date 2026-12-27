import { fitHoodie } from './portable-hoodie.mjs';
import { fitSkirt } from './portable-skirt.mjs';
import { readGLB, writeGLB } from './binary.mjs';

// Re-encode the JSON only. No external buffer, scripts or required extension.
export function exportGarmentVRM(source, profile) {
  const { doc, data } = readGLB(source);
  if (doc.extensions?.VRMC_vrm?.specVersion !== '1.0' || doc.images?.some(i => i.uri !== undefined))
    throw Error('Expected a self-contained VRM 1.0');
  if (doc.extras !== undefined && (!doc.extras || typeof doc.extras !== 'object' || Array.isArray(doc.extras)))
    throw Error('Cannot preserve non-object glTF extras');
  if (profile?.version !== 1 || !profile.panels?.length) throw Error('No fitted garment');
  const extras = doc.extras ??= {};
  if ('araCloth' in extras && extras.araCloth?.version !== 1)
    throw Error('Cannot replace a different cloth profile version');
  const zones = profile.panels.map(p => p.zone);
  // Portable spring adjustments belong to the standard VRM extension.
  if (zones.includes('skirt')) fitSkirt(doc);
  if (zones.includes('hood') || zones.includes('cords')) fitHoodie(doc);
  extras.araCloth = { version: 1, panels: profile.panels };
  return writeGLB(doc, data);
}
