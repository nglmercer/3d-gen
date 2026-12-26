// These accessories are fitted to the human skull. Keep selections intact across head changes.
const headwear = new Set([
  'sunglasses',
  'sunglasses_sleek',
  'aviators',
  'earpiece',
  'headphones',
  'clown_face',
  'face_mask',
  'gele',
  'beret',
  'feather_headband',
  'bead_headband',
  'fila_cap',
  'helmet',
  'open_face_helmet',
  'visor',
  'goggles',
  'cowboy_hat',
]);
export const fitsAnime = (id: string) => !headwear.has(id);

// Reuse Ara's face sliders, so New face, Undo, character files and share links work on either head.
export const animeSliders = {
  'eyes/eye-scale': 'Eye size',
  'eyes/eye-height2': 'Eye height',
  'eyes/eye-trans': 'Eye spacing',
  'eyes/eye-corner1': 'Outer corner',
  'eyes/eye-corner2': 'Inner corner',
  'nose/nose-scale-depth': 'Nose depth',
  'mouth/mouth-scale-horiz': 'Mouth width',
  'mouth/mouth-angles': 'Mouth corners',
  'chin/chin-width': 'Chin width',
  'chin/chin-height': 'Chin height',
};
