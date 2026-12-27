import { vertexPatch } from './cloth-skin.mjs';

// Declarative bindings for low resolution garments. This reader accepts
// data only. No adapter path or module can be supplied by an avatar.
function keys(obj, names) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
    Object.keys(obj).some(k => !names.includes(k))) throw Error('Unexpected cloth profile fields');
}
export function clothProfile(profile) {
  keys(profile, ['version','patches']);
  if (profile.version !== 1 || !Array.isArray(profile.patches) || !profile.patches.length)
    throw Error('Expected a version 1 cloth profile with patches');
  return root => {
    const objects = new Map(), names = new Set();
    root.traverse(obj => {
      if (obj.isMesh && obj.name) objects.set(obj.name, objects.has(obj.name) ? null : obj);
    });
    const patches = profile.patches.map(patch => {
      keys(patch, ['name','panels','thickness','triangles','edges','exclude','rings']);
      const { panels, name, ...config } = patch;
      if (!Array.isArray(panels) || !panels.length || typeof name !== 'string' || !name.trim() || names.has(name))
        throw Error('Expected a unique cloth name and a nonempty panel list');
      names.add(name);
      const bindings = [], inverseMass = [], samples = [];
      for (const panel of panels) {
        keys(panel, ['mesh','indices','inverseMass']);
        const mesh = objects.get(panel.mesh);
        if (!mesh) throw Error('Missing or ambiguous cloth mesh ' + panel.mesh);
        if (!Array.isArray(panel.indices) || !panel.indices.length ||
          !Array.isArray(panel.inverseMass) || panel.indices.length !== panel.inverseMass.length)
          throw Error('Specify a mass for each panel vertex');
        const offset = inverseMass.length;
        for (const mass of panel.inverseMass) inverseMass.push(mass);
        const { sample, bindings: [binding] } = vertexPatch(mesh,panel);
        for (const pair of binding.weights) pair[0][0] += offset;
        samples.push({ sample, offset });
        bindings.push(binding);
      }
      return { ...config, name, bindings, inverseMass, sample() {
        const values = new Float64Array(3*inverseMass.length);
        for (const { sample, offset } of samples) values.set(sample(),3*offset);
        return values;
      } };
    });
    return { patches };
  };
}
