// Keep the first entry as the implicit choice for saved characters predating these controls.
export const animeHair = ['bob', 'windswept', 'crop'] as const;
export const animeFace = ['classic', 'soft'] as const;
export const animeHairDetail = ['auto', 'light'] as const;
export type AnimeHair = (typeof animeHair)[number];

export const animeControls = [
  { key: 'animeHair', label: 'Anime cut', values: animeHair, labels: ['Layered bob', 'Windswept', 'Short crop'] },
  { key: 'animeHairDetail', label: 'Hair detail', values: animeHairDetail, labels: ['Auto', 'Light'] },
  { key: 'animeFace', label: 'Face style', values: animeFace, labels: ['Classic', 'Soft'] },
] as const;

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
